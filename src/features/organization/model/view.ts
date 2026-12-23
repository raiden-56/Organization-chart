import type { OrgData, Person, Role, Team } from "../types/org";
import { DEFAULT_DEPARTMENT_COLOR } from "../constants";

export interface OrgIndex {
  roots: Person[];
  reports: Map<string, Person[]>;
  /** Everyone below a person, at any depth. */
  headcount: Map<string, number>;
  /** Teams by manager. More than one entry means a multi-team manager. */
  teamsOf: Map<string, Team[]>;
  members: Map<string, Person[]>;
  /** People caught in a reporting loop, or below one: they can't be drawn. */
  unreachable: Person[];
}

const NONE: never[] = [];
const cache = new WeakMap<OrgData, OrgIndex>();

function push<T>(map: Map<string, T[]>, key: string, value: T) {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

/** Built once per version of the data, in a single pass, so it stays quick with 10,000+ people. */
export function indexOrg(data: OrgData): OrgIndex {
  const hit = cache.get(data);
  if (hit) return hit;

  const roots: Person[] = [];
  const reports = new Map<string, Person[]>();
  const teamsOf = new Map<string, Team[]>();
  const members = new Map<string, Person[]>();
  for (const p of Object.values(data.people)) {
    if (p.managerId && data.people[p.managerId]) push(reports, p.managerId, p);
    else roots.push(p);
    for (const t of p.teamIds) if (data.teams[t]) push(members, t, p);
  }
  for (const t of Object.values(data.teams)) if (t.managerId) push(teamsOf, t.managerId, t);

  const order: Person[] = [];
  const stack = [...roots];
  while (stack.length) {
    const p = stack.pop()!;
    order.push(p);
    stack.push(...(reports.get(p.id) ?? NONE));
  }
  const headcount = new Map<string, number>();
  for (let i = order.length - 1; i >= 0; i--) {
    let n = 0;
    for (const r of reports.get(order[i].id) ?? NONE) n += 1 + headcount.get(r.id)!;
    headcount.set(order[i].id, n);
  }
  const people = Object.values(data.people);
  const unreachable = order.length === people.length ? [] : people.filter((p) => !headcount.has(p.id));

  const index = { roots, reports, headcount, teamsOf, members, unreachable };
  cache.set(data, index);
  return index;
}

/** From the top of the organization down to the person, inclusive. */
export function chainTo(data: OrgData, id: string): Person[] {
  const chain: Person[] = [];
  const seen = new Set<string>();
  let current: Person | undefined = data.people[id];
  while (current && !seen.has(current.id)) {
    chain.unshift(current);
    seen.add(current.id);
    current = current.managerId ? data.people[current.managerId] : undefined;
  }
  return chain;
}

export function peopleBelow(data: OrgData, id: string): Person[] {
  const { reports } = indexOrg(data);
  const out: Person[] = [];
  const seen = new Set([id]);
  const queue = [...(reports.get(id) ?? NONE)];
  while (queue.length) {
    const p = queue.shift()!;
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    out.push(p);
    queue.push(...(reports.get(p.id) ?? NONE));
  }
  return out;
}

export interface TeamGroup {
  team: Team;
  /** Members who also report directly to this manager. */
  direct: Person[];
  /** Members who report to somebody else. */
  others: Person[];
}

/** Split a manager's reports by the teams they run; `rest` is everyone in none of them. */
export function groupReports(data: OrgData, managerId: string): { groups: TeamGroup[]; rest: Person[] } {
  const { reports, teamsOf, members } = indexOrg(data);
  const teams = teamsOf.get(managerId) ?? NONE;
  const ids = new Set(teams.map((t) => t.id));
  const placed = new Map<string, Person[]>();
  const rest: Person[] = [];
  for (const r of reports.get(managerId) ?? NONE) {
    // Someone in two of the manager's teams is drawn once, in the first.
    const home = r.teamIds.find((t) => ids.has(t));
    if (home) push(placed, home, r);
    else rest.push(r);
  }
  const groups = teams.map((team) => ({
    team,
    direct: placed.get(team.id) ?? [],
    others: (members.get(team.id) ?? NONE).filter((m) => m.managerId !== managerId),
  }));
  return { groups, rest };
}

export function roleOf(data: OrgData, id: string | null): Role {
  if (!id || !data.people[id]) return "employee";
  if (data.adminIds.includes(id)) return "admin";
  const index = indexOrg(data);
  return index.reports.has(id) || index.teamsOf.has(id) ? "manager" : "employee";
}

export function colorOf(data: OrgData, department: string): string {
  return (department && data.departments[department]) || DEFAULT_DEPARTMENT_COLOR;
}

/** Department colours are picked to read well on white, so on a dark background they are lightened. */
export const departmentInk = (color: string) => `color-mix(in oklab, ${color} var(--mui-palette-chart-deptOwn), white)`;

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "?";
  const letters = words.length === 1 ? [words[0]] : [words[0], words[words.length - 1]];
  return letters.map((w) => Array.from(w)[0]).join("").toUpperCase();
}

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** How many letters have to be added, dropped, changed or swapped to get from one word to the other. */
function typos(a: string, b: string): number {
  let before: number[] = [], row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + Number(a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
    }
    before = row;
    row = next;
  }
  return row[b.length];
}

