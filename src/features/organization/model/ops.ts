import type { OrgData, Patch, Person, Team } from "../types/org";
import { DEPARTMENT_PALETTE } from "../constants";

/** A rule was broken. The message is written to be shown to the user as is. */
export class OrgError extends Error {}

/** Records are plain objects, so names such as "constructor" would collide with built-ins. */
export function isReservedKey(key: string): boolean {
  return key in {};
}

export const isEmail = (value: string) => /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(value);

/** `last` is the highest number used so far, including by those who have left. */
export function newId(prefix: "E" | "T", taken: Record<string, unknown>, last = 0): string {
  let n = Math.max(Object.keys(taken).length, last) + 1;
  while (`${prefix}${n}` in taken) n++;
  return `${prefix}${n}`;
}

export const idNumber = (prefix: "E" | "T", id: string) => Number(new RegExp(`^${prefix}(\\d{1,9})$`).exec(id)?.[1] ?? 0);

/** Remembers the numbers of everyone and every team that came or went. `before` is what the change replaced. */
export function rememberIds(next: OrgData, before: Patch): OrgData {
  const highest = (prefix: "E" | "T", was: Record<string, unknown>, now: Record<string, unknown>) => {
    let n = next.last?.[prefix] ?? 0;
    for (const id in was) if (was[id] === null || !(id in now)) n = Math.max(n, idNumber(prefix, id));
    return n;
  };
  const last = { E: highest("E", before.people, next.people), T: highest("T", before.teams, next.teams) };
  return last.E === (next.last?.E ?? 0) && last.T === (next.last?.T ?? 0) ? next : { ...next, last };
}

type Named = Pick<Person, "name" | "email">;
/** The same record can end up describing another person. A new name alone, or a new address alone, is still the same one. */
export const someoneElse = (a: Named, b: Named) => a.name !== b.name && a.email.toLowerCase() !== b.email.toLowerCase();

export function blankPerson(patch: Partial<Person> = {}): Person {
  return {
    id: "", name: "", email: "", title: "", department: "", location: "",
    managerId: null, dottedIds: [], teamIds: [], status: "active", ...patch,
  };
}

function person(data: OrgData, id: string): Person {
  const found = data.people[id];
  if (!found) throw new OrgError("That person is no longer in the organization.");
  return found;
}

function team(data: OrgData, id: string): Team {
  const found = data.teams[id];
  if (!found) throw new OrgError("That team no longer exists.");
  return found;
}

/** True when `id` sits somewhere below `ancestorId`. Safe on data that already has a loop. */
export function isBelow(people: Record<string, Person>, id: string, ancestorId: string): boolean {
  const seen = new Set<string>();
  let current = people[id]?.managerId ?? null;
  while (current && !seen.has(current)) {
    if (current === ancestorId) return true;
    seen.add(current);
    current = people[current]?.managerId ?? null;
  }
  return false;
}

export function withDepartment(data: OrgData, name: string): OrgData {
  if (!name || name in data.departments) return data;
  if (isReservedKey(name)) throw new OrgError(`"${name}" can't be used as a department name.`);
  const color = DEPARTMENT_PALETTE[Object.keys(data.departments).length % DEPARTMENT_PALETTE.length];
  return { ...data, departments: { ...data.departments, [name]: color } };
}

function checkPerson(data: OrgData, next: Person) {
  if (!next.name.trim()) throw new OrgError("Name is required.");
  if (next.email && !isEmail(next.email)) throw new OrgError(`"${next.email}" is not a valid email address.`);
  if (next.email) {
    const clash = Object.values(data.people).find(
      (p) => p.id !== next.id && p.email.toLowerCase() === next.email.toLowerCase(),
    );
    if (clash) throw new OrgError(`${next.email} is already used by ${clash.name}.`);
  }
  if (next.managerId) checkManager(data, next.id, next.managerId);
  if (next.dottedIds.includes(next.id)) throw new OrgError("Someone can't be their own dotted-line manager.");
}

function checkManager(data: OrgData, id: string, managerId: string) {
  const manager = person(data, managerId);
  if (managerId === id) throw new OrgError("Someone can't report to themselves.");
  if (isBelow(data.people, managerId, id)) {
    throw new OrgError(
      `${manager.name} already reports up to ${data.people[id].name}, so this would create a loop. Move ${manager.name} first.`,
    );
  }
}

