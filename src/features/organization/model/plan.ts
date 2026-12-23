import type { OrgData, Person, Team } from "../types/org";
import { idNumber, newId, someoneElse, validateOrg } from "./ops";
import { describeChange } from "./sheet";
import { indexOrg } from "./view";

export interface Difference {
  joined: Person[];
  left: Person[];
  /** New manager. Someone can be both moved and changed. */
  moved: { person: Person; from: string; to: string }[];
  changed: { person: Person; fields: { label: string; from: string; to: string }[] }[];
  newTeams: Team[];
  removedTeams: Team[];
  changedTeams: { team: Team; fields: { label: string; from: string; to: string }[] }[];
  total: number;
}

function teamFields(before: OrgData, after: OrgData, a: Team, b: Team) {
  const who = (d: OrgData, id: string | null) => (id ? (d.people[id]?.name ?? id) : "Nobody");
  const out: { label: string; from: string; to: string }[] = [];
  if (a.name !== b.name) out.push({ label: "Name", from: a.name, to: b.name });
  if (a.managerId !== b.managerId) out.push({ label: "Manager", from: who(before, a.managerId), to: who(after, b.managerId) });
  if (a.department !== b.department) out.push({ label: "Department", from: a.department || "Blank", to: b.department || "Blank" });
  if (a.description !== b.description) out.push({ label: "Description", from: a.description || "Blank", to: b.description || "Blank" });
  return out;
}

const comparisons = new WeakMap<OrgData, WeakMap<OrgData, Difference>>();

export function compareOrgs(before: OrgData, after: OrgData): Difference {
  const hit = comparisons.get(before)?.get(after);
  if (hit) return hit;
  const out: Difference = { joined: [], left: [], moved: [], changed: [], newTeams: [], removedTeams: [], changedTeams: [], total: 0 };
  for (const p of Object.values(after.people)) {
    const was = before.people[p.id];
    if (!was) { out.joined.push(p); continue; }
    if (was === p) continue;
    const fields = describeChange(before, after, was, p);
    const boss = fields.find((f) => f.label === "Reports to");
    if (boss) out.moved.push({ person: p, from: boss.from, to: boss.to });
    const rest = fields.filter((f) => f !== boss);
    if (rest.length) out.changed.push({ person: p, fields: rest });
  }
  for (const p of Object.values(before.people)) if (!after.people[p.id]) out.left.push(p);
  for (const t of Object.values(after.teams)) {
    const was = before.teams[t.id];
    if (!was) { out.newTeams.push(t); continue; }
    if (was === t) continue;
    const fields = teamFields(before, after, was, t);
    if (fields.length) out.changedTeams.push({ team: t, fields });
  }
  for (const t of Object.values(before.teams)) if (!after.teams[t.id]) out.removedTeams.push(t);
  out.total = out.joined.length + out.left.length + out.newTeams.length + out.removedTeams.length + out.changedTeams.length
    + new Set([...out.moved, ...out.changed].map((c) => c.person.id)).size;
  if (!comparisons.has(before)) comparisons.set(before, new WeakMap());
  comparisons.get(before)!.set(after, out);
  return out;
}

export type Side = "plan" | "live";

export interface Conflict {
  /** Stable, so a choice survives working the merge out again. */
  key: string;
  name: string;
  field: string;
  plan: string;
  live: string;
}

export interface Merge {
  next: OrgData;
  conflicts: Conflict[];
  /** Things in the plan that no longer apply, in words. */
  dropped: string[];
}

const PERSON_FIELDS = ["name", "email", "title", "department", "location", "managerId", "status", "phone", "startDate", "about", "image"] as const;
const TEAM_FIELDS = ["name", "managerId", "department", "description"] as const;
const LABEL: Record<string, string> = {
  name: "Name", email: "Email", title: "Job title", department: "Department", location: "Location", managerId: "Reports to",
  status: "Status", phone: "Phone", startDate: "Start date", about: "About", image: "Photo", description: "Description",
};

/** Adds and removes what the plan added and removed, whatever else happened to the list meanwhile. */
function mergeList(base: string[], plan: string[], live: string[]): string[] {
  const gone = base.filter((x) => !plan.includes(x));
  const extra = plan.filter((x) => !base.includes(x) && !live.includes(x));
  const merged = [...live.filter((x) => !gone.includes(x)), ...extra];
  // Keeps the plan's choice of main team, which is the first in the list.
  if (plan[0] && plan[0] !== base[0] && merged.includes(plan[0])) return [plan[0], ...merged.filter((x) => x !== plan[0])];
  return merged;
}

/** Takes out people whose record now describes somebody else in the live chart. Their reports go to the next one up. */
function without(d: OrgData, gone: Set<string>): OrgData {
  if (!gone.size) return d;
  const up = (id: string | null) => { while (id && gone.has(id)) id = d.people[id]?.managerId ?? null; return id; };
  const people = Object.values(d.people).filter((p) => !gone.has(p.id)).map((p) => ({ ...p, managerId: up(p.managerId), dottedIds: p.dottedIds.filter((x) => !gone.has(x)) }));
  return { ...d, people: Object.fromEntries(people.map((p) => [p.id, p])), teams: Object.fromEntries(Object.values(d.teams).map((t) => [t.id, { ...t, managerId: up(t.managerId) }])) };
}