/** For when nothing matches: names that are a typing mistake or two away. */
export function closestPeople(data: OrgData, query: string, limit = 3): Person[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const hits: { p: Person; off: number }[] = [];
  for (const p of Object.values(data.people)) {
    const names = fold(p.name).split(/\s+/);
    let off = 0;
    for (const w of words) {
      const best = Math.min(...names.map((n) => typos(w, n)));
      off = best <= Math.max(1, Math.floor(w.length / 3)) ? off + best : Infinity;
    }
    if (off < Infinity) hits.push({ p, off });
  }
  return hits.sort((a, b) => a.off - b.off || a.p.name.localeCompare(b.p.name)).slice(0, limit).map((h) => h.p);
}

/** Accent-insensitive; every word has to match somewhere. Name matches come first. */
export function searchPeople(data: OrgData, query: string, limit = Infinity): Person[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const { teamsOf } = indexOrg(data);
  const byName: Person[] = [];
  const byOther: Person[] = [];
  for (const p of Object.values(data.people)) {
    const name = fold(p.name);
    if (words.every((w) => name.includes(w))) {
      byName.push(p);
      continue;
    }
    const teams = [...p.teamIds.map((t) => data.teams[t]?.name ?? ""), ...(teamsOf.get(p.id) ?? NONE).map((t) => t.name)].join(" ");
    const all = fold(`${p.name} ${p.title} ${p.department} ${p.location} ${p.email} ${p.id} ${teams}`);
    if (words.every((w) => all.includes(w))) byOther.push(p);
  }
  const first = fold(query.trim());
  byName.sort((a, b) => Number(fold(b.name).startsWith(first)) - Number(fold(a.name).startsWith(first)));
  return [...byName, ...byOther].slice(0, limit);
}

export interface Finding {
  key: string;
  title: string;
  hint: string;
  severity: "error" | "warning" | "info";
  personIds: string[];
  teamIds: string[];
}

export const WIDE_SPAN = 12;

/** Things an admin would want to know about before someone else spots them. */
export function checkHealth(data: OrgData): Finding[] {
  const { roots, reports, unreachable, members } = indexOrg(data);
  const people = Object.values(data.people);
  const teams = Object.values(data.teams);
  const ids = (list: { id: string }[]) => list.map((x) => x.id);
  const emails = new Map<string, Person[]>();
  people.forEach((p) => p.email && push(emails, p.email.toLowerCase(), p));

  const all: Finding[] = [
    { key: "loop", severity: "error", title: "Stuck in a reporting loop", hint: "They report to each other, so the chart can't show them. Give one of them a different manager.", personIds: ids(unreachable), teamIds: [] },
    { key: "email", severity: "error", title: "Share an email address", hint: "Each person needs their own address.", personIds: [...emails.values()].filter((l) => l.length > 1).flatMap(ids), teamIds: [] },
    { key: "top", severity: "warning", title: "Have no manager", hint: "Fine for co-founders. Otherwise, pick who they report to.", personIds: roots.length > 1 ? ids(roots) : [], teamIds: [] },
    { key: "lead", severity: "warning", title: "Teams without a manager", hint: "Choose who runs them.", personIds: [], teamIds: ids(teams.filter((t) => !t.managerId || !data.people[t.managerId])) },
    { key: "seat", severity: "warning", title: "Open positions with people reporting to them", hint: "These teams have no acting manager.", personIds: ids(people.filter((p) => p.status === "open" && reports.has(p.id))), teamIds: [] },
    { key: "span", severity: "info", title: `Have more than ${WIDE_SPAN} direct reports`, hint: "Consider splitting the group or adding a lead.", personIds: ids(people.filter((p) => (reports.get(p.id)?.length ?? 0) > WIDE_SPAN)), teamIds: [] },
    { key: "empty", severity: "info", title: "Teams with nobody in them", hint: "Add members or delete the team.", personIds: [], teamIds: ids(teams.filter((t) => !members.has(t.id))) },
    { key: "nomail", severity: "info", title: "Have no email address", hint: "Colleagues can't contact them from the chart.", personIds: ids(people.filter((p) => !p.email && p.status !== "open")), teamIds: [] },
  ];
  return all.filter((f) => f.personIds.length + f.teamIds.length > 0);
}