/** Leaves out teams and dotted-line managers that were deleted while someone had the form open. */
const known = (data: OrgData, p: Person): Person => ({
  ...p, teamIds: [...new Set(p.teamIds)].filter((t) => data.teams[t]), dottedIds: [...new Set(p.dottedIds)].filter((d) => data.people[d] || d === p.id),
});

export function addPerson(data: OrgData, input: Partial<Person>): OrgData {
  const id = input.id?.trim() || newId("E", data.people, data.last?.E);
  if (id in data.people) throw new OrgError(`Employee ID ${id} is already used by ${data.people[id].name}.`);
  if (isReservedKey(id)) throw new OrgError(`"${id}" can't be used as an employee ID.`);
  const next = known(data, blankPerson({ ...input, id, name: input.name?.trim() ?? "", email: input.email?.trim() ?? "" }));
  checkPerson(data, next);
  return withDepartment({ ...data, people: { ...data.people, [id]: next } }, next.department);
}

export function updatePerson(data: OrgData, id: string, patch: Partial<Person>): OrgData {
  const next = known(data, { ...person(data, id), ...patch, id });
  next.name = next.name.trim();
  next.email = next.email.trim();
  next.dottedIds = next.dottedIds.filter((d) => d !== next.managerId);
  checkPerson(data, next);
  const adminIds = next.status === "open" ? withoutAdmin(data, id) : data.adminIds;
  return withDepartment({ ...data, adminIds, people: { ...data.people, [id]: next } }, next.department);
}

/** One step for any number of people, so moving a whole division stays quick. */
export function setDepartment(data: OrgData, ids: string[], name: string): OrgData {
  const people = { ...data.people };
  for (const id of ids) people[id] = { ...person(data, id), department: name };
  return withDepartment({ ...data, people }, name);
}

function withoutAdmin(data: OrgData, id: string): string[] {
  if (!data.adminIds.includes(id)) return data.adminIds;
  if (data.adminIds.length === 1) throw new OrgError(`${data.people[id].name} is the only admin. Make someone else an admin first.`);
  return data.adminIds.filter((a) => a !== id);
}

/**
 * Give people a new manager. Teams run by the old manager are left behind;
 * teams run by anyone else are kept, because those memberships still make sense.
 */
export function movePeople(data: OrgData, ids: string[], managerId: string | null, teamId?: string | null): OrgData {
  if (teamId) team(data, teamId);
  const people = { ...data.people };
  let next = { ...data, people };
  for (const id of ids) {
    const current = person(next, id);
    if (managerId) checkManager(next, id, managerId);
    let teamIds = current.teamIds;
    if (current.managerId !== managerId) {
      teamIds = teamIds.filter((t) => data.teams[t]?.managerId !== current.managerId || !current.managerId);
    }
    if (teamId) teamIds = [teamId, ...teamIds.filter((t) => t !== teamId)];
    people[id] = { ...current, managerId, teamIds, dottedIds: current.dottedIds.filter((d) => d !== managerId) };
    next = { ...next, people };
  }
  return next;
}

export type RemovePlan = { mode: "open" } | { mode: "reassign"; toId: string | null };

/** Remove someone, either keeping their seat as an open position or handing everything to someone else. */
export function removePerson(data: OrgData, id: string, plan: RemovePlan): OrgData {
  const leaving = person(data, id);
  const adminIds = withoutAdmin(data, id);
  if (plan.mode === "open") {
    const seat: Person = {
      ...leaving, name: `Open: ${leaving.title || "position"}`, email: "", image: undefined, status: "open",
    };
    return { ...data, adminIds, people: { ...data.people, [id]: seat } };
  }
  const { toId } = plan;
  if (toId) person(data, toId);
  if (toId === id) throw new OrgError("Pick someone other than the person who is leaving.");

  const people: Record<string, Person> = {};
  // When the replacement sits below the person leaving, lift them into the empty place first.
  const lift = toId !== null && isBelow(data.people, toId, id);
  for (const p of Object.values(data.people)) {
    if (p.id === id) continue;
    let managerId = p.managerId;
    if (p.id === toId && lift) managerId = leaving.managerId;
    else if (p.managerId === id) managerId = toId;
    const dottedIds = p.dottedIds.includes(id) ? p.dottedIds.filter((d) => d !== id) : p.dottedIds;
    people[p.id] = managerId === p.managerId && dottedIds === p.dottedIds ? p : { ...p, managerId, dottedIds };
  }
  const teams: Record<string, Team> = {};
  for (const t of Object.values(data.teams)) teams[t.id] = t.managerId === id ? { ...t, managerId: toId } : t;
  return { ...data, people, teams, adminIds };
}

