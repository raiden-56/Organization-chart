import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { OrgData, OrgDocument, Person } from "../src/features/organization/types/org";
import { OrgError, someoneElse } from "../src/features/organization/model/ops";
import type { Store } from "./store";

const DAY = 86_400_000;
const COST = { N: 2 ** 16, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const token = () => randomBytes(32).toString("base64url");
const derive = (password: string, salt: Buffer) => new Promise<Buffer>((ok, no) => scrypt(password.normalize("NFKC"), salt, 32, COST, (e, k) => (e ? no(e) : ok(k))));

export interface Account { person_id: string; name: string; email: string; password: string | null; created: string; last_login: string | null }

/** Who may sign in, and proof of who they are. What they may do is decided by the organization itself. */
export class Access {
  private failures = new Map<string, number[]>();
  /** Checked when an address is unknown, so a wrong address takes as long as a wrong password. */
  private decoy = this.hash(token());
  private store: Store;
  private sessionDays: number;
  /** Work accounts sign in without a password here. */
  private sso: boolean;

  constructor(store: Store, sessionDays = 7, sso = false) {
    this.store = store;
    this.sessionDays = sessionDays;
    this.sso = sso;
  }
  private get db() { return this.store.db; }

  async hash(password: string) {
    const salt = randomBytes(16);
    return `${salt.toString("base64")}.${(await derive(password, salt)).toString("base64")}`;
  }
  private async matches(password: string, stored: string) {
    const [salt, key] = stored.split(".").map((v) => Buffer.from(v, "base64"));
    return timingSafeEqual(key, await derive(password, salt));
  }
  checkPassword(password: string, about: { name: string; email: string }) {
    if (password.length < 10) throw new OrgError("Use at least 10 characters.");
    const plain = password.toLowerCase();
    if (new Set(plain).size < 5 || [about.email, about.email.split("@")[0], about.name.replace(/\s/g, "")].some((v) => v.length > 3 && plain.includes(v.toLowerCase()) && plain.length < v.length + 6)) {
      throw new OrgError("That password is too easy to guess. Don't use your name, email or a repeated pattern.");
    }
  }

  log(event: string, who: string, by: string, ip: string) {
    this.db.prepare("INSERT INTO activity (at, event, who, by_name, ip) VALUES (?, ?, ?, ?, ?)").run(new Date().toISOString(), event, who, by, ip);
    // Counted apart, so somebody guessing passwords can't push out what really happened.
    const [kind, keep] = event === "failed" ? ["=", 2000] : ["<>", 50_000];
    this.db.prepare(`DELETE FROM activity WHERE event ${kind} 'failed' AND seq <= (SELECT seq FROM activity WHERE event ${kind} 'failed' ORDER BY seq DESC LIMIT 1 OFFSET ?)`).run(keep);
  }

  // Slowing down guessing

  private recent(key: string) {
    const list = (this.failures.get(key) ?? []).filter((t) => t > Date.now() - 15 * 60_000);
    if (list.length) this.failures.set(key, list); else this.failures.delete(key);
    return list;
  }
  throttle(limits: [key: string, max: number][], message = "Too many attempts. Wait 15 minutes and try again.") {
    if (limits.some(([key, max]) => this.recent(key).length >= max)) throw new TooMany(message);
  }
  failed(keys: string[]) {
    if (this.failures.size > 20_000) this.forgetFailures();
    keys.forEach((k) => this.failures.set(k, [...this.recent(k), Date.now()]));
  }
  forgetFailures() { this.failures.clear(); }
  succeeded(key: string) { this.failures.delete(key); }
  /** Takes back one attempt. A whole office can share one address, and their successful sign-ins mustn't add up to a block. */
  refund(key: string) { this.recent(key).pop(); }

  /**
   * Given to a browser where someone signed in before. Others guessing at their address then can't lock them out there.
   * It isn't a way in: the password is still needed, and it stops working when that changes.
   */
  browserMark(personId: string): string {
    const stored = this.account(personId)?.password;
    return stored ? createHmac("sha256", stored).update(`browser ${personId}`).digest("base64url") : "";
  }
  knownBrowser(data: OrgData, email: string, mark: string | undefined): string | null {
    const id = this.personByEmail(data, email)?.id;
    const right = id && mark ? this.browserMark(id) : "";
    return right && timingSafeEqual(Buffer.from(sha(right)), Buffer.from(sha(mark!))) ? id! : null;
  }

  // Accounts

  account(personId: string) { return this.db.prepare("SELECT * FROM accounts WHERE person_id = ?").get(personId) as Account | undefined; }

  personByEmail(data: OrgData, email: string): Person | undefined {
    const e = email.trim().toLowerCase();
    return e ? Object.values(data.people).find((p) => p.email.toLowerCase() === e && p.status !== "open") : undefined;
  }

  async signIn(data: OrgData, email: string, password: string): Promise<Person | null> {
    const person = this.personByEmail(data, email);
    const stored = person && this.account(person.id)?.password;
    const ok = await this.matches(password, stored || (await this.decoy));
    // The person or their password may have changed while the password was being checked.
    return ok && stored && this.account(person.id)?.password === stored ? person : null;
  }

  saveAccount(person: Person, password: string | null) {
    this.db.prepare(`INSERT INTO accounts VALUES (?, ?, ?, ?, ?, NULL)
      ON CONFLICT (person_id) DO UPDATE SET name = excluded.name, email = excluded.email, password = coalesce(excluded.password, password)`)
      .run(person.id, person.name, person.email, password, new Date().toISOString());
  }

  setPassword(personId: string, hashed: string) {
    this.db.prepare("UPDATE accounts SET password = ? WHERE person_id = ?").run(hashed, personId);
    this.db.prepare("DELETE FROM invites WHERE person_id = ?").run(personId);
  }

  /**
   * A seat in the chart can pass to somebody else, who must not inherit the sign-in. So it ends when the person leaves,
   * when their seat becomes an open position, or when the record no longer matches the name or the email it was made for,
   * even if those changed one at a time. `by` is whoever makes the change: editing yourself doesn't make you someone else.
   */
  follow(before: OrgDocument, { data }: OrgDocument, by: string) {
    const safe = this.adminCanSignIn(before.data);
    for (const a of this.db.prepare("SELECT person_id, name, email FROM accounts").all() as unknown as Account[]) {
      const p = data.people[a.person_id];
      if (!p || p.status === "open" || (p.id !== by && someoneElse(p, a))) this.db.prepare("DELETE FROM accounts WHERE person_id = ?").run(a.person_id);
      else if (p.id === by && (p.name !== a.name || p.email !== a.email)) this.db.prepare("UPDATE accounts SET name = ?, email = ? WHERE person_id = ?").run(p.name, p.email, by);
    }
    // A link was given to one address. When that was wrong or is no longer theirs, the link must not work either.
    for (const i of this.db.prepare("SELECT DISTINCT person_id, name, email FROM invites").all() as unknown as Account[]) {
      const p = data.people[i.person_id];
      if (!p || p.status === "open" || p.email.toLowerCase() !== i.email.toLowerCase()) this.db.prepare("DELETE FROM invites WHERE person_id = ?").run(i.person_id);
    }
    if (safe && !this.adminCanSignIn(data)) {
      throw new OrgError("This would leave no admin who can sign in. Make someone else an admin and have them sign in first.");
    }
  }
  private adminCanSignIn(data: OrgData): boolean {
    return data.adminIds.some((id) => {
      const p = data.people[id];
      return p && p.status !== "open" && p.email && (this.sso || this.account(id)?.password);
    });
  }
  remove(personId: string) {
    this.db.prepare("DELETE FROM accounts WHERE person_id = ?").run(personId);
    this.db.prepare("DELETE FROM invites WHERE person_id = ?").run(personId);
  }

  // Sessions. Only a hash is stored, so a copy of the database can't be used to sign in.

  open(personId: string) {
    const t = token();
    this.db.prepare("DELETE FROM sessions WHERE expires < ?").run(Date.now());
    this.db.prepare("INSERT INTO sessions VALUES (?, ?, ?)").run(sha(t), personId, Date.now() + this.sessionDays * DAY);
    this.db.prepare("UPDATE accounts SET last_login = ? WHERE person_id = ?").run(new Date().toISOString(), personId);
    return { token: t, maxAge: this.sessionDays * DAY / 1000 };
  }
  who(t: string | undefined): string | null {
    if (!t) return null;
    const row = this.db.prepare("SELECT person_id FROM sessions WHERE hash = ? AND expires > ?").get(sha(t), Date.now()) as { person_id: string } | undefined;
    return row?.person_id ?? null;
  }
  close(t: string) { this.db.prepare("DELETE FROM sessions WHERE hash = ?").run(sha(t)); }
  closeOthers(personId: string, keep?: string) { this.db.prepare("DELETE FROM sessions WHERE person_id = ? AND hash <> ?").run(personId, keep ? sha(keep) : ""); }

  // Links for choosing a password, used for both new accounts and forgotten passwords

  invite(person: Person) {
    const t = token();
    this.db.prepare("DELETE FROM invites WHERE person_id = ? OR expires < ?").run(person.id, Date.now());
    this.db.prepare("INSERT INTO invites VALUES (?, ?, ?, ?, ?)").run(sha(t), person.id, person.name, person.email, Date.now() + 7 * DAY);
    return t;
  }
  invited(t: string): string | null {
    return (this.db.prepare("SELECT person_id FROM invites WHERE hash = ? AND expires > ?").get(sha(t), Date.now()) as { person_id: string } | undefined)?.person_id ?? null;
  }
  acceptInvite(t: string, person: Person, hashed: string) {
    this.store.transaction(() => {
      if (this.invited(t) !== person.id) throw new OrgError("This link has expired or was already used. Ask an admin for a new one.");
      this.db.prepare("DELETE FROM invites WHERE person_id = ?").run(person.id);
      this.saveAccount(person, hashed);
      this.closeOthers(person.id);
    });
  }

  overview() {
    return {
      accounts: this.db.prepare("SELECT person_id AS id, last_login AS lastLogin, password IS NOT NULL AS hasPassword FROM accounts").all(),
      invites: this.db.prepare("SELECT DISTINCT person_id AS id, expires FROM invites WHERE expires > ?").all(Date.now()),
      activity: this.db.prepare(`SELECT at, event, who, by_name AS byName, ip FROM activity WHERE seq IN (
        SELECT * FROM (SELECT seq FROM activity WHERE event <> 'failed' ORDER BY seq DESC LIMIT 100) UNION SELECT * FROM (SELECT seq FROM activity WHERE event = 'failed' ORDER BY seq DESC LIMIT 50)
      ) ORDER BY seq DESC`).all(),
    };
  }
}

export class TooMany extends Error {}
