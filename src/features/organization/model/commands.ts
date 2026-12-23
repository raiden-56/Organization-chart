import type { ChangeRequest, HistoryEntry, OrgData, OrgDocument, Patch, Person, Role, Team } from "../types/org";
import {
  addPerson, applyPatch, diff, isBelow, movePeople, newId, OrgError, rememberIds, removeDepartment, removePerson, removeTeam,
  renameDepartment, saveTeam, setAdmins, setDepartment, someoneElse, switchTeam, updatePerson, validateOrg, withDepartment,
} from "./ops";
import type { RemovePlan } from "./ops";
import { describeChange } from "./sheet";
import { indexOrg, roleOf } from "./view";
import { plural } from "../utils/text";

/**
 * Every edit is one of these. They are plain data, so the browser can send them to a server,
 * and `execute` below decides whether they are allowed and what they do. The browser and the
 * server run this same file, so the two can't disagree about the rules.
 */
export type RequestInput = Pick<ChangeRequest, "kind" | "personId" | "personName" | "managerId" | "teamId" | "person" | "note">;
export type ProfileFields = Partial<Pick<Person, "phone" | "location" | "about" | "image">>;

export type Command =
  | { type: "addPerson"; person: Partial<Person> }
  | { type: "editPerson"; id: string; set: Partial<Person> }
  | { type: "editProfile"; set: ProfileFields }
  | { type: "movePeople"; ids: string[]; managerId: string | null; teamId?: string | null }
  | { type: "removePerson"; id: string; plan: RemovePlan }
  | { type: "saveTeam"; id?: string; set: Partial<Pick<Team, "name" | "description" | "managerId">>; add: string[]; remove: string[] }
  | { type: "removeTeam"; id: string }
  | { type: "switchTeam"; personId: string; from: string | null; to: string | null }
  | { type: "setDepartment"; ids: string[]; department: string }
  | { type: "saveDepartment"; from: string; to: string; color: string }
  | { type: "removeDepartment"; name: string }
  | { type: "renameOrg"; company: string }
  | { type: "setAdmins"; add: string[]; remove: string[] }
  /** The new value of every record the file changes, checked as a whole. `rev` is the version it was compared with. */
  | { type: "import"; rev: number; after: Patch; file: string }
  | { type: "undo"; id: string }
  | { type: "ask"; request: RequestInput }
  | { type: "decide"; id: string; status: "approved" | "declined" | "withdrawn"; reply: string };

export interface Outcome {
  doc: OrgDocument;
  text: string;
  tone: "success" | "info";
  /** Set when the change can be undone straight away. */
  undoId?: string;
  /** Someone worth showing in the chart afterwards. */
  personId?: string;
}

export interface Context {
  now: string;
  newKey: () => string;
  /** Plans hold structure only: no requests, admins or profiles. */
  inPlan?: boolean;
}

const HISTORY_LIMIT = 300;
/** Old values kept for undo and for looking back, counted in records so a few big imports can't fill the storage. */
const KEEP_RECORDS = 40_000;
const HANDLED_REQUESTS = 300;
/** Per person, so nobody can bury the admins or fill the storage. */
const OPEN_REQUESTS = 50;

const LIVE_ONLY = new Set<Command["type"]>(["editProfile", "renameOrg", "setAdmins", "ask", "decide"]);

const count = (p: Patch | null, extra = 1) => (p ? Object.keys(p.people).length + Object.keys(p.teams).length + extra : 0);

/**
 * Requests about, by or to someone who has left can't go ahead, and must not pass to whoever gets their ID or seat next.
 */
function closeRequests(requests: ChangeRequest[], was: OrgData, now: OrgData, touched: Patch["people"]): ChangeRequest[] {
  const left = new Set(Object.keys(touched).filter((id) => {
    const [a, b] = [was.people[id], now.people[id]];
    return a && a.status !== "open" && (!b || b.status === "open" || someoneElse(a, b));
  }));
  const gone = (r: ChangeRequest) => [r.byId, r.personId, r.managerId].find((id) => id && left.has(id));
  if (!left.size || !requests.some(gone)) return requests;
  return requests.map((r) => {
    const id = gone(r);
    if (!id) return r;
    const byId = left.has(r.byId) ? "" : r.byId;
    return r.status === "pending" ? { ...r, byId, status: "declined", reply: `${was.people[id].name} is no longer in the chart.` } : { ...r, byId };
  });
}