export function saveTeam(data: OrgData, input: Partial<Team> & { name: string }, memberIds?: string[]): OrgData {
  const name = input.name.trim();
  if (!name) throw new OrgError("Team name is required.");
  const id = input.id || newId("T", data.teams, data.last?.T);
  const base: Team = data.teams[id] ?? { id, name, managerId: null, department: "", description: "" };
  const next: Team = { ...base, ...input, id, name };
  if (next.managerId) person(data, next.managerId);
  const clash = Object.values(data.teams).find(
    (t) => t.id !== id && t.managerId === next.managerId && t.name.toLowerCase() === name.toLowerCase(),
  );
  if (clash) throw new OrgError(`This manager already has a team called "${clash.name}".`);

  let people = data.people;
  if (memberIds) {
    const wanted = new Set(memberIds);
    people = { ...people };
    for (const p of Object.values(data.people)) {
      const has = p.teamIds.includes(id);
      if (wanted.has(p.id) && !has) people[p.id] = { ...p, teamIds: [...p.teamIds, id] };
      if (!wanted.has(p.id) && has) people[p.id] = { ...p, teamIds: p.teamIds.filter((t) => t !== id) };
    }
  }
  return withDepartment({ ...data, people, teams: { ...data.teams, [id]: next } }, next.department);
}

/** Removing a team never removes people or changes who they report to. */
export function removeTeam(data: OrgData, id: string): OrgData {
  team(data, id);
  const teams = { ...data.teams };
  delete teams[id];
  const people = { ...data.people };
  for (const p of Object.values(data.people)) {
    if (p.teamIds.includes(id)) people[p.id] = { ...p, teamIds: p.teamIds.filter((t) => t !== id) };
  }
  return { ...data, teams, people };
}

/** Move someone between two teams of the same manager; the reporting line is untouched. */
export function switchTeam(data: OrgData, personId: string, fromId: string | null, toId: string | null): OrgData {
  const p = person(data, personId);
  if (toId) team(data, toId);
  const rest = p.teamIds.filter((t) => t !== fromId && t !== toId);
  return { ...data, people: { ...data.people, [personId]: { ...p, teamIds: toId ? [toId, ...rest] : rest } } };
}

export function setAdmins(data: OrgData, adminIds: string[]): OrgData {
  if (adminIds.length === 0) throw new OrgError("Keep at least one admin, otherwise nobody can manage the chart.");
  adminIds.forEach((id) => {
    if (person(data, id).status === "open") throw new OrgError("An open position can't be an admin.");
  });
  return { ...data, adminIds };
}

export function renameDepartment(data: OrgData, from: string, to: string, color: string): OrgData {
  const name = to.trim();
  if (!name) throw new OrgError("Department name is required.");
  if (isReservedKey(name)) throw new OrgError(`"${name}" can't be used as a department name.`);
  if (from !== name && name in data.departments) throw new OrgError(`There is already a department called "${name}".`);
  const departments: Record<string, string> = {};
  for (const [key, value] of Object.entries(data.departments)) {
    if (key === from) departments[name] = color;
    else departments[key] = value;
  }
  if (!(from in data.departments)) departments[name] = color;
  if (from === name || !from) return { ...data, departments };
  const people = { ...data.people };
  for (const p of Object.values(people)) if (p.department === from) people[p.id] = { ...p, department: name };
  const teams = { ...data.teams };
  for (const t of Object.values(teams)) if (t.department === from) teams[t.id] = { ...t, department: name };
  return { ...data, departments, people, teams };
}

