import type { OrgDocument, Plan } from "../types/org";
import { dataAt, execute } from "../model/commands";
import type { Context } from "../model/commands";
import { OrgError } from "../model/ops";
import { editPlan, publishPlan, refreshPlan, startPlan, summarize } from "../model/planning";
import { sampleOrg } from "../model/seed";
import type { Backend, OpenPlan } from "./backend";

/**
 * Keeps everything in this browser (IndexedDB), for trying the app out without a server.
 * There is no sign-in, and other people don't see the changes.
 */
const DB = "org-chart";
const STORE = "documents";
const KEY = "organization";
const REV = "organization-rev";
const PLANS = "plans";
const USER = "org-chart-user";

const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("org-chart");
const context = (last?: string): Context => {
  const now = new Date();
  if (last && now.toISOString() <= last) now.setTime(Date.parse(last) + 1);
  return { now: now.toISOString(), newKey: () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}` };
};

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("Storage is in use by another tab."));
  });
}

type Get = <T>(key: string) => Promise<T | undefined>;
type Put = (key: string, value: unknown) => void;

/** One transaction for reading and writing, so two tabs can't overwrite each other's edit. */
async function transaction<T>(mode: IDBTransactionMode, work: (get: Get, put: Put) => Promise<T>): Promise<T> {
  const db = await open();
  try {
    const tx = db.transaction(STORE, mode);
    const store = tx.objectStore(STORE);
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error("Saving was interrupted."));
    });
    done.catch(() => {});
    const get: Get = (key) => new Promise((resolve, reject) => {
      const request = store.get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    let out: T;
    try {
      out = await work(get, (key, value) => void store.put(value, key));
    } catch (e) {
      try { tx.abort(); } catch { /* already over */ }
      throw e;
    }
    await done;
    return out;
  } finally {
    db.close();
  }
}

/** The stored document if another tab has moved on, otherwise the one already in memory. */
async function latest(get: Get, mine: OrgDocument): Promise<OrgDocument> {
  const rev = await get<number>(REV);
  return rev === undefined || rev === mine.rev ? mine : ((await get<OrgDocument>(KEY)) ?? mine);
}
const keep = (put: Put, doc: OrgDocument) => { put(KEY, doc); put(REV, doc.rev); };
const plansIn = async (get: Get) => (await get<Plan[]>(PLANS)) ?? [];
const pick = (plans: Plan[], id: string) => {
  const plan = plans.find((p) => p.id === id);
  if (!plan) throw new OrgError("This plan was published or deleted.");
  return plan;
};
const opened = (p: Plan): OpenPlan => ({ summary: summarize(p), base: p.base, doc: p.doc });
const told = () => channel?.postMessage("changed");

async function editPlans<T>(work: (plans: Plan[], get: Get, put: Put) => Promise<{ plans: Plan[]; out: T }>): Promise<T> {
  const out = await transaction("readwrite", async (get, put) => {
    const result = await work(await plansIn(get), get, put);
    put(PLANS, result.plans);
    return result.out;
  });
  told();
  return out;
}

const since = (doc: OrgDocument): string | null => {
  let from: string | null = null;
  for (const h of doc.history) { if (!h.before) break; from = h.at; }
  return from;
};

async function readAll() {
  const [stored, plans] = await transaction("readonly", async (get) => [await get<OrgDocument>(KEY), await plansIn(get)] as const);
  const doc = stored?.data?.people ? stored : { rev: 0, data: sampleOrg(), requests: [], history: [] };
  return { doc, plans: plans.map(summarize) };
}

export function rememberUser(id: string | null) {
  try { if (id) localStorage.setItem(USER, id); } catch { /* private window: the choice lasts until reload */ }
}
function readUser(): string | null {
  try { return localStorage.getItem(USER); } catch { return null; }
}

export const browserBackend: Backend = {
  kind: "browser",
  entry: async () => ({ state: "ready" }),
  async load() {
    const { doc, plans } = await readAll();
    return { doc, plans, userId: readUser(), since: since(doc) };
  },
  async run(now, command, planId) {
    if (planId) {
      return editPlans(async (plans, get) => {
        const live = await latest(get, now.live);
        const { plan, outcome } = editPlan(live, pick(plans, planId), now.userId, command, context());
        return { plans: plans.map((p) => (p.id === planId ? plan : p)), out: { ...outcome, doc: outcome.text ? plan.doc : undefined } };
      });
    }
    const out = await transaction("readwrite", async (get, put) => {
      const doc = await latest(get, now.live);
      const outcome = execute(doc, now.userId, command, context(doc.history[0]?.at));
      if (outcome.doc !== doc) keep(put, outcome.doc);
      return outcome;
    });
    if (out.text) told();
    return out;
  },
  startPlan: (now, name, note) => editPlans(async (plans, get) => {
    const plan = startPlan(await latest(get, now.live), now.userId, name, note, context());
    return { plans: [plan, ...plans], out: opened(plan) };
  }),
  openPlan: async (id) => opened(pick(await transaction("readonly", plansIn), id)),
  renamePlan: (id, name, note) => editPlans(async (plans) => {
    pick(plans, id);
    return { plans: plans.map((p) => (p.id === id ? { ...p, name: name.trim(), note: note.trim() } : p)), out: undefined };
  }),
  refreshPlan: (now, id, choices) => editPlans(async (plans, get) => {
    const { plan } = refreshPlan(await latest(get, now.live), pick(plans, id), now.userId, choices, context());
    return { plans: plans.map((p) => (p.id === id ? plan : p)), out: opened(plan) };
  }),
  publishPlan: (now, id, choices) => editPlans(async (plans, get, put) => {
    const doc = await latest(get, now.live);
    const out = publishPlan(doc, pick(plans, id), now.userId, choices, now.live.rev, context(doc.history[0]?.at));
    keep(put, out.doc);
    return { plans: plans.filter((p) => p.id !== id), out };
  }),
  deletePlan: (id) => editPlans(async (plans) => ({ plans: plans.filter((p) => p.id !== id), out: undefined })),
  at: async (now, moment) => dataAt(now.live.data, now.live.history, moment),
  async startOver(doc) {
    await transaction("readwrite", async (_, put) => { keep(put, doc); put(PLANS, []); });
    told();
  },
  listen(to) {
    if (!channel) return () => {};
    const heard = () => void readAll().then(to.replaced);
    channel.addEventListener("message", heard);
    return () => channel.removeEventListener("message", heard);
  },
};
