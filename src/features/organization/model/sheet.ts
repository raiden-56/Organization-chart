import type { OrgData, Person, PersonStatus, Team } from "../types/org";
import { blankPerson, isEmail, isReservedKey, newId, withDepartment } from "./ops";

export type Grid = string[][];
export interface SheetTab {
  name: string;
  rows: Grid;
}

export type Field =
  | "id" | "name" | "lastName" | "email" | "title" | "department"
  | "location" | "manager" | "dotted" | "teams" | "status" | "phone" | "startDate";

/** Which column (by position) fills each field. A missing field is left alone. */
export type Mapping = Partial<Record<Field, number>>;

export const FIELDS: { key: Field; label: string; hint: string; match: string[] }[] = [
  { key: "id", label: "Employee ID", hint: "Matches rows to people already in the chart", match: ["employeeid", "empid", "id", "employeenumber", "employeeno", "empno", "empnumber", "staffno", "staffnumber", "personnelno", "personnelnumber", "staffid", "workerid", "userid", "employeecode", "empcode"] },
  { key: "name", label: "Full name", hint: "Or first name, if last name is separate", match: ["fullname", "name", "employeename", "displayname", "employee", "firstname", "givenname", "preferredname", "worker"] },
  { key: "lastName", label: "Last name", hint: "Only if it has its own column", match: ["lastname", "surname", "familyname"] },
  { key: "email", label: "Email", hint: "Used to match people when there is no ID", match: ["email", "emailaddress", "workemail", "mail", "businessemail", "userprincipalname", "upn"] },
  { key: "title", label: "Job title", hint: "", match: ["jobtitle", "title", "designation", "position", "role", "jobrole", "businesstitle"] },
  { key: "department", label: "Department", hint: "New departments are created for you", match: ["department", "dept", "division", "businessunit", "function", "orgunit", "costcenter"] },
  { key: "location", label: "Location", hint: "", match: ["location", "office", "site", "city", "worklocation", "country"] },
  { key: "manager", label: "Reports to", hint: "Manager's ID, email or full name", match: ["managerid", "reportsto", "manageremail", "manager", "supervisor", "supervisorid", "linemanager", "managername", "reportsinto", "reportingmanager", "boss", "managersemail", "reportingto", "supervisorname"] },
  { key: "dotted", label: "Dotted-line managers", hint: "Separate several with ;", match: ["dottedlinemanagerids", "dottedline", "dottedlinemanager", "dottedlinemanagers", "matrixmanager", "secondarymanager", "functionalmanager"] },
  { key: "teams", label: "Teams", hint: "Separate several with ;", match: ["teams", "team", "teamname", "squad", "squads", "teamnames", "teamids", "group"] },
  { key: "phone", label: "Phone", hint: "", match: ["phone", "phonenumber", "workphone", "mobile", "mobilephone", "telephone", "businessphone"] },
  { key: "startDate", label: "Start date", hint: "Such as 2024-03-01", match: ["startdate", "hiredate", "joiningdate", "dateofjoining", "joindate", "originalhiredate", "doj"] },
  { key: "status", label: "Status", hint: "Active, On leave, Open position or Left", match: ["status", "employmentstatus", "employeestatus", "workerstatus"] },
];

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export function cellText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).replace(/[\u00a0\u200b\ufeff]/g, " ").trim();
}

/** Comma, semicolon or tab separated text, including cells pasted from Excel or Google Sheets. */
export function parseText(input: string): Grid {
  const text = input.replace(/^\ufeff/, "");
  const head = text.slice(0, text.search(/\r|\n/) < 0 ? undefined : text.search(/\r|\n/)).replace(/"[^"]*"/g, "");
  const count = (c: string) => head.split(c).length;
  const separator = count("\t") > 1 ? "\t" : count(";") > count(",") ? ";" : ",";
  const rows: Grid = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endCell = () => {
    const t = cellText(cell);
    // Our own CSV export guards formulas with a leading apostrophe.
    row.push(t.replace(GUARDED, "$1"));
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell.trim() === "") { cell = ""; quoted = true; }
    else if (c === separator) endCell();
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      endCell();
      rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell || row.length) { endCell(); rows.push(row); }
  return rows;
}

