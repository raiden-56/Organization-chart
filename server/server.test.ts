import { createServer, request } from "node:http";
import { connect } from "node:net";
import type { Server } from "node:http";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSign, generateKeyPairSync } from "node:crypto";
import { serve } from "@hono/node-server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { OrgDocument } from "../src/features/organization/types/org";
import { movePeople, diff } from "../src/features/organization/model/ops";
import { createApp } from "./app";
import { createSso } from "./sso";
import { Store } from "./store";

const dir = mkdtempSync(join(tmpdir(), "org-test-"));
const file = join(dir, "org.db");
let store: Store, http: Server, url: string;
let sso: Server, issuer: string, claims: Record<string, unknown> = {}, badSignature = false;
const PRIYA = "12", DAVID = "11", LISA = "24";
const PASSWORDS: Record<string, string> = {};

class Browser {
  cookies = new Map<string, string>();
  async fetch(path: string, init: RequestInit = {}) {
    const res = await fetch(url + path, { redirect: "manual", ...init, headers: { cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; "), ...init.headers } });
    for (const c of res.headers.getSetCookie()) {
      const [k, v] = c.split(";")[0].split("=");
      if (/max-age=0/i.test(c)) this.cookies.delete(k); else this.cookies.set(k, v);
    }
    return res;
  }
  async send(path: string, body: unknown = {}, method = "POST") {
    const res = await this.fetch(path, { method, body: JSON.stringify(body), headers: { origin: url, "content-type": "application/json" } });
    return { status: res.status, body: await res.json() as any }; // eslint-disable-line
  }
  async get(path: string) { const res = await this.fetch(path); return { status: res.status, body: await res.json() as any }; }
  run(command: unknown, planId: string | null = null) { return this.send("/api/commands", { command, planId }); }
}
const admin = new Browser();
async function join_(id: string): Promise<Browser> {
  const b = new Browser();
  const { body } = await admin.send("/api/access/invite", { ids: [id] });
  PASSWORDS[id] = `correct horse ${id} battery`;
  const r = await b.send("/api/invite/accept", { token: body.links[0].link.split("invite=")[1], password: PASSWORDS[id] });
  expect(r.status).toBe(200);
  return b;
}
let priya: Browser, lisa: Browser, server: ReturnType<typeof createApp>;

beforeAll(async () => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const other = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
  let nonce = "";
  sso = createServer(async (req, res) => {
    const at = new URL(req.url!, issuer);
    const json = (v: unknown) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify(v)); };
    if (at.pathname === "/.well-known/openid-configuration") return json({ issuer, authorization_endpoint: `${issuer}/auth`, token_endpoint: `${issuer}/token`, jwks_uri: `${issuer}/keys`, response_types_supported: ["code"], id_token_signing_alg_values_supported: ["RS256"] });
    if (at.pathname === "/keys") return json({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "1", alg: "RS256", use: "sig" }] });
    if (at.pathname === "/auth") { nonce = at.searchParams.get("nonce")!; res.statusCode = 302; res.setHeader("location", `${at.searchParams.get("redirect_uri")}?code=abc&state=${at.searchParams.get("state")}`); return res.end(); }
    const part = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
    const now = Math.floor(Date.now() / 1000);
    const body = `${part({ alg: "RS256", kid: "1" })}.${part({ iss: issuer, aud: "app", sub: "s", iat: now, exp: now + 300, nonce, ...claims })}`;
    return json({ access_token: "a", token_type: "bearer", id_token: `${body}.${createSign("RSA-SHA256").update(body).sign(badSignature ? other : privateKey).toString("base64url")}` });
  }).listen(0, "127.0.0.1");
  await new Promise((r) => sso.once("listening", r));
  issuer = `http://127.0.0.1:${(sso.address() as AddressInfo).port}`;

  store = new Store(file);
  // The port is only known once listening, and the app needs its own address.
  let app: ReturnType<typeof createApp>["app"];
  const dist = join(dir, "dist");
  mkdirSync(join(dist, "assets"), { recursive: true });
  writeFileSync(join(dist, "index.html"), '<html lang="en"></html>');
  writeFileSync(join(dist, "assets", "app.js"), "1");
  http = serve({ fetch: (r, e) => app.fetch(r, e), port: 0, hostname: "127.0.0.1" }) as Server;
  await new Promise((r) => http.once("listening", r));
  url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  server = createApp({ store, dist, onSetup: () => store.backup("2029-01-01"), baseUrl: url, setupCode: "abc", sso: createSso({ issuer, clientId: "app", clientSecret: "s", baseUrl: url, label: "Test", insecure: true }) });
  app = server.app;
});
afterAll(() => { http.closeAllConnections(); http.close(); sso.closeAllConnections(); sso.close(); store.close(); rmSync(dir, { recursive: true, force: true }); });

