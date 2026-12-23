import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Delta, HistoryEntry, OrgData, OrgDocument, Patch, Plan } from "../src/features/organization/types/org";
import { dataAt, execute } from "../src/features/organization/model/commands";
import type { Command, Context, Outcome } from "../src/features/organization/model/commands";
import { diff, OrgError } from "../src/features/organization/model/ops";
import type { Side } from "../src/features/organization/model/plan";
import { editPlan, publishPlan, refreshPlan, startPlan } from "../src/features/organization/model/planning";

export class NotFound extends Error {}

interface Photo { hash: string; type: string; bytes: Buffer }

/** Takes pictures out of a command and leaves a short address behind, so the organization stays small to send. */
function withoutPhotos(c: Command, photos: Photo[]): Command {
  const take = <T extends { image?: string }>(record: T): T => {
    if (!record.image?.startsWith("data:")) return record;
    const [head, body] = record.image.split(",");
    const bytes = Buffer.from(body, "base64");
    const type = head.slice(5, head.indexOf(";"));
    const looks = bytes[0] === 0xff && bytes[1] === 0xd8 ? "image/jpeg" : bytes.subarray(1, 4).toString() === "PNG" ? "image/png" : bytes.subarray(8, 12).toString() === "WEBP" ? "image/webp" : "";
    if (looks !== type) throw new OrgError("This picture can't be read. Use a JPEG, PNG or WebP file.");
    const hash = createHash("sha256").update(bytes).digest("hex");
    photos.push({ hash, type, bytes });
    return { ...record, image: `/api/photos/${hash}` };
  };
  switch (c.type) {
    case "editPerson": return { ...c, set: take(c.set) };
    case "editProfile": return { ...c, set: take(c.set) };
    case "addPerson": return { ...c, person: take(c.person) };
    case "import": return { ...c, after: { ...c.after, people: Object.fromEntries(Object.entries(c.after.people).map(([id, p]) => [id, p && take(p)])) } };
    default: return c;
  }
}

const RECENT = 300;
const EMPTY: Patch = { people: {}, teams: {} };

export interface Committed { delta: Delta; before: OrgDocument; after: OrgDocument; outcome: Outcome }

/**
 * The organization lives in memory and every change is written to SQLite before anyone is told about it.
 * Node runs one request at a time through here, so two admins can't overwrite each other.
 */
export class Store {
  readonly db: DatabaseSync;
  private live: OrgDocument | null = null;
  private plans = new Map<string, Plan>();
  private file: string;