/** New people and teams get their IDs in the plan, and the live chart may have handed out the same ones since. */
function renumber(base: OrgData, plan: OrgData, live: OrgData): OrgData {
  const people = new Map<string, string>();
  const teams = new Map<string, string>();
  const takenPeople: Record<string, unknown> = { ...base.people, ...plan.people, ...live.people };
  const takenTeams: Record<string, unknown> = { ...base.teams, ...plan.teams, ...live.teams };
  // Taken since also counts when that person has already left again.
  const since = (prefix: "E" | "T", id: string) => { const n = idNumber(prefix, id); return n > (base.last?.[prefix] ?? 0) && n <= (live.last?.[prefix] ?? 0); };
  for (const id in plan.people) if (!base.people[id] && (live.people[id] || since("E", id))) { const to = newId("E", takenPeople, live.last?.E); takenPeople[to] = true; people.set(id, to); }
  for (const id in plan.teams) if (!base.teams[id] && (live.teams[id] || since("T", id))) { const to = newId("T", takenTeams, live.last?.T); takenTeams[to] = true; teams.set(id, to); }
  if (!people.size && !teams.size) return plan;
  const p = (id: string) => people.get(id) ?? id;
  const t = (id: string) => teams.get(id) ?? id;
  return {
    ...plan,
    people: Object.fromEntries(Object.values(plan.people).map((x) => [p(x.id), { ...x, id: p(x.id), managerId: x.managerId && p(x.managerId), dottedIds: x.dottedIds.map(p), teamIds: x.teamIds.map(t) }])),
    teams: Object.fromEntries(Object.values(plan.teams).map((x) => [t(x.id), { ...x, id: t(x.id), managerId: x.managerId && p(x.managerId) }])),
  };
}

/**
 * Applies what a plan changed to the live chart, which may have moved on since the plan was started.
 * Only fields changed on both sides, to different values, need a choice.
 */
export function mergePlan(started: OrgData, planned: OrgData, live: OrgData, choices: Record<string, Side> = {}): Merge {
  const replaced = new Set(Object.values(started.people).filter((p) => p.status !== "open" && live.people[p.id] && someoneElse(p, live.people[p.id])).map((p) => p.id));
  const base = without(started, replaced);
  const plan = renumber(base, without(planned, replaced), live);
  const conflicts: Conflict[] = [];
  const dropped = [...replaced].filter((id) => JSON.stringify(started.people[id]) !== JSON.stringify(planned.people[id]))
    .map((id) => `${started.people[id].name}'s place now belongs to ${live.people[id].name}, so the plan's changes to it are skipped.`);
  const show = (d: OrgData, field: string, value: unknown) => (field === "managerId" ? (value ? (d.people[value as string]?.name ?? String(value)) : "Nobody") : field === "image" ? (value ? "Has a photo" : "No photo") : String(value ?? "") || "Blank");

  function pick<T extends Person | Team>(kind: string, fields: readonly string[], b: T, p: T, l: T): T {
    const out = { ...l } as Record<string, unknown>;
    for (const f of fields) {
      const [bv, pv, lv] = [b, p, l].map((x) => (x as unknown as Record<string, unknown>)[f] ?? (f === "managerId" ? null : ""));
      if (pv === bv || pv === lv) continue;
      if (lv !== bv) {
        const key = `${kind}:${b.id}:${f}`;
        conflicts.push({ key, name: l.name, field: kind === "team" && f === "managerId" ? "Team manager" : LABEL[f], plan: show(plan, f, pv), live: show(live, f, lv) });
        if ((choices[key] ?? "plan") === "live") continue;
      }
      out[f] = (p as unknown as Record<string, unknown>)[f];
    }
    return out as unknown as T;
  }
  const edited = (a: unknown, b: unknown) => a !== b && JSON.stringify(a) !== JSON.stringify(b);

  const people: Record<string, Person> = { ...live.people };
  const teams: Record<string, Team> = { ...live.teams };
  for (const id of new Set([...Object.keys(base.people), ...Object.keys(plan.people)])) {
    const [b, p, l] = [base.people[id], plan.people[id], live.people[id]];
    if (b === p) continue;
    if (!b) { people[id] = p; continue; }
    if (!p) {
      if (!l) continue;
      if (edited(b, l)) {
        const key = `person:${id}:gone`;
        conflicts.push({ key, name: l.name, field: "Removed or kept", plan: "Removed", live: "Kept, and changed since the plan was started" });
        if ((choices[key] ?? "plan") === "live") continue;
      }
      delete people[id];
      continue;
    }
    if (!edited(b, p)) continue;
    if (!l) { dropped.push(`${p.name} has left the live chart, so the plan's changes to them are skipped.`); continue; }
    const next = pick("person", PERSON_FIELDS, b, p, l);
    people[id] = { ...next, teamIds: mergeList(b.teamIds, p.teamIds, l.teamIds), dottedIds: mergeList(b.dottedIds, p.dottedIds, l.dottedIds) };
  }
  for (const id of new Set([...Object.keys(base.teams), ...Object.keys(plan.teams)])) {
    const [b, p, l] = [base.teams[id], plan.teams[id], live.teams[id]];
    if (b === p) continue;
    if (!b) { teams[id] = p; continue; }
    if (!p) { delete teams[id]; continue; }
    if (!edited(b, p)) continue;
    if (!l) { dropped.push(`Team ${p.name} was deleted from the live chart, so the plan's changes to it are skipped.`); continue; }
    teams[id] = pick("team", TEAM_FIELDS, b, p, l);
  }

  // Anyone whose manager is gone moves up to the closest one who is still here.
  const upward = (id: string | null): string | null => {
    const seen = new Set<string>();
    let at = id;
    while (at && !people[at] && !seen.has(at)) {
      seen.add(at);
      at = (live.people[at] ?? plan.people[at] ?? base.people[at])?.managerId ?? null;
    }
    return at && people[at] ? at : null;
  };
  for (const p of Object.values(people)) {
    const managerId = p.managerId && !people[p.managerId] ? upward(p.managerId) : p.managerId;
    const teamIds = p.teamIds.every((t) => teams[t]) ? p.teamIds : p.teamIds.filter((t) => teams[t]);
    const dottedIds = p.dottedIds.every((d) => people[d] && d !== managerId) ? p.dottedIds : p.dottedIds.filter((d) => people[d] && d !== managerId);
    if (managerId !== p.managerId || teamIds !== p.teamIds || dottedIds !== p.dottedIds) people[p.id] = { ...p, managerId: managerId === p.id ? null : managerId, teamIds, dottedIds };
  }
  for (const t of Object.values(teams)) if (t.managerId && !people[t.managerId]) teams[t.id] = { ...t, managerId: upward(t.managerId) };

  const departments = { ...live.departments };
  for (const [name, color] of Object.entries(plan.departments)) if (base.departments[name] !== color) departments[name] = color;
  const used = new Set([...Object.values(people), ...Object.values(teams)].map((x) => x.department));
  for (const name of Object.keys(base.departments)) if (!(name in plan.departments) && !used.has(name)) delete departments[name];
  const adminIds = live.adminIds.filter((id) => people[id] && people[id].status !== "open");
  return { next: { ...live, people, teams, departments, adminIds }, conflicts, dropped };
}

