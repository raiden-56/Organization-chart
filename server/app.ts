import { randomBytes, timingSafeEqual, createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { HttpBindings } from "@hono/node-server";
import { getConnInfo } from "@hono/node-server/conninfo";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import type { Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { compress } from "hono/compress";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { secureHeaders } from "hono/secure-headers";
import { streamSSE } from "hono/streaming";
import type { SSEStreamingApi } from "hono/streaming";
import { z } from "zod";
import type { Delta, HistoryEntry, OrgDocument, Role } from "../src/features/organization/types/org";
import type { Command } from "../src/features/organization/model/commands";
import { addPerson, isEmail, OrgError } from "../src/features/organization/model/ops";
import { summarize } from "../src/features/organization/model/planning";
import { blankOrg, sampleOrg } from "../src/features/organization/model/seed";
import { toCsv } from "../src/features/organization/model/sheet";
import { roleOf } from "../src/features/organization/model/view";
import { Access, TooMany } from "./access";
import * as shape from "./schema";
import type { Sso } from "./sso";
import { NotFound, Store } from "./store";
import type { Committed } from "./store";

export interface Options {
  store: Store;
  /** The address people open, such as https://org.example.com. Decides cookie security and which sites may post here. */
  baseUrl: string;
  /** Printed when the server starts, so only whoever runs it can create the first admin. */
  setupCode: string;
  sso?: Sso | null;
  /** Set only behind a proxy you control; otherwise anyone could pretend to come from another address. */
  trustProxy?: boolean;
  sessionDays?: number;
  /** Called once, after the first admin has been created. */
  onSetup?: () => void;
  dist?: string;
}

type Env = { Variables: { me: string; token: string; adminOnly: boolean } };
/** `waiting` counts messages not yet taken by the browser; `cut` ends the connection without waiting for it. */
interface Listener { stream: SSEStreamingApi; personId: string; token: string; role: Role; waiting: number; cut: () => void }

class SignedOut extends Error {}
class NotAllowed extends Error {}
/** A browser this far behind has stalled. It loads everything again when it comes back. */
const MOST_WAITING = 100;

const sameText = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

/** Old values stay on the server. Browsers only learn whether a change can be undone. */
const outward = (h: HistoryEntry): HistoryEntry => ({ ...h, before: null, canUndo: h.before !== null });

/** What each role receives: requests and history are not for everyone. */
export function visible(doc: OrgDocument, me: string, role: Role): OrgDocument {
  return {
    rev: doc.rev, data: doc.data,
    requests: role === "admin" ? doc.requests : doc.requests.filter((r) => r.byId === me),
    history: role === "admin" ? doc.history.map(outward) : [],
  };
}
function visibleDelta(d: Delta, me: string, role: Role): Delta {
  const requests = d.requests && (role === "admin" ? d.requests : d.requests.filter((r) => r.byId === me));
  return { ...d, requests, history: role === "admin" ? d.history.map(outward) : [], undone: role === "admin" ? d.undone : undefined };
}

export function createApp(o: Options) {
  const { store } = o;
  const access = new Access(store, o.sessionDays, Boolean(o.sso));
  const base = new URL(o.baseUrl);
  const secure = base.protocol === "https:";
  const cookie = secure ? "__Host-org" : "org";
  const seen = secure ? "__Host-seen" : "seen";
  const listeners = new Set<Listener>();
  const app = new Hono<Env>();

  const ip = (c: Context) => (o.trustProxy && c.req.header("x-forwarded-for")?.split(",").at(-1)?.trim()) || getConnInfo(c).remote.address || "unknown";
  const role = (id: string) => roleOf(store.doc.data, id);
  const read = async <T>(c: Context, type: z.ZodType<T>): Promise<T> => {
    const body = await c.req.json().catch(() => null);
    // A request can be sent slowly on purpose, and the sender may have lost their rights since it began.
    const { me, token, adminOnly } = (c as Context<Env>).var;
    if (me && access.who(token) !== me) throw new SignedOut();
    if (adminOnly && role(me) !== "admin") throw new NotAllowed();
    const parsed = type.safeParse(body);
    if (parsed.success) return parsed.data;
    const issue = parsed.error.issues[0];
    throw new OrgError(`Something in this request isn't valid${issue?.path.length ? ` (${issue.path.slice(0, 6).join(" ")})` : ""}: ${issue?.message ?? "unknown"}.`);
  };
  const start = (c: Context, personId: string) => {
    const { token, maxAge } = access.open(personId);
    setCookie(c, cookie, token, { httpOnly: true, secure, sameSite: "Lax", path: "/", maxAge });
    const mark = access.browserMark(personId);
    if (mark) setCookie(c, seen, mark, { httpOnly: true, secure, sameSite: "Lax", path: "/", maxAge: 180 * 86_400 });
  };
  const follow = (me: string) => (after: OrgDocument) => access.follow(store.doc, after, me);

  app.onError((e, c) => {
    if (e instanceof OrgError) return c.json({ error: e.message }, 422);
    if (e instanceof TooMany) return c.json({ error: e.message }, 429);
    if (e instanceof SignedOut) return c.json({ error: "Sign in to continue." }, 401);
    if (e instanceof NotAllowed) return c.json({ error: "Only an admin can do this." }, 403);
    if (e instanceof NotFound) return c.json({ error: e.message }, 404);
    console.error(new Date().toISOString(), c.req.method, c.req.path, e);
    return c.json({ error: "Something went wrong on the server. Nothing was changed." }, 500);
  });

  app.use(secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", "data:", "blob:"],
      connectSrc: ["'self'"], objectSrc: ["'none'"], baseUri: ["'none'"], formAction: ["'self'"], frameAncestors: ["'none'"],
    },
    xFrameOptions: "DENY", referrerPolicy: "same-origin",
    strictTransportSecurity: secure ? "max-age=31536000" : false,
  }));
  app.use(compress());

  // Another website can't make a signed-in browser change anything here.
  app.use("/api/*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    if (c.req.method !== "GET" && c.req.method !== "HEAD") {
      const origin = c.req.header("origin");
      if (origin !== base.origin || !c.req.header("content-type")?.startsWith("application/json")) return c.json({ error: `Open the app at ${base.origin} to make changes.` }, 403);
    }
    return next();
  });
  const small = bodyLimit({ maxSize: 512 * 1024, onError: (c) => c.json({ error: "This is too large to send." }, 413) });
  const large = bodyLimit({ maxSize: 40 * 1024 * 1024, onError: (c) => c.json({ error: "This is too large to send." }, 413) });

  app.get("/api/health", (c) => { store.db.prepare("SELECT 1").get(); return c.json({ ok: true }); });

  // Before signing in

  app.get("/api/session", (c) => {
    const me = access.who(getCookie(c, cookie));
    const person = me && store.ready ? store.doc.data.people[me] : undefined;
    return c.json({ setup: !store.ready, me: person?.id ?? null, sso: o.sso?.label ?? null, hasPassword: person ? Boolean(access.account(person.id)?.password) : false });
  });

  app.post("/api/setup", small, async (c) => {
    if (store.ready) throw new OrgError("This organization is already set up. Sign in instead.");
    const address = ip(c);
    access.throttle([[`setup ${address}`, 10]]);
    const f = await read(c, z.object({ code: z.string().max(100), company: z.string().max(100), name: z.string().max(200), title: z.string().max(200), email: shape.email, password: shape.password, sample: z.boolean() }));
    if (!sameText(f.code.trim(), o.setupCode)) {
      access.failed([`setup ${address}`]);
      throw new OrgError("That setup code isn't right. It is printed where the server was started.");
    }
    if (!f.company.trim() || !f.name.trim()) throw new OrgError("Fill in the organization name and your name.");
    if (!isEmail(f.email)) throw new OrgError("Use a valid email address. You sign in with it.");
    access.checkPassword(f.password, f);
    const hashed = await access.hash(f.password);
    const admin = { name: f.name.trim(), title: f.title.trim(), email: f.email };
    let data = blankOrg(f.company.trim(), admin);
    let id = "E1";
    if (f.sample) {
      const sample = sampleOrg();
      id = "ADMIN";
      data = { ...addPerson({ ...sample, company: f.company.trim() }, { ...admin, id, managerId: "1", department: "Executive" }), adminIds: [id] };
    }
    store.create(data, () => access.saveAccount(data.people[id], hashed));
    access.log("setup", admin.name, admin.name, address);
    o.onSetup?.();
    start(c, id);
    return c.json({ ok: true });
  });

  app.post("/api/sign-in", small, async (c) => {
    const f = await read(c, z.object({ email: shape.email, password: shape.password }));
    const address = ip(c);
    const [pair, mail, from] = [`${f.email.toLowerCase()} ${address}`, `mail ${f.email.toLowerCase()}`, `ip ${address}`];
    const known = access.knownBrowser(store.doc.data, f.email, getCookie(c, seen));
    const limits: [string, number][] = known ? [[`known ${known}`, 10]] : [[pair, 10], [mail, 100], [from, 100]];
    access.throttle(limits);
    // Counted before checking, so many guesses at the same moment can't slip through together.
    access.failed(limits.map(([key]) => key));
    const person = await access.signIn(store.doc.data, f.email, f.password);
    if (!person) {
      access.log("failed", f.email, "", address);
      return c.json({ error: "That email and password don't match. If you haven't signed in before, ask an admin for a link." }, 401);
    }
    if (known) access.succeeded(`known ${known}`);
    else { access.succeeded(pair); access.refund(mail); access.refund(from); }
    access.log("signed in", person.name, person.name, address);
    start(c, person.id);
    return c.json({ ok: true });
  });

  app.post("/api/invite/look", small, async (c) => {
    const { token } = await read(c, z.object({ token: z.string().max(100) }));
    const id = access.invited(token);
    const person = id && store.ready ? store.doc.data.people[id] : undefined;
    if (!person) throw new OrgError("This link has expired or was already used. Ask an admin for a new one.");
    return c.json({ name: person.name, email: person.email, company: store.doc.data.company });
  });
  app.post("/api/invite/accept", small, async (c) => {
    const { token, password } = await read(c, z.object({ token: z.string().max(100), password: shape.password }));
    const person = () => { const id = access.invited(token); return id ? store.doc.data.people[id] : undefined; };
    const first = person();
    if (!first) throw new OrgError("This link has expired or was already used. Ask an admin for a new one.");
    access.checkPassword(password, first);
    const hashed = await access.hash(password);
    const still = person();
    if (!still) throw new OrgError("This link has expired or was already used. Ask an admin for a new one.");
    access.acceptInvite(token, still, hashed);
    dropStreams((l) => l.personId === still.id);
    access.log("chose a password", still.name, still.name, ip(c));
    start(c, still.id);
    return c.json({ ok: true });
  });

  if (o.sso) {
    const { sso } = o;
    const pass = secure ? "__Host-sso" : "sso";
    app.get("/api/sso/start", async (c) => {
      const { url, state } = await sso.begin();
      setCookie(c, pass, state, { httpOnly: true, secure, sameSite: "Lax", path: "/", maxAge: 600 });
      return c.redirect(url);
    });
    app.get("/api/sso/callback", async (c) => {
      const state = getCookie(c, pass);
      deleteCookie(c, pass, { path: "/", secure });
      const back = (why: string) => c.redirect(`/?problem=${why}`);
      if (!state || !store.ready) return back("sso");
      let email: string | null;
      try {
        email = await sso.finish(new URL(c.req.url).search, state);
      } catch (e) {
        console.error(new Date().toISOString(), "Single sign-on failed:", (e as Error).message);
        return back("sso");
      }
      const person = email ? access.personByEmail(store.doc.data, email) : undefined;
      if (!person) {
        access.log("failed", email ?? "unknown", "", ip(c));
        return back("unknown");
      }
      if (!access.account(person.id)) access.saveAccount(person, null);
      access.log("signed in", person.name, person.name, ip(c));
      start(c, person.id);
      return c.redirect("/");
    });
  }

  // Everything below needs a signed-in person who is still in the chart

  app.use("/api/*", async (c, next) => {
    const token = getCookie(c, cookie);
    const me = access.who(token);
    if (!me || !store.ready || !store.doc.data.people[me]) return c.json({ error: "Sign in to continue." }, 401);
    c.set("me", me);
    c.set("token", token!);
    return next();
  });

  app.post("/api/sign-out", small, (c) => {
    access.close(c.var.token);
    dropStreams((l) => l.token === c.var.token);
    deleteCookie(c, cookie, { path: "/", secure });
    return c.json({ ok: true });
  });
  app.post("/api/password", small, async (c) => {
    const f = await read(c, z.object({ current: shape.password, next: shape.password }));
    const { me, token } = c.var;
    const person = store.doc.data.people[me];
    access.throttle([[`password ${me}`, 10]]);
    access.failed([`password ${me}`]);
    if (!(await access.signIn(store.doc.data, person.email, f.current))) throw new OrgError("Your current password isn't right.");
    access.succeeded(`password ${me}`);
    access.checkPassword(f.next, person);
    const hashed = await access.hash(f.next);
    // Hashing takes a moment, and access may have been taken away meanwhile.
    if (access.who(token) !== me || !access.account(me)) return c.json({ error: "Sign in to continue." }, 401);
    access.setPassword(me, hashed);
    access.closeOthers(me, token);
    setCookie(c, seen, access.browserMark(me), { httpOnly: true, secure, sameSite: "Lax", path: "/", maxAge: 180 * 86_400 });
    dropStreams((l) => l.personId === me && l.token !== token);
    access.log("changed password", person.name, person.name, ip(c));
    return c.json({ ok: true });
  });

  app.get("/api/org", (c) => {
    const { me } = c.var;
    const r = role(me);
    return c.json({ doc: visible(store.doc, me, r), plans: r === "admin" ? store.listPlans().map(summarize) : [], since: r === "admin" ? store.startedAt : null });
  });

  /** Every change is kept for good, so nobody but an admin gets to make them by the thousand. */
  const pace = (me: string, cmd: Command) => {
    if (role(me) === "admin") return;
    const limits: [string, number][] = [[`change ${me}`, 200], ...(cmd.type === "editProfile" && cmd.set.image ? [[`photo ${me}`, 10] as [string, number]] : [])];
    access.throttle(limits, "That's a lot of changes in a short time. Wait a few minutes and try again.");
    access.failed(limits.map(([key]) => key));
  };

  app.post("/api/commands", large, async (c) => {
    const { me } = c.var;
    // Only admins send large imports; nobody else gets to make the server read 40 MB.
    if (role(me) !== "admin" && Number(c.req.header("content-length") ?? Infinity) > 512 * 1024) return c.json({ error: "This is too large to send." }, 413);
    const f = await read(c, z.object({ command: shape.command, planId: shape.planId.nullable() }));
    pace(me, f.command);
    const done = store.run(me, f.command, f.planId, follow(me));
    if (!done) return c.json({ delta: null, text: "", tone: "info" });
    announce(done, c.var.token);
    return c.json(reply(done, me));
  });
  const reply = ({ delta, outcome }: Committed, me: string) => {
    const { text, tone, undoId, personId } = outcome;
    return { delta: visibleDelta(delta, me, delta.planId ? "admin" : role(me)), text, tone, undoId, personId };
  };

  // Admins only from here

  const adminOnly = new Hono<Env>();
  adminOnly.use(async (c, next) => {
    if (role(c.var.me) !== "admin") throw new NotAllowed();
    c.set("adminOnly", true);
    return next();
  });

  const planBody = z.object({ name: z.string().max(100), note: z.string().max(2000) });
  const outPlan = (id: string) => {
    const p = store.plan(id);
    return { summary: summarize(p), base: p.base, doc: { ...p.doc, history: p.doc.history.map(outward) } };
  };
  adminOnly.post("/plans", small, async (c) => {
    const f = await read(c, planBody);
    const plan = store.startPlan(c.var.me, f.name, f.note);
    plansChanged();
    return c.json(outPlan(plan.id));
  });
  adminOnly.get("/plans/:id", (c) => c.json(outPlan(c.req.param("id"))));
  adminOnly.post("/plans/:id/rename", small, async (c) => {
    const f = await read(c, planBody);
    store.renamePlan(c.req.param("id"), f.name, f.note);
    plansChanged();
    return c.json({ ok: true });
  });
  adminOnly.post("/plans/:id/refresh", small, async (c) => {
    const id = c.req.param("id");
    const f = await read(c, z.object({ choices: shape.choices }));
    store.refreshPlan(id, c.var.me, f.choices);
    plansChanged(id);
    return c.json(outPlan(id));
  });
  adminOnly.post("/plans/:id/publish", small, async (c) => {
    const f = await read(c, z.object({ choices: shape.choices, rev: z.number() }));
    const done = store.publishPlan(c.req.param("id"), c.var.me, f.choices, f.rev, follow(c.var.me));
    announce(done, c.var.token);
    plansChanged();
    return c.json(reply(done, c.var.me));
  });
  adminOnly.delete("/plans/:id", (c) => {
    store.deletePlan(c.req.param("id"));
    plansChanged();
    return c.json({ ok: true });
  });

  adminOnly.get("/org/at", (c) => {
    const time = Date.parse(c.req.query("time") ?? "");
    if (Number.isNaN(time)) throw new OrgError("Choose a date.");
    return c.json(store.at(new Date(time).toISOString()));
  });
  adminOnly.get("/history.csv", (c) => {
    const rows = [...store.audit()].map((h) => [h.at, h.byName, h.summary, h.detail.join("; "), h.undone ? "Yes" : ""]);
    c.header("Content-Type", "text/csv; charset=utf-8");
    c.header("Content-Disposition", 'attachment; filename="change-history.csv"');
    return c.body(toCsv(["When (UTC)", "Who", "Change", "Details", "Undone later"], rows));
  });

  adminOnly.get("/access", (c) => c.json(access.overview()));
  adminOnly.post("/access/invite", small, async (c) => {
    const { ids } = await read(c, z.object({ ids: z.array(z.string().max(100)).min(1).max(5000) }));
    const { people } = store.doc.data;
    const links = store.transaction(() => ids.map((id) => {
      const p = Object.hasOwn(people, id) ? people[id] : undefined;
      if (!p || p.status === "open") throw new OrgError("That person is no longer in the organization.");
      if (!p.email) throw new OrgError(`${p.name} needs an email address first. They sign in with it.`);
      // After the #, so the link's secret never reaches a server log.
      return { id, name: p.name, email: p.email, link: `${base.origin}/#invite=${access.invite(p)}` };
    }));
    store.transaction(() => links.forEach((l) => access.log("link created", l.name, people[c.var.me].name, ip(c))));
    return c.json({ links });
  });
  adminOnly.post("/access/remove", small, async (c) => {
    const { id } = await read(c, z.object({ id: z.string().max(100) }));
    if (id === c.var.me) throw new OrgError("You can't remove your own access. Ask another admin to do it.");
    access.remove(id);
    dropStreams((l) => l.personId === id);
    access.log("access removed", store.doc.data.people[id]?.name ?? id, store.doc.data.people[c.var.me].name, ip(c));
    return c.json({ ok: true });
  });

  app.get("/api/photos/:hash", (c) => {
    const photo = store.photo(c.req.param("hash"));
    if (!photo) return c.json({ error: "Not found" }, 404);
    c.header("Content-Type", photo.type);
    c.header("Cache-Control", "private, max-age=31536000, immutable");
    return c.body(new Uint8Array(photo.bytes));
  });

  // Live updates

  app.get("/api/events", (c) => {
    const { me, token } = c.var;
    if ([...listeners].filter((l) => l.personId === me).length >= 20) return c.json({ error: "Too many open tabs." }, 429);
    c.header("X-Accel-Buffering", "no");
    return streamSSE(c, async (stream) => {
      const me_: Listener = { stream, personId: me, token, role: role(me), waiting: 0, cut: () => { (c.env as unknown as HttpBindings).outgoing.destroy(); } };
      listeners.add(me_);
      stream.onAbort(() => { listeners.delete(me_); });
      try {
        await stream.writeSSE({ event: "hello", data: JSON.stringify({ rev: store.doc.rev }) });
        while (!stream.aborted && !stream.closed && listeners.has(me_)) {
          await stream.sleep(20_000);
          if (access.who(token) !== me) break;
          if (listeners.has(me_)) await stream.writeSSE({ event: "ping", data: "" });
        }
      } finally {
        listeners.delete(me_);
      }
    });
  });

  function send(l: Listener, event: string, data: unknown) {
    if (++l.waiting > MOST_WAITING) { listeners.delete(l); l.cut(); return; }
    void l.stream.writeSSE({ event, data: JSON.stringify(data) }).then(() => { l.waiting--; }, () => listeners.delete(l));
  }
  function dropStreams(which: (l: Listener) => boolean) {
    for (const l of [...listeners]) if (which(l)) { listeners.delete(l); void l.stream.writeSSE({ event: "bye", data: "" }).then(() => l.stream.close()).catch(() => {}); }
  }
  /** Tells every open browser what changed, leaving out what that person may not see. */
  function announce({ delta }: Committed, by: string) {
    dropStreams((l) => access.who(l.token) !== l.personId);
    for (const l of listeners) {
      const now = role(l.personId);
      if (now !== l.role) { l.role = now; send(l, "reload", {}); continue; }
      if (delta.planId && now !== "admin") continue;
      send(l, "change", { ...visibleDelta(delta, l.personId, now), mine: l.token === by });
    }
    if (delta.planId) plansChanged();
  }
  function plansChanged(reloaded?: string) {
    const plans = store.listPlans().map(summarize);
    for (const l of listeners) if (role(l.personId) === "admin") send(l, "plans", { plans, reloaded });
  }

  app.route("/api", adminOnly);
  app.all("/api/*", (c) => c.json({ error: "Not found" }, 404));

  // The app itself

  if (o.dist && existsSync(join(o.dist, "index.html"))) {
    const page = readFileSync(join(o.dist, "index.html"), "utf8").replace("<html ", '<html data-backend="server" ');
    app.use("/assets/*", async (c, next) => { await next(); if (c.res.ok) c.header("Cache-Control", "public, max-age=31536000, immutable"); });
    app.get("/index.html", (c) => c.redirect("/"));
    app.use(serveStatic({ root: o.dist, index: "none" }));
    // A file from an older release. Sending the page instead would be kept by browsers as if it were that file.
    app.get("/assets/*", (c) => { c.header("Cache-Control", "no-store"); return c.text("Not found", 404); });
    app.get("*", (c) => { c.header("Cache-Control", "no-cache"); return c.html(page); });
  }

  return { app, access, listeners, announce };
}

export const newSetupCode = () => randomBytes(6).toString("hex").replace(/(.{4})(?=.)/g, "$1-");