export function record(doc: OrgDocument, next: OrgData, actor: Person, ctx: Context, summary: string, detail: string[], undoes?: string): OrgDocument {
  const before = diff(doc.data, next);
  const entry: HistoryEntry = {
    id: ctx.newKey(), at: ctx.now, byId: actor.id, byName: actor.name, summary, detail, before, ...(undoes && { undoes }),
  };
  let kept = 0;
  const history = [entry, ...doc.history].slice(0, HISTORY_LIMIT).map((h, i) => {
    kept += count(h.before);
    return i > 0 && kept > KEEP_RECORDS && h.before ? { ...h, before: null } : h;
  });
  return { ...doc, rev: doc.rev + 1, data: rememberIds(next, before), requests: closeRequests(doc.requests, doc.data, next, before.people), history };
}

/** Whether undoing can be tried. It still fails if something it touched has changed since. */
export const canUndo = (h: HistoryEntry) => !h.undone && !h.undoes && Boolean(h.before || h.canUndo);

export function describeRequest(data: OrgData, r: ChangeRequest): string {
  const name = (id?: string | null) => (id ? (data.people[id]?.name ?? "someone who has left") : "nobody");
  const team = r.teamId && data.teams[r.teamId] ? ` in ${data.teams[r.teamId].name}` : "";
  if (r.kind === "add") return `Add ${r.personName} (${r.person?.title || "no title"}) under ${name(r.managerId)}${team}`;
  if (r.kind === "move") return `Move ${r.personName} to report to ${name(r.managerId)}${team}`;
  return `Remove ${r.personName} from the chart`;
}

/** What managers may do without asking, always inside their own area. */
function managerMay(data: OrgData, me: string, role: Role, c: Command): boolean {
  if (role !== "manager") return false;
  const mine = (teamId: string | null | undefined) => Boolean(teamId) && data.teams[teamId!]?.managerId === me;
  const below = (id: string) => isBelow(data.people, id, me);
  switch (c.type) {
    case "saveTeam": {
      const owner = c.set.managerId === undefined ? (c.id ? data.teams[c.id]?.managerId : null) : c.set.managerId;
      return owner === me && (!c.id || mine(c.id)) && c.add.every((id) => below(id) || Boolean(c.id && data.people[id]?.teamIds.includes(c.id)));
    }
    case "removeTeam": return mine(c.id);
    case "switchTeam": return (below(c.personId) || (mine(c.from) && data.people[c.personId]?.teamIds.includes(c.from!))) && [c.from, c.to].every((t) => t === null || mine(t));
    default: return false;
  }
}

const nameOf = (data: OrgData, id: string | null | undefined, none = "nobody") => (id ? (data.people[id]?.name ?? none) : none);

interface Edit { next: OrgData; summary: string; detail?: string[]; personId?: string }