  constructor(file: string) {
    this.file = file;
    if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS changes (seq INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL, at TEXT NOT NULL, entry TEXT NOT NULL, before TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS plans (id TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS photos (hash TEXT PRIMARY KEY, type TEXT NOT NULL, bytes BLOB NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS accounts (person_id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL, password TEXT, created TEXT NOT NULL, last_login TEXT) STRICT;
      CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, person_id TEXT NOT NULL REFERENCES accounts ON DELETE CASCADE, expires INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS invites (hash TEXT PRIMARY KEY, person_id TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, expires INTEGER NOT NULL) STRICT;
      CREATE TABLE IF NOT EXISTS activity (seq INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, event TEXT NOT NULL, who TEXT NOT NULL, by_name TEXT NOT NULL, ip TEXT NOT NULL) STRICT;
    `);
    const row = this.db.prepare("SELECT value FROM state WHERE key = 'org'").get() as { value: string } | undefined;
    if (row) {
      const rows = this.db.prepare("SELECT entry, before FROM changes ORDER BY seq DESC LIMIT ?").all(RECENT) as { entry: string; before: string }[];
      // Old values are only needed in memory for the change that can be undone next; the rest are read when asked for.
      const history = rows.map((r, i) => ({ ...(JSON.parse(r.entry) as HistoryEntry), before: i < 50 ? (JSON.parse(r.before) as Patch) : null }));
      this.live = { ...(JSON.parse(row.value) as Omit<OrgDocument, "history">), history };
    }
    for (const p of this.db.prepare("SELECT value FROM plans").all() as { value: string }[]) {
      const plan = JSON.parse(p.value) as Plan;
      this.plans.set(plan.id, plan);
    }
  }

  get ready() { return this.live !== null; }
  get doc(): OrgDocument {
    if (!this.live) throw new NotFound("This organization hasn't been set up yet.");
    return this.live;
  }

  private context(): Context {
    // Never the same moment twice, so "as it was at" always falls clearly before or after a change.
    const last = this.live?.history[0]?.at;
    const now = new Date();
    if (last && now.toISOString() <= last) now.setTime(Date.parse(last) + 1);
    return { now: now.toISOString(), newKey: () => randomUUID() };
  }

  /** All or nothing: memory only changes once the database has it. */
  transaction<T>(work: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const out = work();
      this.db.exec("COMMIT");
      return out;
    } catch (e) {
      this.db.exec("ROLLBACK");
      throw e;
    }
  }

  private writeLive(before: OrgDocument | null, after: OrgDocument) {
    const { history, ...rest } = after;
    this.db.prepare("INSERT INTO state VALUES ('org', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value").run(JSON.stringify(rest));
    const known = new Set(before?.history.map((h) => h.id));
    const add = this.db.prepare("INSERT INTO changes (id, at, entry, before) VALUES (?, ?, ?, ?)");
    for (const h of history.filter((x) => !known.has(x.id)).reverse()) {
      const { before: old, ...entry } = h;
      add.run(h.id, h.at, JSON.stringify(entry), JSON.stringify(old ?? EMPTY));
      if (h.undoes) this.db.prepare("UPDATE changes SET entry = json_set(entry, '$.undone', json('true')) WHERE id = ?").run(h.undoes);
    }
  }

  private writePlan(plan: Plan) {
    this.db.prepare("INSERT INTO plans VALUES (?, ?) ON CONFLICT (id) DO UPDATE SET value = excluded.value").run(plan.id, JSON.stringify(plan));
  }

  /** First run only. */
  create(data: OrgData, also: () => void) {
    if (this.live) throw new OrgError("This organization is already set up.");
    const doc: OrgDocument = { rev: 1, data, requests: [], history: [] };
    this.transaction(() => { this.writeLive(null, doc); also(); });
    this.live = doc;
  }

  /** Runs one command. `also` joins the same transaction, for anything that must not get out of step (sign-in rights). */
  run(actorId: string, c: Command, planId: string | null, also: (after: OrgDocument) => void): Committed | null {
    const ctx = this.context();
    const photos: Photo[] = [];
    c = withoutPhotos(c, photos);
    if (planId) {
      const plan = this.plan(planId);
      const done = editPlan(this.doc, plan, actorId, c, ctx);
      if (done.plan === plan) return null;
      this.transaction(() => { this.writePlan(done.plan); this.writePhotos(photos); });
      this.plans.set(planId, done.plan);
      return this.committed(planId, plan.doc, done.outcome);
    }
    const before = this.doc;
    const outcome = execute(before, actorId, c, ctx);
    if (outcome.doc === before) return null;
    return this.commit(outcome, (after) => { this.writePhotos(photos); also(after); });
  }

  private commit(outcome: Outcome, also: (after: OrgDocument) => void): Committed {
    const before = this.doc;
    this.transaction(() => { this.writeLive(before, outcome.doc); also(outcome.doc); });
    this.live = outcome.doc;
    return this.committed(null, before, outcome);
  }

  private committed(planId: string | null, before: OrgDocument, outcome: Outcome): Committed {
    const after = outcome.doc;
    const known = new Set(before.history.map((h) => h.id));
    const history = after.history.filter((h) => !known.has(h.id));
    return {
      before, after, outcome,
      delta: {
        planId, from: before.rev, rev: after.rev, after: diff(after.data, before.data), history, undone: history[0]?.undoes,
        ...(before.requests !== after.requests && { requests: after.requests }),
      },
    };
  }

  // Plans

  listPlans() { return [...this.plans.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)); }
  plan(id: string): Plan {
    const plan = this.plans.get(id);
    if (!plan) throw new NotFound("This plan was published or deleted.");
    return plan;
  }
  private keep(plan: Plan) {
    this.transaction(() => this.writePlan(plan));
    this.plans.set(plan.id, plan);
    return plan;
  }
  startPlan(actorId: string, name: string, note: string) {
    if (this.plans.size >= 50) throw new OrgError("There are already 50 plans. Delete some you no longer need.");
    return this.keep(startPlan(this.doc, actorId, name, note, this.context()));
  }
  renamePlan(id: string, name: string, note: string) {
    if (!name.trim()) throw new OrgError("Give the plan a name.");
    return this.keep({ ...this.plan(id), name: name.trim(), note: note.trim() });
  }
  refreshPlan(id: string, actorId: string, choices: Record<string, Side>) {
    return this.keep(refreshPlan(this.doc, this.plan(id), actorId, choices, this.context()).plan);
  }
  deletePlan(id: string) {
    this.plan(id);
    this.db.prepare("DELETE FROM plans WHERE id = ?").run(id);
    this.plans.delete(id);
  }
  publishPlan(id: string, actorId: string, choices: Record<string, Side>, rev: number, also: (after: OrgDocument) => void): Committed {
    const outcome = publishPlan(this.doc, this.plan(id), actorId, choices, rev, this.context());
    const done = this.commit(outcome, (after) => { also(after); this.db.prepare("DELETE FROM plans WHERE id = ?").run(id); });
    this.plans.delete(id);
    return done;
  }

  // Looking back

  at(moment: string): OrgData {
    const rows = this.db.prepare("SELECT at, before FROM changes WHERE at > ? ORDER BY seq DESC").iterate(moment) as Iterable<{ at: string; before: string }>;
    let data = this.doc.data;
    for (const r of rows) data = dataAt(data, [{ at: r.at, before: JSON.parse(r.before) as Patch }], moment)!;
    return data;
  }
  /** Every change ever made, oldest first. */
  *audit(): Generator<HistoryEntry> {
    for (const r of this.db.prepare("SELECT entry FROM changes ORDER BY seq").iterate() as Iterable<{ entry: string }>) yield JSON.parse(r.entry) as HistoryEntry;
  }
  get startedAt(): string | null {
    return (this.db.prepare("SELECT at FROM changes ORDER BY seq LIMIT 1").get() as { at: string } | undefined)?.at ?? null;
  }

  // Photos

  /** Joins the change's own transaction, so a refused change leaves nothing behind. */
  private writePhotos(photos: Photo[]) {
    for (const p of photos) this.db.prepare("INSERT OR IGNORE INTO photos VALUES (?, ?, ?)").run(p.hash, p.type, p.bytes);
  }
  photo(hash: string) {
    return this.db.prepare("SELECT type, bytes FROM photos WHERE hash = ?").get(hash) as { type: string; bytes: Uint8Array } | undefined;
  }

  /** One copy a day, the last 14 kept. Safe while the app is in use. */
  backup(today = new Date().toISOString().slice(0, 10)) {
    // Before setup there is nothing to keep, and an empty copy would take the place of that day's real one.
    if (this.file === ":memory:" || !this.ready) return;
    const dir = join(dirname(this.file), "backups");
    mkdirSync(dir, { recursive: true });
    const name = `org-${today}.db`;
    const old = readdirSync(dir).filter((f) => /^org-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort();
    if (old.includes(name)) return;
    // Only a finished copy gets the real name, in case the power goes halfway.
    const part = join(dir, "unfinished.part");
    rmSync(part, { force: true });
    this.db.prepare("VACUUM INTO ?").run(part);
    renameSync(part, join(dir, name));
    old.slice(0, -13).forEach((f) => rmSync(join(dir, f)));
  }
  close() { this.db.close(); }
}