const setup = { code: "abc", company: "Test Ltd", name: "Ada Admin", title: "HR", email: "ada@test.example", password: "a long pass phrase", sample: true };

describe("setting up", () => {
  it("needs the setup code, a decent password, and happens once", async () => {
    expect((await admin.get("/api/session")).body.setup).toBe(true);
    store.backup("2028-01-01"); // nothing to keep yet
    expect((await admin.send("/api/setup", { ...setup, code: "nope" })).status).toBe(422);
    expect((await admin.send("/api/setup", { ...setup, password: "short" })).body.error).toMatch(/10 characters/);
    expect((await admin.send("/api/setup", { ...setup, password: "aaaaaaaaaaaaaa" })).body.error).toMatch(/guess/);
    expect((await admin.send("/api/setup", setup)).status).toBe(200);
    expect((await new Browser().send("/api/setup", setup)).body.error).toMatch(/already set up/);
    expect((await admin.get("/api/session")).body).toMatchObject({ setup: false, me: "ADMIN", hasPassword: true });
    priya = await join_(PRIYA);
    lisa = await join_(LISA);
  });
});

describe("who gets in", () => {
  it("shows nothing to strangers", async () => {
    const b = new Browser();
    for (const path of ["/api/org", "/api/events", "/api/plans/x", "/api/access", "/api/history.csv", "/api/org/at?time=2030-01-01", `/api/photos/${"0".repeat(64)}`]) expect((await b.get(path)).status, path).toBe(401);
    for (const path of ["/api/commands", "/api/plans", "/api/access/invite", "/api/access/remove", "/api/password"]) expect((await b.send(path)).status, path).toBe(401);
    b.cookies.set("org", "guess");
    expect((await b.get("/api/org")).status).toBe(401);
  });
  it("refuses requests sent from another website", async () => {
    const send = (headers: Record<string, string>) => admin.fetch("/api/commands", { method: "POST", body: JSON.stringify({ command: { type: "renameOrg", company: "Hacked" }, planId: null }), headers });
    expect((await send({ origin: "https://evil.example", "content-type": "application/json" })).status).toBe(403);
    expect((await send({ "content-type": "application/json" })).status).toBe(403);
    expect((await send({ origin: url, "content-type": "text/plain" })).status).toBe(403);
    expect(store.doc.data.company).toBe("Test Ltd");
  });
  it("signs in with a password and slows down guessing", async () => {
    const email = store.doc.data.people[LISA].email;
    const ok = new Browser();
    expect((await ok.send("/api/sign-in", { email: email.toUpperCase(), password: PASSWORDS[LISA] })).status).toBe(200);
    const wrong = await new Browser().send("/api/sign-in", { email, password: "x" });
    const unknown = await new Browser().send("/api/sign-in", { email: "nobody@test.example", password: "x" });
    expect([wrong.status, wrong.body]).toEqual([unknown.status, unknown.body]);
    const tries = await Promise.all(Array.from({ length: 14 }, () => new Browser().send("/api/sign-in", { email: "target@test.example", password: "x" })));
    expect(tries.filter((t) => t.status === 429).length).toBe(4);
  }, 20_000);
  it("doesn't let a stranger lock someone out of a browser they have used before", async () => {
    const { email } = store.doc.data.people[LISA];
    const guesses = await Promise.all(Array.from({ length: 12 }, () => new Browser().send("/api/sign-in", { email, password: "x" })));
    expect(guesses.at(-1)!.status).toBe(429);
    const mine = { email, password: PASSWORDS[LISA] };
    expect((await new Browser().send("/api/sign-in", mine)).status).toBe(429);
    const again = new Browser();
    again.cookies.set("seen", lisa.cookies.get("seen")!);
    expect((await again.send("/api/sign-in", mine)).status).toBe(200);
    // Somebody else's mark doesn't help, and the right one doesn't allow endless guesses.
    const other = new Browser();
    other.cookies.set("seen", priya.cookies.get("seen")!);
    expect((await other.send("/api/sign-in", mine)).status).toBe(429);
    const own = await Promise.all(Array.from({ length: 12 }, () => { const b = new Browser(); b.cookies.set("seen", lisa.cookies.get("seen")!); return b.send("/api/sign-in", { email, password: "x" }); }));
    expect(own.filter((r) => r.status === 429).length).toBe(2);
    server.access.forgetFailures();
  }, 20_000);
  it("says a missing file is missing, and serves the page elsewhere", async () => {
    const b = new Browser();
    const lost = await b.fetch("/assets/old-release.js");
    expect([lost.status, lost.headers.get("cache-control")]).toEqual([404, "no-store"]);
    expect((await b.fetch("/assets/app.js")).headers.get("cache-control")).toMatch(/immutable/);
    expect(await (await b.fetch("/people")).text()).toContain("data-backend");
  });
  it("signs out for real", async () => {
    const b = new Browser();
    await b.send("/api/sign-in", { email: store.doc.data.people[LISA].email, password: PASSWORDS[LISA] });
    const stolen = new Browser();
    stolen.cookies = new Map(b.cookies);
    await b.send("/api/sign-out");
    expect((await stolen.get("/api/org")).status).toBe(401);
  });
  it("uses each link once, and never tells who isn't an admin", async () => {
    const { body } = await admin.send("/api/access/invite", { ids: [DAVID] });
    const token = body.links[0].link.split("invite=")[1];
    expect((await new Browser().send("/api/invite/look", { token })).body.name).toBe("David Kim");
    expect((await new Browser().send("/api/invite/accept", { token, password: "david.kim1" })).body.error).toMatch(/guess/);
    const both = await Promise.all([1, 2].map((n) => new Browser().send("/api/invite/accept", { token, password: `quiet river stone ${n}` })));
    expect(both.map((r) => r.status).sort()).toEqual([200, 422]);
    expect((await priya.send("/api/access/invite", { ids: [LISA] })).status).toBe(403);
    expect(readFileSync(file).includes(token)).toBe(false);
  });
});