function edit(doc: OrgDocument, me: Person, c: Command): Edit {
  const d = doc.data;
  const who = (id: string): Person => {
    if (!d.people[id]) throw new OrgError("That person is no longer in the organization.");
    return d.people[id];
  };
  switch (c.type) {
    case "addPerson": {
      const id = c.person.id?.trim() || newId("E", d.people, d.last?.E);
      const next = addPerson(d, { ...c.person, id });
      const added = next.people[id];
      return { next, summary: `Added ${added.name}`, detail: added.managerId ? [`Reports to ${nameOf(d, added.managerId)}`] : [], personId: id };
    }
    case "editPerson":
    case "editProfile": {
      const id = c.type === "editProfile" ? me.id : c.id;
      const before = who(id);
      const next = updatePerson(d, id, c.set);
      const fields = describeChange(d, next, before, next.people[id]);
      const photo = (before.image ?? "") !== (next.people[id].image ?? "") ? ["Photo changed"] : [];
      if (!fields.length && !photo.length) return { next: d, summary: "" };
      return {
        next, summary: c.type === "editProfile" ? `${before.name} updated their profile` : `Edited ${before.name}`,
        detail: [...fields.map((f) => `${f.label}: ${f.from} → ${f.to}`), ...photo],
      };
    }
    case "movePeople": {
      const people = c.ids.map(who);
      if (!people.length) throw new OrgError("Choose who to move.");
      const what = people.length === 1 ? people[0].name : plural(people.length, "person", "people");
      return {
        next: movePeople(d, c.ids, c.managerId, c.teamId), personId: people[0].id,
        summary: `Moved ${what} to ${nameOf(d, c.managerId, "the top of the chart")}`,
        detail: people.length > 1 ? people.slice(0, 50).map((p) => p.name) : [],
      };
    }
    case "removePerson": {
      const p = who(c.id);
      const index = indexOrg(d);
      const reports = index.reports.get(c.id)?.length ?? 0;
      const teams = index.teamsOf.get(c.id)?.length ?? 0;
      const holds = [reports && plural(reports, "direct report"), teams && plural(teams, "team")].filter(Boolean).join(" and ");
      return {
        next: removePerson(d, c.id, c.plan),
        summary: c.plan.mode === "open" ? `${p.name} left, position kept open` : `Removed ${p.name}`,
        detail: holds && c.plan.mode === "reassign" ? [`${holds} passed to ${nameOf(d, c.plan.toId)}`] : [],
      };
    }
    case "saveTeam": {
      const before = c.id ? d.teams[c.id] : undefined;
      if (c.id && !before) throw new OrgError("That team no longer exists.");
      const managerId = c.set.managerId === undefined ? (before?.managerId ?? null) : c.set.managerId;
      const members = new Set(c.id ? (indexOrg(d).members.get(c.id) ?? []).map((p) => p.id) : []);
      c.add.forEach((id) => members.add(who(id).id));
      c.remove.forEach((id) => members.delete(id));
      const name = (c.set.name ?? before?.name ?? "").trim();
      const next = saveTeam(d, {
        id: c.id, name, managerId, description: (c.set.description ?? before?.description ?? "").trim(),
        department: before?.department || (managerId ? d.people[managerId]?.department : "") || "",
      }, [...members]);
      return { next, summary: `${before ? "Edited" : "Created"} team ${name}`, detail: [`${plural(members.size, "member")}, managed by ${nameOf(d, managerId)}`] };
    }
    case "removeTeam": return { next: removeTeam(d, c.id), summary: `Deleted team ${d.teams[c.id]?.name}` };
    case "switchTeam": return {
      next: switchTeam(d, c.personId, c.from, c.to),
      summary: `${who(c.personId).name} is now in ${c.to ? (d.teams[c.to]?.name ?? "another team") : "no team"}`,
    };
    case "setDepartment": {
      const department = c.department.trim();
      if (!department) throw new OrgError("Department name is required.");
      return {
        next: setDepartment(d, c.ids, department),
        summary: `Moved ${plural(c.ids.length, "person", "people")} to ${department}`, detail: c.ids.slice(0, 50).map((id) => who(id).name),
      };
    }
    case "saveDepartment": {
      const to = c.to.trim();
      if (c.from && !(c.from in d.departments)) throw new OrgError(`There is no department called "${c.from}" any more.`);
      return {
        next: renameDepartment(d, c.from, to, c.color),
        summary: !c.from ? `Added department ${to}` : c.from === to ? `Changed the colour of ${to}` : `Renamed ${c.from} to ${to}`,
      };
    }
    case "removeDepartment": return { next: removeDepartment(d, c.name), summary: `Deleted department ${c.name}` };
    case "renameOrg": {
      const company = c.company.trim();
      if (!company) throw new OrgError("The organization needs a name.");
      return { next: company === d.company ? d : { ...d, company }, summary: `Renamed the organization to ${company}` };
    }
    case "setAdmins": {
      if (c.remove.includes(me.id)) throw new OrgError("You can't remove yourself. Ask another admin to do it.");
      const ids = [...new Set([...d.adminIds.filter((id) => !c.remove.includes(id)), ...c.add])];
      return { next: setAdmins(d, ids), summary: "Changed who is an admin", detail: ids.map((id) => who(id).name) };
    }
    case "import": {
      if (c.rev !== doc.rev) throw new OrgError("The chart changed while you were reviewing this file. Go back one step to compare it again.");
      if (!count(c.after, 0) && !c.after.departments && !c.after.adminIds) throw new OrgError("There is nothing in this file to save.");
      const next = applyPatch(d, { ...c.after, company: undefined });
      validateOrg(next);
      const added = Object.keys(c.after.people).filter((id) => !d.people[id]);
      const removed = Object.keys(c.after.people).filter((id) => c.after.people[id] === null && d.people[id]);
      const changed = Object.keys(c.after.people).filter((id) => d.people[id] && c.after.people[id]);
      const parts = [added.length && `${added.length} added`, changed.length && `${changed.length} changed`, removed.length && `${removed.length} removed`].filter(Boolean);
      return {
        next, summary: `Imported ${c.file}: ${parts.join(", ") || "teams updated"}`,
        detail: [
          ...added.slice(0, 40).map((id) => `Added ${next.people[id].name}`),
          ...changed.slice(0, 40).map((id) => `${next.people[id].name}: ${describeChange(d, next, d.people[id], next.people[id]).map((f) => f.label.toLowerCase()).join(", ")}`),
          ...removed.slice(0, 40).map((id) => `Removed ${d.people[id].name}`),
        ],
      };
    }
    default: throw new OrgError("This can't be done here.");
  }
}