export function removeDepartment(data: OrgData, name: string): OrgData {
  const used = Object.values(data.people).filter((p) => p.department === name).length;
  if (used) throw new OrgError(`${used} ${used === 1 ? "person is" : "people are"} still in ${name}. Move them first.`);
  const departments = { ...data.departments };
  delete departments[name];
  const teams = { ...data.teams };
  for (const t of Object.values(teams)) if (t.department === name) teams[t.id] = { ...t, department: "" };
  return { ...data, departments, teams };
}

function changed<T>(prev: Record<string, T>, next: Record<string, T>): Record<string, T | null> {
  const out: Record<string, T | null> = {};
  for (const id in next) if (prev[id] !== next[id]) out[id] = prev[id] ?? null;
  for (const id in prev) if (!(id in next)) out[id] = prev[id];
  return out;
}

/** What has to be put back to get from `next` to `prev`. */
export function diff(prev: OrgData, next: OrgData): Patch {
  const patch: Patch = { people: changed(prev.people, next.people), teams: changed(prev.teams, next.teams) };
  if (prev.departments !== next.departments) patch.departments = prev.departments;
  if (prev.adminIds !== next.adminIds) patch.adminIds = prev.adminIds;
  if (prev.company !== next.company) patch.company = prev.company;
  if (prev.last !== next.last) patch.last = prev.last;
  return patch;
}

function restore<T>(current: Record<string, T>, before: Record<string, T | null>): Record<string, T> {
  const out = { ...current };
  for (const [id, value] of Object.entries(before)) {
    if (value === null) delete out[id];
    else out[id] = value;
  }
  return out;
}

export function applyPatch(data: OrgData, patch: Patch): OrgData {
  // Going back in time doesn't free the numbers used since.
  const last = data.last && patch.last ? { E: Math.max(data.last.E, patch.last.E), T: Math.max(data.last.T, patch.last.T) } : (data.last ?? patch.last);
  return {
    ...(last && { last }),
    company: patch.company ?? data.company,
    departments: patch.departments ?? data.departments,
    adminIds: patch.adminIds ?? data.adminIds,
    people: restore(data.people, patch.people),
    teams: restore(data.teams, patch.teams),
  };
}

/** Checks a whole organization at once, for changes that arrive in bulk (imports, plans, restores). */
export function validateOrg(data: OrgData) {
  const people = Object.values(data.people);
  if (!people.length) throw new OrgError("The chart needs at least one person.");
  const emails = new Map<string, Person>();
  for (const p of people) {
    if (!p.name.trim()) throw new OrgError(`The person with ID ${p.id} has no name.`);
    if (data.people[p.id] !== p) throw new OrgError(`Employee ID ${p.id} is used twice.`);
    if (p.email) {
      if (!isEmail(p.email)) throw new OrgError(`"${p.email}" is not a valid email address.`);
      const clash = emails.get(p.email.toLowerCase());
      if (clash) throw new OrgError(`${p.email} is used by both ${clash.name} and ${p.name}.`);
      emails.set(p.email.toLowerCase(), p);
    }
    if (p.managerId && !data.people[p.managerId]) throw new OrgError(`${p.name}'s manager isn't in the chart.`);
    if (p.dottedIds.some((id) => id === p.id || !data.people[id])) throw new OrgError(`${p.name} has a dotted-line manager who isn't in the chart.`);
    if (p.teamIds.some((id) => !data.teams[id])) throw new OrgError(`${p.name} is in a team that doesn't exist.`);
  }
  const fine = new Set<string>();
  for (const p of people) {
    const path = new Set<string>();
    let at: string | null = p.id;
    while (at && !fine.has(at)) {
      if (path.has(at)) {
        throw new OrgError(`This would create a reporting loop: ${[...path].slice([...path].indexOf(at), 6).map((id) => data.people[id].name).join(" → ")} → ${data.people[at].name}.`);
      }
      path.add(at);
      at = data.people[at].managerId;
    }
    path.forEach((id) => fine.add(id));
  }
  for (const t of Object.values(data.teams)) {
    if (!t.name.trim()) throw new OrgError("Every team needs a name.");
    if (data.teams[t.id] !== t) throw new OrgError(`Team ID ${t.id} is used twice.`);
    if (t.managerId && !data.people[t.managerId]) throw new OrgError(`The manager of ${t.name} isn't in the chart.`);
  }
  setAdmins(data, data.adminIds);
}