describe("what each role can do and see", () => {
  it("refuses commands above someone's role", async () => {
    for (const command of [
      { type: "movePeople", ids: [LISA], managerId: DAVID }, { type: "setAdmins", add: [PRIYA], remove: [] }, { type: "editPerson", id: PRIYA, set: { title: "CEO" } },
      { type: "import", rev: store.doc.rev, after: { people: {}, teams: {}, adminIds: [PRIYA] }, file: "x" }, { type: "removeTeam", id: "T3" },
    ]) for (const who of [priya, lisa]) expect((await who.run(command)).status, command.type).toBe(422);
    // The sender can't choose who they are or slip extra fields in.
    await lisa.send("/api/commands", { command: { type: "editProfile", set: { phone: "1", title: "CEO", managerId: null }, actorId: "ADMIN" }, planId: null });
    expect(store.doc.data.people[LISA]).toMatchObject({ phone: "1", title: "Backend Developer", managerId: PRIYA });
    expect(store.doc.history[0].byName).toBe("Lisa Chang");
  });
  it("sends requests and history only to those they concern", async () => {
    await priya.run({ type: "ask", request: { kind: "move", personId: LISA, personName: "", managerId: DAVID, note: "private note" } });
    const [a, p, l] = await Promise.all([admin, priya, lisa].map(async (b) => (await b.get("/api/org")).body.doc as OrgDocument));
    expect([a.requests.length, p.requests.length, l.requests.length]).toEqual([1, 1, 0]);
    expect(a.history.length).toBeGreaterThan(0);
    expect([...p.history, ...l.history]).toEqual([]);
    expect(a.history.every((h) => h.before === null)).toBe(true);
  });
  it("keeps plans, access and the full history to admins", async () => {
    const { body } = await admin.send("/api/plans", { name: "Secret reorganization", note: "" });
    const id = body.summary.id;
    for (const who of [priya, lisa]) {
      expect((await who.get(`/api/plans/${id}`)).status).toBe(403);
      expect((await who.run({ type: "movePeople", ids: [LISA], managerId: DAVID }, id)).status).toBe(422);
      expect((await who.send(`/api/plans/${id}/publish`, { choices: {}, rev: 1 })).status).toBe(403);
      expect((await who.send(`/api/plans/${id}`, {}, "DELETE")).status).toBe(403);
      expect(JSON.stringify((await who.get("/api/org")).body)).not.toContain("Secret");
      expect((await who.get("/api/access")).status).toBe(403);
      expect((await who.get("/api/org/at?time=2020-01-01")).status).toBe(403);
      expect((await who.fetch("/api/history.csv")).status).toBe(403);
    }
    await admin.send(`/api/plans/${id}`, {}, "DELETE");
  });
  it("rejects malformed and hostile input", async () => {
    const before = JSON.stringify(store.doc.data);
    for (const command of [
      null, {}, { type: "nope" }, { type: "movePeople", ids: "24", managerId: "1" }, { type: "movePeople", ids: ["__proto__"], managerId: "1" },
      { type: "removePerson", id: "constructor", plan: { mode: "open" } }, { type: "editPerson", id: LISA, set: { name: "x".repeat(5000) } },
      { type: "editPerson", id: LISA, set: { image: "https://evil.example/track.png" } }, { type: "editPerson", id: LISA, set: { image: "data:image/svg+xml;base64,AAAA" } },
      { type: "editPerson", id: LISA, set: { image: "data:image/png;base64,AAAA" } }, { type: "saveDepartment", from: "", to: "X", color: "red;}" },
      { type: "import", rev: store.doc.rev, after: { people: { [LISA]: { id: LISA } }, teams: {} }, file: "x" },
    ]) expect((await admin.run(command)).status, JSON.stringify(command)).toBe(422);
    const raw = await admin.fetch("/api/commands", { method: "POST", headers: { origin: url, "content-type": "application/json" }, body: `{"planId":null,"command":{"type":"import","rev":${store.doc.rev},"file":"x","after":{"teams":{},"people":{"__proto__":null}}}}` });
    expect(raw.status).toBe(422);
    expect(JSON.stringify(store.doc.data)).toBe(before);
    expect(({} as Record<string, unknown>).id).toBeUndefined();
  });
  it("stores photos apart from the chart", async () => {
    const png = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5, 6, 7, 8]).toString("base64")}`;
    expect((await lisa.run({ type: "editProfile", set: { image: png } })).status).toBe(200);
    const at = store.doc.data.people[LISA].image!;
    expect(at).toMatch(/^\/api\/photos\/[0-9a-f]{64}$/);
    const res = await priya.fetch(at);
    expect([res.status, res.headers.get("content-type"), res.headers.get("x-content-type-options")]).toEqual([200, "image/png", "nosniff"]);
    // A refused change leaves no photo behind, and nobody can upload endlessly.
    const count = () => (store.db.prepare("SELECT count(*) AS n FROM photos").get() as { n: number }).n;
    const other = (n: number) => `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, n]).toString("base64")}`;
    const before = count();
    expect((await lisa.run({ type: "editPerson", id: PRIYA, set: { image: other(200) } })).status).toBe(422);
    expect((await admin.run({ type: "editPerson", id: "nobody", set: { image: other(201) } })).status).toBe(422);
    expect(count()).toBe(before);
    let last = 200;
    for (let n = 0; n < 10; n++) last = (await lisa.run({ type: "editProfile", set: { image: other(n) } })).status;
    expect(last).toBe(429);
    server.access.forgetFailures();
  });
});

describe("losing access", () => {
  it("ends when someone leaves, and isn't inherited with their ID", async () => {
    const { body } = await admin.run({ type: "addPerson", person: { name: "Temp One", email: "temp@test.example", managerId: PRIYA } });
    const id = body.personId;
    const temp = await join_(id);
    expect((await temp.get("/api/org")).status).toBe(200);
    await admin.run({ type: "removePerson", id, plan: { mode: "open" } });
    expect((await temp.get("/api/org")).status).toBe(401);
    await admin.run({ type: "editPerson", id, set: { name: "Temp Two", email: "two@test.example", status: "active" } });
    expect((await temp.get("/api/org")).status).toBe(401);
    expect((await temp.send("/api/sign-in", { email: "two@test.example", password: PASSWORDS[id] })).status).toBe(401);
    const two = await join_(id);
    await admin.run({ type: "editPerson", id, set: { name: "Temp Three", email: "three@test.example" } });
    expect((await two.get("/api/org")).status).toBe(401);
    // Not even when the name and the email change one at a time, or the person signs in or changes their password between.
    const three = await join_(id);
    await admin.run({ type: "editPerson", id, set: { name: "Temp Four" } });
    expect((await three.send("/api/password", { current: PASSWORDS[id], next: "another good phrase" })).status).toBe(200);
    await admin.run({ type: "editPerson", id, set: { email: "four@test.example" } });
    expect((await three.get("/api/org")).status).toBe(401);
    // Undoing brings the record back but not the sign-in.
    await admin.run({ type: "undo", id: store.doc.history[0].id });
    expect((await two.get("/api/org")).status).toBe(401);
  });
  it("ends old links when the address or the password changes", async () => {
    const link = async () => (await admin.send("/api/access/invite", { ids: [DAVID] })).body.links[0].link.split("invite=")[1];
    const works = async (token: string) => (await new Browser().send("/api/invite/look", { token })).status === 200;
    const { email } = store.doc.data.people[DAVID];
    const one = await link();
    expect(await works(one)).toBe(true);
    await admin.run({ type: "editPerson", id: DAVID, set: { email: "wrong@test.example" } });
    expect(await works(one)).toBe(false);
    await admin.run({ type: "editPerson", id: DAVID, set: { email } });
    const david = await join_(DAVID);
    const two = await link();
    await david.send("/api/password", { current: PASSWORDS[DAVID], next: "yet another phrase" });
    expect(await works(two)).toBe(false);
  });
  it("always leaves an admin who can sign in", async () => {
    const { name, email } = store.doc.data.people.ADMIN;
    // This server has work accounts too, where an address is enough. Without them a password is needed as well.
    const strict = createApp({ store, baseUrl: url, setupCode: "x" });
    const run = async (command: unknown) => {
      const res = await strict.app.request("/api/commands", { method: "POST", body: JSON.stringify({ command, planId: null }), headers: { origin: url, "content-type": "application/json", cookie: `org=${admin.cookies.get("org")}` } });
      return { status: res.status, body: await res.json() as { error?: string } };
    };
    expect((await run({ type: "editPerson", id: "ADMIN", set: { email: "" } })).body.error).toMatch(/no admin who can sign in/);
    expect((await run({ type: "editPerson", id: "ADMIN", set: { status: "open" } })).body.error).toMatch(/only admin/);
    expect((await run({ type: "setAdmins", add: ["40"], remove: [] })).status).toBe(200); // never invited
    expect((await run({ type: "removePerson", id: "ADMIN", plan: { mode: "reassign", toId: "1" } })).body.error).toMatch(/no admin who can sign in/);
    expect((await run({ type: "editPerson", id: "ADMIN", set: { status: "open" } })).body.error).toMatch(/no admin who can sign in/);
    expect((await run({ type: "setAdmins", add: [], remove: ["40"] })).status).toBe(200);
    // Correcting your own name and address in one go keeps you signed in.
    expect((await run({ type: "editPerson", id: "ADMIN", set: { name: "Ada Lovelace", email: "lovelace@test.example" } })).status).toBe(200);
    expect((await admin.get("/api/org")).status).toBe(200);
    expect((await run({ type: "editPerson", id: "ADMIN", set: { name, email } })).status).toBe(200);
  });
  it("checks rights again once a slow request has arrived", async () => {
    await admin.run({ type: "setAdmins", add: [PRIYA], remove: [] });
    const body = JSON.stringify({ ids: [LISA] });
    const answer = new Promise<{ status: number; text: string }>((ok, no) => {
      const req = request(`${url}/api/access/invite`, { method: "POST", headers: { origin: url, "content-type": "application/json", "content-length": body.length, cookie: `org=${priya.cookies.get("org")}` } }, (res) => {
        let text = "";
        res.on("data", (d) => { text += d; }).on("end", () => ok({ status: res.statusCode!, text }));
      }).on("error", no);
      req.write(body.slice(0, 5));
      setTimeout(async () => { await admin.run({ type: "setAdmins", add: [], remove: [PRIYA] }); req.end(body.slice(5)); }, 150);
    });
    const { status, text } = await answer;
    expect(status).toBe(403);
    expect(text).not.toContain("invite=");
  });
  it("ends when an admin takes it away, but not one's own", async () => {
    const b = await join_(DAVID);
    expect((await admin.send("/api/access/remove", { id: DAVID })).status).toBe(200);
    expect((await b.get("/api/org")).status).toBe(401);
    expect((await admin.send("/api/access/remove", { id: "ADMIN" })).body.error).toMatch(/your own/);
  });
  it("signs other browsers out after a password change", async () => {
    const other = new Browser();
    const email = store.doc.data.people[PRIYA].email;
    await other.send("/api/sign-in", { email, password: PASSWORDS[PRIYA] });
    expect((await priya.send("/api/password", { current: "wrong", next: "brand new phrase" })).status).toBe(422);
    expect((await priya.send("/api/password", { current: PASSWORDS[PRIYA], next: "brand new phrase" })).status).toBe(200);
    expect((await other.get("/api/org")).status).toBe(401);
    expect((await priya.get("/api/org")).status).toBe(200);
  });
});

describe("working together", () => {
  async function listen(b: Browser) {
    const stop = new AbortController();
    const res = await b.fetch("/api/events", { signal: stop.signal });
    const seen: { event: string; data: any }[] = [];
    void (async () => {
      let text = "";
      try {
        for await (const chunk of res.body!.pipeThrough(new TextDecoderStream())) {
          text += chunk;
          for (let end; (end = text.indexOf("\n\n")) >= 0; text = text.slice(end + 2)) {
            const event = /event: (.*)/.exec(text.slice(0, end))?.[1] ?? "", data = /data: (.*)/.exec(text.slice(0, end))?.[1];
            seen.push({ event, data: data ? JSON.parse(data) : null });
          }
        }
      } catch { /* stopped */ }
    })();
    await expect.poll(() => seen.length).toBeGreaterThan(0);
    return { seen, stop: () => stop.abort() };
  }
  it("tells others straight away, without what they may not see", async () => {
    const [a, l] = await Promise.all([listen(admin), listen(lisa)]);
    await admin.run({ type: "editPerson", id: "23", set: { title: "Principal Engineer" } });
    await expect.poll(() => l.seen.some((e) => e.event === "change")).toBe(true);
    const change = l.seen.find((e) => e.event === "change")!.data;
    expect(change.after.people["23"].title).toBe("Principal Engineer");
    expect(change.history).toEqual([]);
    const plan = (await admin.send("/api/plans", { name: "Quiet plan", note: "" })).body.summary.id;
    await admin.run({ type: "movePeople", ids: [LISA], managerId: DAVID }, plan);
    await expect.poll(() => a.seen.filter((e) => e.data?.planId === plan).length).toBe(1);
    await admin.run({ type: "setAdmins", add: [LISA], remove: [] });
    await expect.poll(() => l.seen.at(-1)?.event).toBe("reload");
    expect(JSON.stringify(l.seen)).not.toContain("Quiet");
    await admin.run({ type: "setAdmins", add: [], remove: [LISA] });
    await admin.send("/api/access/remove", { id: LISA });
    await expect.poll(() => l.seen.at(-1)?.event).toBe("bye");
    a.stop(); l.stop();
    lisa = await join_(LISA);
  });
  it("drops a browser that has stopped listening", async () => {
    const before = server.listeners.size;
    const socket = connect(Number(new URL(url).port), "127.0.0.1");
    socket.on("error", () => {});
    socket.write(`GET /api/events HTTP/1.1\r\nHost: x\r\nCookie: org=${admin.cookies.get("org")}\r\n\r\n`);
    socket.pause();
    await expect.poll(() => server.listeners.size).toBe(before + 1);
    const after = { people: {}, teams: {}, company: "x".repeat(200_000) };
    const doc = store.doc;
    for (let i = 0; i < 300 && server.listeners.size > before; i++) {
      server.announce({ before: doc, after: doc, outcome: { doc, text: "", tone: "info" }, delta: { planId: null, from: doc.rev, rev: doc.rev, after, history: [] } }, "");
      await new Promise((r) => setTimeout(r, 1));
    }
    expect(server.listeners.size).toBe(before);
    socket.destroy();
  });
  it("keeps edits made at the same moment by different people", async () => {
    const results = await Promise.all([
      admin.run({ type: "editPerson", id: "40", set: { title: "One" } }), admin.run({ type: "editPerson", id: "40", set: { location: "Two" } }),
      priya.run({ type: "switchTeam", personId: LISA, from: "T2", to: "T1" }), lisa.run({ type: "editProfile", set: { about: "Three" } }),
    ]);
    expect(results.map((r) => r.status)).toEqual([200, 200, 200, 200]);
    expect(store.doc.data.people["40"]).toMatchObject({ title: "One", location: "Two" });
    expect(store.doc.data.people[LISA]).toMatchObject({ about: "Three", teamIds: ["T1", "T6"] });
  });
  it("won't save an import that was compared with an older chart", async () => {
    const { data, rev } = store.doc;
    const after = diff(movePeople(data, ["40"], "13"), data);
    await admin.run({ type: "editPerson", id: "41", set: { title: "Changed" } });
    expect((await admin.run({ type: "import", rev, after, file: "f.xlsx" })).body.error).toMatch(/changed while/);
    expect((await admin.run({ type: "import", rev: rev + 1, after, file: "f.xlsx" })).status).toBe(200);
  });
});

describe("plans, the past and restarts", () => {
  it("publishes a plan and removes it", async () => {
    const id = (await admin.send("/api/plans", { name: "Move Lisa", note: "" })).body.summary.id;
    const moved = await admin.run({ type: "movePeople", ids: [LISA], managerId: DAVID, teamId: "T3" }, id);
    expect(moved.body.delta.planId).toBe(id);
    expect(store.doc.data.people[LISA].managerId).toBe(PRIYA);
    expect((await admin.send(`/api/plans/${id}/publish`, { choices: {}, rev: 0 })).body.error).toMatch(/Check the changes again/);
    expect((await admin.send(`/api/plans/${id}/publish`, { choices: {}, rev: store.doc.rev })).status).toBe(200);
    expect(store.doc.data.people[LISA].managerId).toBe(DAVID);
    expect((await admin.get(`/api/plans/${id}`)).status).toBe(404);
  });
  it("shows the chart as it was, and lists every change", async () => {
    const moment = store.doc.history[1].at;
    const past = (await admin.get(`/api/org/at?time=${encodeURIComponent(moment)}`)).body;
    expect(past.people[LISA].managerId).toBe(PRIYA);
    const start = (await admin.get("/api/org/at?time=2000-01-01")).body;
    expect(start.people["23"].title).toBe("Senior Backend Developer");
    const csv = await (await admin.fetch("/api/history.csv")).text();
    expect(csv.trim().split("\r\n").length - 1).toBe(store.doc.history.length);
  });
  it("is the same after a restart, including undo and sign-ins", () => {
    store.backup("2030-01-01");
    expect(readdirSync(join(dir, "backups"))).toEqual(["org-2029-01-01.db", "org-2030-01-01.db"]);
    const strip = (d: OrgDocument) => ({ ...d, history: d.history.map((h) => ({ ...h, before: null })) });
    for (const f of [file, join(dir, "backups", "org-2030-01-01.db")]) {
      const again = new Store(f);
      expect(strip(again.doc)).toEqual(JSON.parse(JSON.stringify(strip(store.doc))));
      expect(again.doc.history[0].before).toEqual(JSON.parse(JSON.stringify(store.doc.history[0].before)));
      expect(again.listPlans().length).toBe(store.listPlans().length);
      again.close();
    }
  });
  it("changes nothing when saving fails", async () => {
    const { rev } = store.doc;
    store.db.exec("CREATE TRIGGER broken BEFORE INSERT ON changes BEGIN SELECT RAISE(ABORT, 'disk'); END");
    const silent = console.error;
    console.error = () => {};
    expect((await admin.run({ type: "editPerson", id: "41", set: { title: "Lost" } })).status).toBe(500);
    console.error = silent;
    store.db.exec("DROP TRIGGER broken");
    expect(store.doc.rev).toBe(rev);
    expect((await admin.run({ type: "editPerson", id: "41", set: { title: "Kept" } })).status).toBe(200);
  });
});

describe("single sign-on", () => {
  async function signIn(with_: Record<string, unknown>, tamper?: (back: string) => string) {
    claims = with_;
    const b = new Browser();
    const go = await b.fetch("/api/sso/start");
    let back = (await fetch(go.headers.get("location")!, { redirect: "manual" })).headers.get("location")!;
    if (tamper) back = tamper(back);
    const end = await b.fetch(back.replace(url, ""));
    return { to: end.headers.get("location"), b, back };
  }
  const quiet = async <T>(work: () => Promise<T>) => { const was = console.error; console.error = () => {}; try { return await work(); } finally { console.error = was; } };
  it("lets in people who are in the chart", async () => {
    const { to, b, back } = await signIn({ email: store.doc.data.people["23"].email });
    expect(to).toBe("/");
    expect((await b.get("/api/session")).body).toMatchObject({ me: "23", hasPassword: false });
    expect((await quiet(() => b.fetch(back.replace(url, "")))).headers.get("location")).toBe("/?problem=sso"); // used twice
  });
  it("turns away strangers, unverified addresses, wrong audiences and forged tokens", async () => {
    expect((await signIn({ email: "stranger@test.example" })).to).toBe("/?problem=unknown");
    expect((await signIn({ email: "ada@test.example", email_verified: false })).to).toBe("/?problem=unknown");
    expect((await signIn({ email: "ada@test.example", email_verified: "false" })).to).toBe("/?problem=unknown");
    expect((await signIn({ preferred_username: "ada@test.example" })).to).toBe("/?problem=unknown");
    await quiet(async () => {
      expect((await signIn({ email: "ada@test.example", aud: "other" })).to).toBe("/?problem=sso");
      expect((await signIn({ email: "ada@test.example", nonce: "other" })).to).toBe("/?problem=sso");
      expect((await signIn({ email: "ada@test.example" }, (b) => b.replace(/state=[^&]*/, "state=x"))).to).toBe("/?problem=sso");
      badSignature = true;
      expect((await signIn({ email: "ada@test.example" })).to).toBe("/?problem=sso");
      badSignature = false;
    });
  });
  it("won't accept a directory shared by every company", () => {
    expect(() => createSso({ issuer: "https://login.microsoftonline.com/common/v2.0", clientId: "a", clientSecret: "b", baseUrl: url, label: "" })).toThrow(/your own tenant/);
  });
});