function ask(doc: OrgDocument, me: Person, role: Role, input: RequestInput, ctx: Context): Outcome {
  if (role === "employee") throw new OrgError("Only managers can ask for changes.");
  if (doc.requests.filter((r) => r.status === "pending" && r.byId === me.id).length >= OPEN_REQUESTS) throw new OrgError(`You already have ${OPEN_REQUESTS} open requests. Wait for an admin to handle some, or withdraw them.`);
  const d = doc.data;
  const target = input.kind === "add" ? input.managerId : input.personId;
  const own = target === me.id && input.kind === "add";
  if (!own && !(target && isBelow(d.people, target, me.id))) throw new OrgError("You can only ask for changes to people below you.");
  if (input.kind !== "add" && doc.requests.some((r) => r.status === "pending" && r.kind !== "add" && r.personId === input.personId)) {
    throw new OrgError(`There is already an open request about ${nameOf(d, input.personId)}.`);
  }
  // Same checks an admin's own edit gets, before it is sent.
  if (input.kind === "add") addPerson(d, { ...input.person, name: input.personName, managerId: input.managerId ?? null, id: undefined });
  if (input.kind === "move") movePeople(d, [input.personId!], input.managerId ?? null, input.teamId);
  const request: ChangeRequest = {
    ...input, personName: input.kind === "add" ? input.personName : nameOf(d, input.personId),
    id: ctx.newKey(), byId: me.id, byName: me.name, at: ctx.now, status: "pending",
  };
  return { doc: { ...doc, rev: doc.rev + 1, requests: trimRequests([request, ...doc.requests]) }, text: "Request sent to your admins", tone: "success" };
}

function trimRequests(list: ChangeRequest[]): ChangeRequest[] {
  let handled = 0;
  return list.filter((r) => r.status === "pending" || ++handled <= HANDLED_REQUESTS);
}

