import type { OrgData, OrgDocument, Plan, PlanSummary } from "../types/org";
import { execute, record } from "./commands";
import type { Command, Context, Outcome } from "./commands";
import { OrgError } from "./ops";
import { compareOrgs, mergePlan, publishable } from "./plan";
import type { Merge, Side } from "./plan";
import { roleOf } from "./view";

/** What can be done with a plan. Shared by the browser and the server, like `execute`. */

function admin(doc: OrgDocument, id: string | null) {
  if (!id || roleOf(doc.data, id) !== "admin") throw new OrgError("Only an admin can work on plans.");
  return doc.data.people[id];
}

export function startPlan(live: OrgDocument, actorId: string | null, name: string, note: string, ctx: Context): Plan {
  const me = admin(live, actorId);
  if (!name.trim()) throw new OrgError("Give the plan a name.");
  return {
    id: ctx.newKey(), name: name.trim(), note: note.trim(), byId: me.id, byName: me.name, at: ctx.now, updatedAt: ctx.now,
    base: live.data, doc: { rev: 1, data: live.data, requests: [], history: [] },
  };
}

export function editPlan(live: OrgDocument, plan: Plan, actorId: string | null, c: Command, ctx: Context): { plan: Plan; outcome: Outcome } {
  const me = admin(live, actorId);
  // Whoever is planning may well be moved or removed inside the plan, so their rights come from the live chart.
  const outcome = execute(plan.doc, me.id, c, { ...ctx, inPlan: true }, me);
  return { plan: outcome.doc === plan.doc ? plan : { ...plan, doc: outcome.doc, updatedAt: ctx.now }, outcome };
}

/** Pulls live changes into the plan, so it is compared with the chart as it is now. */
export function refreshPlan(live: OrgDocument, plan: Plan, actorId: string | null, choices: Record<string, Side>, ctx: Context): { plan: Plan; merge: Merge } {
  const me = admin(live, actorId);
  const merge = publishable(plan.base, plan.doc.data, live.data, choices);
  // Earlier steps of the plan no longer apply one by one to the new starting point.
  const doc: OrgDocument = { ...record(plan.doc, merge.next, me, ctx, "Brought in changes from the live chart", merge.dropped), requests: [] };
  doc.history = doc.history.map((h) => ({ ...h, before: null }));
  return { plan: { ...plan, base: live.data, doc, updatedAt: ctx.now }, merge };
}

export function publishPlan(live: OrgDocument, plan: Plan, actorId: string | null, choices: Record<string, Side>, rev: number, ctx: Context): Outcome {
  const me = admin(live, actorId);
  if (rev !== live.rev) throw new OrgError("The live chart changed while you were reviewing. Check the changes again before publishing.");
  const { next, dropped } = publishable(plan.base, plan.doc.data, live.data, choices);
  const d = compareOrgs(live.data, next);
  if (!d.total) throw new OrgError("This plan doesn't change anything in the live chart.");
  const detail = [
    ...d.moved.slice(0, 60).map((m) => `${m.person.name}: ${m.from} → ${m.to}`),
    ...d.joined.slice(0, 40).map((p) => `Added ${p.name}`), ...d.left.slice(0, 40).map((p) => `Removed ${p.name}`),
    ...d.newTeams.slice(0, 40).map((t) => `New team ${t.name}`), ...d.removedTeams.slice(0, 40).map((t) => `Deleted team ${t.name}`), ...dropped,
  ];
  const text = `Published plan "${plan.name}"`;
  const doc = record(live, next, me, ctx, text, detail);
  return { doc, text, tone: "success", undoId: doc.history[0].id };
}

export const previewPlan = (live: OrgData, plan: Pick<Plan, "base">, planned: OrgData, choices: Record<string, Side>) => mergePlan(plan.base, planned, live, choices);

export function summarize({ base, doc, ...rest }: Plan): PlanSummary {
  return { ...rest, changes: compareOrgs(base, doc.data).total };
}