/** Excel saves CSV as UTF-8, UTF-16 or the old Windows encoding depending on the menu item used. */
export function decodeBytes(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export function guessMapping(header: string[]): Mapping {
  const names = header.map(norm);
  const mapping: Mapping = {};
  const used = new Set<number>();
  for (const field of FIELDS) {
    for (const candidate of field.match) {
      const at = names.findIndex((n, i) => n === candidate && !used.has(i));
      if (at < 0) continue;
      mapping[field.key] = at;
      used.add(at);
      break;
    }
  }
  return mapping;
}

/** Company exports often have a title or blank lines above the real header. */
export function findHeader(rows: Grid): number {
  let best = 0;
  let score = 1;
  rows.slice(0, 15).forEach((row, i) => {
    const hits = Object.keys(guessMapping(row)).length;
    if (hits > score) { best = i; score = hits; }
  });
  if (score > 1) return best;
  return Math.max(0, rows.findIndex((r) => r.some(Boolean)));
}

export type ImportMode = "update" | "replace";

export interface Issue {
  level: "error" | "warning";
  /** Row number as shown in Excel, or null when it concerns the whole file. */
  row: number | null;
  message: string;
}

export interface PersonChange {
  person: Person;
  fields: { label: string; from: string; to: string }[];
}

export interface ImportPlan {
  next: OrgData;
  issues: Issue[];
  rows: number;
  added: Person[];
  changed: PersonChange[];
  removed: Person[];
  unchanged: number;
  newTeams: Team[];
  removedTeams: Team[];
  newDepartments: string[];
  /** Nobody who is an admin today would be left. */
  needsAdmin: boolean;
}

export const MAX_ROWS = 50_000;
const LEFT = new Set(["left", "terminated", "inactive", "resigned", "exited", "former", "deactivated"]);

function parseStatus(value: string): PersonStatus | "left" | null {
  const s = norm(value);
  if (!s || s === "active" || s === "employed" || s === "current") return "active";
  if (s.includes("leave")) return "leave";
  if (["open", "openposition", "vacant", "vacancy", "tbh", "tbd", "openrole"].includes(s)) return "open";
  return LEFT.has(s) ? "left" : null;
}

/** Only dates that can be read one way. 03/04/2024 means different days in different countries. */
export function parseDate(value: string): string | null {
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(value);
  const dayFirst = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})$/.exec(value);
  const named = /^(?:(\d{1,2})[- ]([a-z]{3})[a-z]*|([a-z]{3})[a-z]* (\d{1,2})),?[- ](\d{4})$/i.exec(value);
  let y = 0, m = 0, d = 0;
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (named) {
    [y, d] = [Number(named[5]), Number(named[1] ?? named[4])];
    m = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf((named[2] ?? named[3]).toLowerCase()) + 1;
  } else if (dayFirst) {
    const [a, b] = [Number(dayFirst[1]), Number(dayFirst[2])];
    y = Number(dayFirst[3]);
    if (a > 12) [d, m] = [a, b];
    else if (b > 12 || a === b) [m, d] = [a, b];
    else return null;
  } else return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (y < 1900 || y > 2200 || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

const list = (value: string) => value.split(/[;|\n]/).map((s) => s.trim()).filter(Boolean);

/** Finds people by ID, then email, then full name if only one person has it. */
class Directory {
  private byId = new Map<string, string>();
  private byEmail = new Map<string, string>();
  private byName = new Map<string, Set<string>>();

  add(id: string, email: string, name: string) {
    this.byId.set(id.toLowerCase(), id);
    if (email) this.byEmail.set(email.toLowerCase(), id);
    const key = norm(name);
    if (!key) return;
    if (!this.byName.has(key)) this.byName.set(key, new Set());
    this.byName.get(key)!.add(id);
  }

  find(ref: string): string | "ambiguous" | null {
    const key = ref.toLowerCase();
    const direct = this.byId.get(key) ?? this.byEmail.get(key);
    if (direct) return direct;
    const named = this.byName.get(norm(ref)) ?? this.byName.get(norm(ref.split(",").reverse().join(" ")));
    if (!named) return null;
    return named.size === 1 ? [...named][0] : "ambiguous";
  }
}

interface Options {
  mode: ImportMode;
}

/**
 * Works out exactly what an import would do, without doing it.
 * Rows with errors are left out of `next`; the caller decides whether that is acceptable.
 * Update mode: blank cells keep the current value and "-" clears it.
 * Replace mode: the file is the whole organization.
 */
export function planImport(
  data: OrgData, rows: Grid, headerRow: number, map: Mapping, teamRows: Grid | null, { mode }: Options,
): ImportPlan {
  const issues: Issue[] = [];
  const say = (level: Issue["level"], row: number | null, message: string) => issues.push({ level, row, message });
  const cell = (row: string[], field: Field) => (map[field] === undefined ? undefined : (row[map[field]] ?? ""));
  const replace = mode === "replace";

  if (map.name === undefined) say("error", null, "Choose the column that has people's names.");
  const body = rows.slice(headerRow + 1).slice(0, MAX_ROWS);
  if (rows.length - headerRow - 1 > MAX_ROWS) say("error", null, `Only ${MAX_ROWS.toLocaleString()} rows can be imported at once.`);

  // 1. Decide who each row is.
  const current = new Directory();
  Object.values(data.people).forEach((p) => current.add(p.id, p.email, p.name));
  const everyone = new Directory();
  if (!replace) Object.values(data.people).forEach((p) => everyone.add(p.id, p.email, p.name));

  const taken: Record<string, unknown> = { ...data.people };
  const wantedIds = new Set(map.id === undefined ? [] : body.map((r) => r[map.id!] ?? ""));
  const seenIds = new Map<string, number>();
  const seenEmails = new Map<string, number>();
  const leavers = new Set<string>();
  const drafts: { row: number; cells: string[]; id: string; person: Person }[] = [];
  let total = 0;
  let nextNumber = (data.last?.E ?? 0) + 1;

  const startDate = (cells: string[], row: number, was?: string) => {
    const v = cell(cells, "startDate");
    if (v === undefined || (v === "" && !replace)) return was;
    if (v === "-" || v === "") return undefined;
    const date = parseDate(v);
    if (!date) say("warning", row, `Start date "${v}" isn't clear, so it was left out. Write it as 2024-03-01.`);
    return date ?? was;
  };

  body.forEach((cells, i) => {
    if (!cells.some(Boolean) || map.name === undefined) return;
    total++;
    const row = headerRow + i + 2;
    const name = [cell(cells, "name"), cell(cells, "lastName")].filter(Boolean).join(" ");
    const statusText = cell(cells, "status") ?? "";
    const status = parseStatus(statusText);
    let email = cell(cells, "email") ?? "";
    let id = cell(cells, "id") ?? "";

    if (email && email !== "-" && !isEmail(email)) {
      say("warning", row, `"${email}" is not a valid email, so it was left out.`);
      email = "";
    }
    const hasEmail = Boolean(email) && email !== "-";
    const namesake = name ? current.find(name) : null;
    const found = id
      ? (Object.hasOwn(data.people, id) ? id : current.find(id))
      : hasEmail ? current.find(email) : namesake;
    // An ID only ever matches an ID, never somebody's name or email.
    const match = found === "ambiguous" || (id && found?.toLowerCase() !== id.toLowerCase()) ? null : found;
    if (match) id = match;
    else if (namesake && status !== "open") {
      const known = namesake === "ambiguous" ? "" : ` (ID ${namesake})`;
      say("warning", row, `There is already a ${name} in the chart${known}. This row adds another person with the same name.`);
    }
    if (!id && map.id !== undefined) say("warning", row, `${name || "This row"} has no employee ID, so one was created.`);
    if (!id) {
      while (`E${nextNumber}` in taken || wantedIds.has(`E${nextNumber}`)) nextNumber++;
      id = `E${nextNumber++}`;
    }
    if (isReservedKey(id)) return say("error", row, `"${id}" can't be used as an employee ID.`);
    const before = data.people[id];
    if (!name && !before && status !== "open") return say("error", row, "The name is missing.");
    if (seenIds.has(id)) {
      return say("error", row, map.id === undefined
        ? `${name} is already listed on row ${seenIds.get(id)}.`
        : `Employee ID ${id} is already used on row ${seenIds.get(id)}.`);
    }
    seenIds.set(id, row);
    taken[id] = true;
    if (email && email !== "-") {
      const key = email.toLowerCase();
      const other = everyone.find(email);
      if (seenEmails.has(key)) {
        say("error", row, `${email} is already used on row ${seenEmails.get(key)}.`);
        return;
      }
      if (other && other !== id && other !== "ambiguous" && data.people[other]?.email.toLowerCase() === key && !wantedIds.has(other)) {
        say("error", row, `${email} already belongs to ${data.people[other].name} (ID ${other}).`);
        return;
      }
      seenEmails.set(key, row);
    }
    if (statusText && status === null) say("warning", row, `Status "${statusText}" isn't recognised, so it was treated as Active.`);
    if (status === "left") {
      leavers.add(id);
      if (!before) return;
    }

    const base = before ?? blankPerson({ id });
    const text = (field: Field, was: string) => {
      const v = field === "email" ? (map.email === undefined ? undefined : email) : cell(cells, field);
      if (v === undefined || (v === "" && !replace)) return was;
      return v === "-" ? "" : v;
    };
    const title = text("title", base.title);
    const next: Person = {
      ...base,
      name: name || base.name || `Open: ${title || "position"}`,
      email: text("email", base.email),
      title,
      department: text("department", base.department),
      location: text("location", base.location),
      phone: text("phone", base.phone ?? "") || undefined,
      startDate: startDate(cells, row, base.startDate),
      status: map.status === undefined || (!statusText && !replace) ? base.status : status === "left" ? base.status : (status ?? "active"),
    };
    drafts.push({ row, cells, id, person: next });
    everyone.add(id, next.email, next.name);
  });

  if (total === 0) say("error", null, "There are no people below the header row.");

  // 2. Departments: reuse the existing spelling whatever the capitalisation.
  let next: OrgData = { ...data };
  const deptNames = new Map(Object.keys(data.departments).map((d) => [d.toLowerCase(), d]));
  const newDepartments: string[] = [];
  const department = (name: string, row: number) => {
    if (!name) return "";
    const known = deptNames.get(name.toLowerCase());
    if (known) return known;
    if (isReservedKey(name)) {
      say("warning", row, `"${name}" can't be used as a department name, so it was left out.`);
      return "";
    }
    deptNames.set(name.toLowerCase(), name);
    newDepartments.push(name);
    next = withDepartment(next, name);
    return name;
  };

  // 3. Everyone who will exist, before reporting lines.
  const people: Record<string, Person> = replace ? {} : { ...data.people };
  for (const d of drafts) {
    d.person.department = department(d.person.department, d.row);
    people[d.id] = d.person;
  }

  // 4. Reporting lines.
  const lookup = (ref: string, row: number, what: string, level: Issue["level"]): string | null => {
    const found = everyone.find(ref);
    if (found === "ambiguous") {
      say(level, row, `More than one person is called "${ref}". Use an ID or email for the ${what}.`);
      return null;
    }
    if (!found || !people[found]) {
      say(level, row, `${what[0].toUpperCase()}${what.slice(1)} "${ref}" isn't in the file${replace ? "" : " or the chart"}.`);
      return null;
    }
    return found;
  };
  const rowOf = new Map(drafts.map((d) => [d.id, d.row]));
  for (const d of drafts) {
    const p = d.person;
    const ref = cell(d.cells, "manager");
    if (ref === "-" || (ref === "" && replace)) p.managerId = null;
    else if (ref) {
      const found = lookup(ref, d.row, "manager", "error");
      if (found === p.id) say("error", d.row, `${p.name} is listed as their own manager.`);
      if (found && found !== p.id) p.managerId = found;
      else if (replace || !data.people[p.id]) p.managerId = null;
    }
    if (p.managerId && !people[p.managerId]) p.managerId = null;
    const dotted = cell(d.cells, "dotted");
    if (dotted === "-" || (dotted === "" && replace)) p.dottedIds = [];
    else if (dotted) {
      p.dottedIds = [...new Set(list(dotted).map((r) => lookup(r, d.row, "dotted-line manager", "warning")))]
        .filter((x): x is string => x !== null && x !== p.id && x !== p.managerId);
    }
    p.dottedIds = p.dottedIds.filter((x) => people[x] && x !== p.managerId);
  }

  // 5. Loops. Each person is walked once: 1 = on the current path, 2 = known to be fine.
  const mark = new Map<string, 1 | 2>();
  for (const start of Object.keys(people)) {
    const path: string[] = [];
    let at: string | null = start;
    while (at && !mark.has(at)) {
      mark.set(at, 1);
      path.push(at);
      at = people[at].managerId;
    }
    if (at && mark.get(at) === 1) {
      const loop = path.slice(path.indexOf(at));
      const names = loop.slice(0, 4).map((x) => people[x].name).join(" → ");
      say("error", rowOf.get(loop.find((x) => rowOf.has(x)) ?? "") ?? null,
        `Reporting loop: ${names}${loop.length > 4 ? " → …" : ""} → ${people[at].name}.`);
      people[at] = { ...people[at], managerId: null };
    }
    path.forEach((x) => mark.set(x, 2));
  }

  // 6. People marked as left: whoever reported to them moves up to the next manager still here.
  const stillHere = (id: string | null): string | null => {
    let at = id;
    while (at && leavers.has(at)) at = people[at]?.managerId ?? null;
    return at;
  };
  if (leavers.size) {
    for (const p of Object.values(people)) {
      if (p.managerId && leavers.has(p.managerId)) people[p.id] = { ...p, managerId: stillHere(p.managerId) };
    }
  }

  // 7. Teams.
  const teams: Record<string, Team> = {};
  const teamRowsUsed = teamRows ? readTeams(teamRows) : null;
  if (!(replace && teamRowsUsed)) Object.assign(teams, data.teams);
  const newTeams: Team[] = [];
  for (const t of teamRowsUsed ?? []) {
    const existing = Object.values(teams).find((x) => (t.id ? x.id === t.id : x.name.toLowerCase() === t.name.toLowerCase()))
      ?? (t.id ? data.teams[t.id] : undefined);
    if (t.id && isReservedKey(t.id)) { say("error", t.row, `Teams sheet: "${t.id}" can't be used as a team ID.`); continue; }
    if (!t.name && !existing) { say("error", t.row, "Teams sheet: the team name is missing."); continue; }
    const id = existing?.id ?? (t.id || newId("T", { ...data.teams, ...teams }, data.last?.T));
    let managerId = replace ? null : (existing?.managerId ?? null);
    if (t.manager === "-") managerId = null;
    else if (t.manager) {
      const found = everyone.find(t.manager);
      if (found && found !== "ambiguous" && people[found]) managerId = found;
      else say("error", t.row, `Teams sheet: manager "${t.manager}" of ${t.name} ${found === "ambiguous" ? "matches several people. Use an ID" : "can't be found"}.`);
    }
    const team: Team = {
      id, managerId, name: t.name || existing!.name,
      department: t.department ? department(t.department, t.row) : (existing?.department ?? ""),
      description: t.description || (existing?.description ?? ""),
    };
    teams[id] = team;
    if (!data.teams[id]) newTeams.push(team);
  }

  const byTeamName = new Map<string, Team[]>();
  Object.values(teams).forEach((t) => {
    const key = t.name.toLowerCase();
    byTeamName.set(key, [...(byTeamName.get(key) ?? []), t]);
  });
  const invented = new Map<string, { team: Team; votes: Map<string, number> }>();
  for (const d of drafts) {
    const value = cell(d.cells, "teams");
    const p = people[d.id];
    if (value === "-" || (value === "" && replace)) p.teamIds = [];
    else if (value) {
      const ids: string[] = [];
      for (const ref of list(value)) {
        const key = ref.toLowerCase();
        const named = byTeamName.get(key) ?? [];
        const hit = (isReservedKey(ref) ? undefined : teams[ref]) ?? named.find((t) => t.managerId === p.managerId) ?? named[0];
        if (hit && !invented.has(key) && !teams[ref] && named.length > 1 && hit.managerId !== p.managerId) {
          say("warning", d.row, `Several teams are called "${ref}". Used the one run by ${people[hit.managerId ?? ""]?.name ?? "nobody"}.`);
        }
        let team = hit;
        if (!team) {
          team = { id: newId("T", { ...data.teams, ...teams }, data.last?.T), name: ref, managerId: null, department: p.department, description: "" };
          teams[team.id] = team;
          byTeamName.set(key, [team]);
          invented.set(key, { team, votes: new Map() });
          newTeams.push(team);
        }
        const boss = invented.get(key);
        if (boss && p.managerId) boss.votes.set(p.managerId, (boss.votes.get(p.managerId) ?? 0) + 1);
        if (!ids.includes(team.id)) ids.push(team.id);
      }
      p.teamIds = ids;
    } else {
      // Same rule as moving someone by hand: the old manager's teams are left behind.
      const old = data.people[p.id]?.managerId;
      if (old && old !== p.managerId) p.teamIds = p.teamIds.filter((t) => teams[t]?.managerId !== old);
    }
  }
  for (const { team, votes } of invented.values()) {
    team.managerId = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    say("warning", null, `New team "${team.name}" was given ${team.managerId ? `${people[team.managerId].name} as manager, because most of its members report to them` : "no manager"}.`);
  }
  for (const t of Object.values(teams)) {
    const boss = stillHere(t.managerId);
    const managerId = boss && people[boss] ? boss : null;
    if (managerId !== t.managerId) {
      if (!managerId) say("warning", null, `Team "${t.name}" is left without a manager.`);
      teams[t.id] = { ...t, managerId };
    }
  }
  for (const id of leavers) delete people[id];
  for (const p of Object.values(people)) {
    const teamIds = p.teamIds.filter((t) => teams[t]);
    const dottedIds = p.dottedIds.filter((x) => people[x]);
    if (teamIds.length !== p.teamIds.length || dottedIds.length !== p.dottedIds.length) people[p.id] = { ...p, teamIds, dottedIds };
  }

  // 8. Compare.
  const adminIds = data.adminIds.filter((id) => people[id]);
  next = { ...next, people, teams, adminIds };
  const added: Person[] = [];
  const changed: PersonChange[] = [];
  let unchanged = 0;
  for (const p of Object.values(people)) {
    const before = data.people[p.id];
    if (!before) { added.push(p); continue; }
    const fields = before === p ? [] : describeChange(data, next, before, p);
    if (fields.length) changed.push({ person: p, fields });
    else { unchanged++; people[p.id] = before; }
  }
  return {
    next, issues, rows: total, added, changed, unchanged, newTeams, newDepartments,
    removed: Object.values(data.people).filter((p) => !people[p.id]),
    removedTeams: Object.values(data.teams).filter((t) => !teams[t.id]),
    needsAdmin: adminIds.length === 0,
  };
}

const STATUS_LABEL: Record<PersonStatus, string> = { active: "Active", leave: "On leave", open: "Open position" };
export const statusLabel = (s: PersonStatus) => STATUS_LABEL[s];

export function describeChange(before: OrgData, after: OrgData, a: Person, b: Person) {
  const who = (d: OrgData, id: string | null) => (id ? (d.people[id]?.name ?? id) : "Nobody");
  const teams = (d: OrgData, ids: string[]) => ids.map((t) => d.teams[t]?.name ?? t).join(", ") || "None";
  const same = (x: string[], y: string[]) => x.length === y.length && x.every((v, i) => v === y[i]);
  const out: PersonChange["fields"] = [];
  const text: [string, keyof Person][] = [["Name", "name"], ["Email", "email"], ["Job title", "title"], ["Department", "department"], ["Location", "location"], ["Phone", "phone"], ["Start date", "startDate"], ["About", "about"]];
  for (const [label, key] of text) if ((a[key] ?? "") !== (b[key] ?? "")) out.push({ label, from: String(a[key] ?? "") || "Blank", to: String(b[key] ?? "") || "Blank" });
  if (a.managerId !== b.managerId) out.push({ label: "Reports to", from: who(before, a.managerId), to: who(after, b.managerId) });
  if (a.status !== b.status) out.push({ label: "Status", from: statusLabel(a.status), to: statusLabel(b.status) });
  if (!same(a.teamIds, b.teamIds)) out.push({ label: "Teams", from: teams(before, a.teamIds), to: teams(after, b.teamIds) });
  if (!same(a.dottedIds, b.dottedIds)) {
    out.push({ label: "Dotted line", from: a.dottedIds.map((i) => who(before, i)).join(", ") || "None", to: b.dottedIds.map((i) => who(after, i)).join(", ") || "None" });
  }
  return out;
}

const TEAM_COLUMNS = {
  id: ["teamid", "id"], name: ["teamname", "team", "name"],
  manager: ["managerid", "teammanagerid", "manageremail", "manager", "teammanager", "lead", "teamlead", "managername"],
  department: ["department", "dept"], description: ["description", "notes", "purpose"],
};

function readTeams(rows: Grid) {
  const headerRow = rows.findIndex((r) => r.some((c) => TEAM_COLUMNS.name.includes(norm(c))));
  if (headerRow < 0) return null;
  const names = rows[headerRow].map(norm);
  const at = Object.fromEntries(Object.entries(TEAM_COLUMNS).map(([k, options]) =>
    [k, options.map((o) => names.indexOf(o)).find((i) => i >= 0) ?? -1])) as Record<keyof typeof TEAM_COLUMNS, number>;
  return rows.slice(headerRow + 1).flatMap((r, i) => {
    if (!r.some(Boolean)) return [];
    const get = (k: keyof typeof TEAM_COLUMNS) => (at[k] < 0 ? "" : (r[at[k]] ?? ""));
    return [{ row: headerRow + i + 2, id: get("id"), name: get("name"), manager: get("manager"), department: get("department"), description: get("description") }];
  });
}

export const isTeamsTab = (tab: SheetTab) => norm(tab.name) === "teams";

export const PEOPLE_HEADER = ["Employee ID", "Full name", "Email", "Job title", "Department", "Location", "Manager ID", "Manager name", "Dotted-line manager IDs", "Teams", "Status", "Phone", "Start date"];
export const TEAMS_HEADER = ["Team ID", "Team name", "Manager ID", "Manager name", "Department", "Description", "Members"];

/** Managers come before their reports, so the file reads top-down. */
export function toRows(data: OrgData): { people: Grid; teams: Grid } {
  const nameCount = new Map<string, number>();
  const teams = Object.values(data.teams);
  teams.forEach((t) => nameCount.set(t.name.toLowerCase(), (nameCount.get(t.name.toLowerCase()) ?? 0) + 1));
  // A name that is shared or contains the separator wouldn't survive being read back in.
  const label = (t: Team) => (nameCount.get(t.name.toLowerCase())! > 1 || /[;|\n]/.test(t.name) ? t.id : t.name);
  const kids = new Map<string, Person[]>();
  const top: Person[] = [];
  for (const p of Object.values(data.people)) {
    if (p.managerId && data.people[p.managerId]) kids.set(p.managerId, [...(kids.get(p.managerId) ?? []), p]);
    else top.push(p);
  }
  const ordered = new Set<Person>();
  const stack = [...top].reverse();
  while (stack.length) {
    const p = stack.pop()!;
    ordered.add(p);
    stack.push(...[...(kids.get(p.id) ?? [])].reverse());
  }
  Object.values(data.people).forEach((p) => ordered.add(p));
  const size = new Map<string, number>();
  ordered.forEach((p) => p.teamIds.forEach((t) => size.set(t, (size.get(t) ?? 0) + 1)));
  const boss = (id: string | null) => (id ? (data.people[id]?.name ?? "") : "");
  return {
    people: [...ordered].map((p) => [
      p.id, p.name, p.email, p.title, p.department, p.location, p.managerId ?? "", boss(p.managerId),
      p.dottedIds.join("; "), p.teamIds.flatMap((t) => (data.teams[t] ? [label(data.teams[t])] : [])).join("; "), statusLabel(p.status),
      p.phone ?? "", p.startDate ?? "",
    ]),
    teams: teams.map((t) => [t.id, t.name, t.managerId ?? "", boss(t.managerId), t.department, t.description, String(size.get(t.id) ?? 0)]),
  };
}

const FORMULA = /((?:^|[;\r\n\t]) *)(?=[=+\-@\t\r])/g;
const GUARDED = /((?:^|[;\r\n\t]) *)'(?=[=+\-@\t\r])/g;

export function toCsv(header: string[], rows: Grid): string {
  const cell = (v: string) => {
    // Stops a cell such as =HYPERLINK(...) from running when the file is opened in Excel. Where Excel separates by
    // semicolon it also starts a new cell after one, even inside quotes.
    const safe = v.replace(FORMULA, "$1'");
    return /[",;\r\n\t]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return `\ufeff${[header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;
}