/** Same as mergePlan, but throws when the result wouldn't be a valid chart. */
export function publishable(base: OrgData, plan: OrgData, live: OrgData, choices: Record<string, Side>): Merge {
  const merge = mergePlan(base, plan, live, choices);
  validateOrg(merge.next);
  return merge;
}

export interface Stats {
  people: number;
  open: number;
  onLeave: number;
  managers: number;
  /** Levels from the top person down. */
  layers: number;
  averageSpan: number;
  /** Direct reports -> number of managers. */
  spans: Map<number, number>;
  /** People on each level, top first. */
  levels: number[];
  departments: [string, number][];
  locations: [string, number][];
  /** Years with the company -> people, for those with a start date. */
  tenure: { label: string; n: number }[];
  dated: number;
}

/** Figures for the whole organization, or for one person's part of it (including them). */
export function orgStats(data: OrgData, rootId: string | null = null, today = new Date()): Stats {
  const { roots, reports } = indexOrg(data);
  const levels: number[] = [];
  const spans = new Map<number, number>();
  const departments = new Map<string, number>();
  const locations = new Map<string, number>();
  const bands = [["Under 1 year", 1], ["1 to 2 years", 3], ["3 to 5 years", 6], ["6 to 10 years", 11], ["Over 10 years", Infinity]] as const;
  const tenure = bands.map(([label]) => ({ label: label as string, n: 0 }));
  let people = 0, open = 0, onLeave = 0, managers = 0, span = 0, dated = 0;
  let level = rootId && data.people[rootId] ? [data.people[rootId]] : roots;
  const add = (map: Map<string, number>, key: string) => map.set(key || "Not set", (map.get(key || "Not set") ?? 0) + 1);
  while (level.length) {
    levels.push(level.length);
    const below: Person[] = [];
    for (const p of level) {
      const kids = reports.get(p.id) ?? [];
      if (kids.length) { managers++; span += kids.length; spans.set(kids.length, (spans.get(kids.length) ?? 0) + 1); }
      for (const k of kids) below.push(k);
      if (p.status === "open") { open++; continue; }
      people++;
      if (p.status === "leave") onLeave++;
      add(departments, p.department);
      add(locations, p.location);
      if (p.startDate) {
        const years = (today.getTime() - Date.parse(p.startDate)) / 31_557_600_000;
        if (years >= 0) { dated++; tenure[bands.findIndex(([, max]) => years < max)].n++; }
      }
    }
    level = below;
  }
  const sorted = (map: Map<string, number>) => [...map].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return { people, open, onLeave, managers, layers: levels.length, averageSpan: managers ? span / managers : 0, spans, levels, departments: sorted(departments), locations: sorted(locations), tenure, dated };
}