function decide(doc: OrgDocument, me: Person, role: Role, c: Extract<Command, { type: "decide" }>, ctx: Context): Outcome {
  const request = doc.requests.find((r) => r.id === c.id);
  if (!request || request.status !== "pending") throw new OrgError("This request has already been handled.");
  if (c.status === "withdrawn" ? request.byId !== me.id : role !== "admin") throw new OrgError("Only an admin can decide on requests.");
  let next = doc;
  const text = `Approved: ${describeRequest(doc.data, request)}`;
  let personId = request.personId;
  if (c.status === "approved") {
    const d = doc.data;
    if (request.kind !== "add" && !d.people[request.personId!]) throw new OrgError(`${request.personName} is no longer in the chart. Decline this request instead.`);
    let data: OrgData;
    if (request.kind === "add") {
      personId = newId("E", d.people, d.last?.E);
      data = addPerson(d, { ...request.person, name: request.personName, id: personId, managerId: request.managerId ?? null, teamIds: request.teamId && d.teams[request.teamId] ? [request.teamId] : [] });
    } else if (request.kind === "move") data = movePeople(d, [request.personId!], request.managerId ?? null, request.teamId && d.teams[request.teamId] ? request.teamId : null);
    else {
      data = removePerson(d, request.personId!, { mode: "reassign", toId: d.people[request.personId!].managerId });
      personId = undefined;
    }
    next = record(doc, data, me, ctx, text, [`Requested by ${request.byName}`]);
  } else next = { ...doc, rev: doc.rev + 1 };
  next = { ...next, requests: trimRequests(next.requests.map((r) => (r.id === c.id ? { ...r, status: c.status, reply: c.reply, decidedBy: me.name } : r))) };
  return c.status === "approved"
    ? { doc: next, text, tone: "success", undoId: next.history[0].id, personId }
    : { doc: next, text: `Request ${c.status}`, tone: "info" };
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const lines = (d: OrgData) => Object.values(d.people).map((p) => [p.id, p.managerId]).sort((a, b) => (a[0]! < b[0]! ? -1 : 1));

function undo(doc: OrgDocument, me: Person, role: Role, id: string, ctx: Context): Outcome {
  const at = doc.history.findIndex((h) => h.id === id);
  const entry = doc.history[at];
  if (entry?.undone) throw new OrgError("This was already undone.");
  if (entry && role !== "admin" && entry.byId !== me.id) throw new OrgError("Only an admin can undo someone else's change.");
  if (!entry?.before || entry.undoes || doc.history.slice(0, at).some((h) => !h.before)) throw new OrgError("This can't be undone any more. Make the change by hand instead.");

  const now = doc.data;
  const then = doc.history.slice(0, at).reduce((data, h) => applyPatch(data, h.before!), now);
  const { before } = entry;
  const lost = Object.keys(before.people).find((x) => !same(then.people[x], now.people[x])) ?? Object.keys(before.teams).find((x) => !same(then.teams[x], now.teams[x]));
  const what = lost && (now.people[lost] ?? then.people[lost] ?? now.teams[lost] ?? then.teams[lost])?.name;
  if (lost || (["departments", "adminIds", "company"] as const).some((k) => before[k] !== undefined && !same(then[k], now[k]))) {
    throw new OrgError(`${what ?? "The same setting"} was changed again after this, so undoing it would lose the newer change. Undo the newer one first.`);
  }
  // A manager's reach comes from the reporting lines and teams, so it has to be the same as when they made the change.
  if (role !== "admin" && !(same(then.teams, now.teams) && same(then.adminIds, now.adminIds) && same(lines(then), lines(now)))) {
    throw new OrgError("The chart changed after this, so only an admin can undo it now.");
  }
  let next = applyPatch(now, before);
  for (const x of [...Object.values(before.people), ...Object.values(before.teams)]) if (x) next = withDepartment(next, x.department);
  try { validateOrg(next); } catch (e) { throw new OrgError(`This can't be undone on its own, because of a later change. ${(e as Error).message}`); }
  const done = record(doc, next, me, ctx, `Undid: ${entry.summary}`, [], entry.id);
  return { doc: { ...done, history: done.history.map((h) => (h.id === id ? { ...h, undone: true } : h)) }, text: `Undone: ${entry.summary}`, tone: "info" };
}

/** Checks permission, applies the edit and records it. Throws OrgError with a message for the user when it isn't allowed.
 * `asAdmin` is for plans, where whoever is planning may have been moved or removed in the plan itself. */
export function execute(doc: OrgDocument, actorId: string | null, c: Command, ctx: Context, asAdmin?: Person): Outcome {
  const actor = asAdmin ?? (actorId ? doc.data.people[actorId] : undefined);
  if (!actor) throw new OrgError("Choose who you are first.");
  const role: Role = asAdmin ? "admin" : roleOf(doc.data, actor.id);
  if (ctx.inPlan && LIVE_ONLY.has(c.type)) throw new OrgError("This can't be part of a plan. Leave the plan to do it.");
  if (c.type === "ask") return ask(doc, actor, role, c.request, ctx);
  if (c.type === "decide") return decide(doc, actor, role, c, ctx);
  if (c.type === "undo") return undo(doc, actor, role, c.id, ctx);
  const allowed = role === "admin" || c.type === "editProfile" || managerMay(doc.data, actor.id, role, c);
  if (!allowed) throw new OrgError("Only an admin can do this.");
  const { next, summary, detail = [], personId } = edit(doc, actor, c);
  if (next === doc.data) return { doc, text: "", tone: "info", personId };
  const saved = record(doc, next, actor, ctx, summary, detail);
  return { doc: saved, text: summary, tone: "success", undoId: saved.history[0].id, personId };
}

/** The chart as it was at a moment in the past, or null when the history doesn't go back that far. */
export function dataAt(data: OrgData, newestFirst: Pick<HistoryEntry, "at" | "before">[], moment: string): OrgData | null {
  let out = data;
  for (const h of newestFirst) {
    if (h.at <= moment) return out;
    if (!h.before) return null;
    out = applyPatch(out, h.before);
  }
  return out;
}

