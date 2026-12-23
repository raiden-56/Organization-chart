import { describe, expect, it } from "vitest";
import { addPerson, applyPatch, diff, movePeople, removePerson, removeTeam, saveTeam, setAdmins, switchTeam, updatePerson } from "./ops";
import { blankOrg, largeOrg, sampleOrg } from "./seed";
import { chainTo, checkHealth, closestPeople, groupReports, indexOrg, roleOf, searchPeople } from "./view";
import { countLevels, expandTo, layoutOrg, openLevels, teamKey, toSvg } from "./layout";
import { cellText, decodeBytes, findHeader, guessMapping, parseText, PEOPLE_HEADER, planImport, TEAMS_HEADER, toCsv, toRows } from "./sheet";
import type { Grid, ImportMode } from "./sheet";
import type { OrgData } from "../types/org";

const org = sampleOrg();
const plan = (data: OrgData, rows: Grid, mode: ImportMode = "update", teams: Grid | null = null) => {
  const h = findHeader(rows);
  return planImport(data, rows, h, guessMapping(rows[h]), teams, { mode });
};
const errors = (p: ReturnType<typeof plan>) => p.issues.filter((i) => i.level === "error").map((i) => i.message);

describe("managers with several teams", () => {
  it("splits reports by team, once each", () => {
    const { groups, rest } = groupReports(org, "12");
    expect(groups.map((g) => [g.team.name, g.direct.map((p) => p.name)])).toEqual([
      ["Payments", ["James Wilson"]], ["Platform Services", ["Lisa Chang"]],
    ]);
    expect(groups[0].others.map((p) => p.name)).toEqual(["Olivia Santos", "Ethan Brown"]);
    expect(rest).toEqual([]);
  });

  it("draws every person exactly once, with or without team cards", () => {
    for (const byTeam of [true, false]) {
      const nodes = layoutOrg(org, { expanded: expandTo(org, null, 99), byTeam });
      const people = nodes.filter((n) => n.person).map((n) => n.id);
      expect(new Set(people).size).toBe(people.length);
      expect(people.length).toBe(111);
      expect(nodes.some((n) => n.id === teamKey("T1"))).toBe(byTeam);
      expect(nodes.some((n) => n.id === teamKey("T8"))).toBe(false); // one-team managers get no extra level
    }
  });

  it("knows how many levels are open, wholly or in part", () => {
    const total = countLevels(org, null);
    const open = (expanded: Record<string, true>) => openLevels(layoutOrg(org, { expanded, byTeam: true }));
    for (let n = 1; n <= total; n++) expect(open(expandTo(org, null, n - 1))).toEqual({ full: n, deepest: n });
    // Only one branch opened further, down to the people in Priya's teams.
    expect(open({ ...expandTo(org, null, 1), 2: true, 5: true, 12: true, [teamKey("T1")]: true })).toEqual({ full: 2, deepest: 5 });
    expect(countLevels(org, "12")).toBeLessThan(total);
  });

  it("never overlaps cards", () => {
    const nodes = layoutOrg(org, { expanded: expandTo(org, null, 99), byTeam: true });
    for (const a of nodes) for (const b of nodes) {
      if (a === b) continue;
      expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
    }
  });

  it("leaves the old manager's teams when moving, keeps the others", () => {
    const next = movePeople(org, ["24"], "11", "T3"); // Lisa: Platform (Priya) + Incident (Marcus)
    expect(next.people["24"]).toMatchObject({ managerId: "11", teamIds: ["T3", "T6"] });
  });

  it("switches between two teams of one manager without changing the reporting line", () => {
    const next = switchTeam(org, "24", "T2", "T1");
    expect(next.people["24"]).toMatchObject({ managerId: "12", teamIds: ["T1", "T6"] });
  });
});

describe("editing rules", () => {
  it("blocks loops and self-management", () => {
    expect(() => movePeople(org, ["2"], "40")).toThrow(/loop/);
    expect(() => movePeople(org, ["2"], "2")).toThrow(/themselves/);
    expect(() => updatePerson(org, "5", { managerId: "11" })).toThrow(/loop/);
  });
  it("blocks duplicate emails, bad emails and reserved IDs", () => {
    expect(() => addPerson(org, { name: "A", email: "PRIYA.PATEL@example.com" })).toThrow(/already used by Priya Patel/);
    expect(() => addPerson(org, { name: "A", email: "nope" })).toThrow(/not a valid/);
    expect(() => addPerson(org, { name: "A", id: "__proto__" })).toThrow();
    expect(() => addPerson(org, { name: " " })).toThrow(/required/);
  });
  it("hands reports and teams to a replacement", () => {
    const next = removePerson(org, "12", { mode: "reassign", toId: "11" });
    expect(next.people["12"]).toBeUndefined();
    expect(next.people["23"].managerId).toBe("11");
    expect(next.teams.T1.managerId).toBe("11");
  });
  it("lifts a replacement who sat below the person leaving", () => {
    const next = removePerson(org, "12", { mode: "reassign", toId: "42" }); // Olivia, two levels down
    expect(next.people["42"].managerId).toBe("5");
    expect(next.people["23"].managerId).toBe("42");
    expect(indexOrg(next).unreachable).toEqual([]);
  });
  it("can remove the person at the top", () => {
    expect(indexOrg(removePerson(org, "1", { mode: "reassign", toId: null })).roots).toHaveLength(5);
    expect(indexOrg(removePerson(org, "1", { mode: "reassign", toId: "2" })).roots.map((r) => r.id)).toEqual(["2"]);
  });
  it("keeps the seat as an open position", () => {
    const next = removePerson(org, "12", { mode: "open" });
    expect(next.people["12"]).toMatchObject({ status: "open", name: "Open: Backend Lead", email: "" });
    expect(next.people["23"].managerId).toBe("12");
  });
  it("never leaves the organization without an admin", () => {
    expect(() => removePerson(org, "4", { mode: "open" })).toThrow(/only admin/);
    expect(() => setAdmins(org, [])).toThrow(/at least one/);
  });
  it("undoes any edit exactly", () => {
    for (const next of [removePerson(org, "12", { mode: "reassign", toId: "11" }), removeTeam(org, "T1"),
      addPerson(org, { name: "Z", department: "Brand new" }), saveTeam(org, { name: "New", managerId: "12" }, ["23"])]) {
      expect(applyPatch(next, diff(org, next))).toEqual(org);
    }
  });
  it("works out roles", () => {
    expect([roleOf(org, "4"), roleOf(org, "12"), roleOf(org, "24"), roleOf(org, "gone")]).toEqual(["admin", "manager", "employee", "employee"]);
  });
});

describe("damaged data", () => {
  const looped: OrgData = { ...org, people: { ...org.people, 5: { ...org.people["5"], managerId: "11" } } };
  it("still draws, and reports the loop", () => {
    expect(layoutOrg(looped, { expanded: expandTo(looped, null, 99), byTeam: true }).length).toBeGreaterThan(50);
    expect(checkHealth(looped)[0].key).toBe("loop");
    expect(chainTo(looped, "20").length).toBeLessThan(10);
  });
});

describe("search", () => {
  it("ignores accents and word order, and looks at teams", () => {
    const d = addPerson(org, { name: "José Álvarez" });
    expect(searchPeople(d, "alvarez jose")[0].name).toBe("José Álvarez");
    expect(searchPeople(d, "payments").map((p) => p.id)).toContain("23");
    expect(searchPeople(d, "   ")).toEqual([]);
  });
  it("finds the manager of a team by its name, not only the members", () => {
    expect(searchPeople(org, "web app").map((p) => p.name)).toContain("David Kim");
  });
  it("suggests the closest names, and nothing when there are none", () => {
    expect(closestPeople(org, "kowalsky").map((p) => p.name)).toEqual(["Daniel Kowalski", "Nina Kowalski"]);
    expect(closestPeople(org, "dvaid kim")[0].name).toBe("David Kim");
    expect(closestPeople(org, "xqzwv")).toEqual([]);
  });
});

describe("reading files", () => {
  it("handles quotes, separators and pasted cells", () => {
    expect(parseText('\ufeffName,Title\r\n"Chen, Sarah","CEO ""Boss"""\r\n')).toEqual([["Name", "Title"], ["Chen, Sarah", 'CEO "Boss"']]);
    expect(parseText("Name;Teams\nA;B")).toEqual([["Name", "Teams"], ["A", "B"]]);
    expect(parseText("Name\tManager\nA\tB")[1]).toEqual(["A", "B"]);
    expect(cellText(1042)).toBe("1042");
  });
  it("reads old Windows encodings", () => {
    expect(decodeBytes(new Uint8Array([0x4a, 0x6f, 0x73, 0xe9]))).toBe("José");
    expect(decodeBytes(new Uint8Array([0xff, 0xfe, 0x41, 0x00]))).toBe("\ufeffA".slice(1));
  });
  it("finds the header below a title and maps other systems' names", () => {
    const rows = [["ACME headcount report"], [], ["Emp ID", "First Name", "Surname", "Work Email", "Designation", "Reporting Manager"]];
    expect(findHeader(rows)).toBe(2);
    expect(guessMapping(rows[2])).toEqual({ id: 0, name: 1, lastName: 2, email: 3, title: 4, manager: 5 });
  });
});

describe("import", () => {
  const H = ["Employee ID", "Full name", "Email", "Job title", "Department", "Manager ID", "Teams"];

  it("round-trips an export with no changes in either mode", () => {
    const { people, teams } = toRows(org);
    for (const mode of ["update", "replace"] as const) {
      const p = plan(org, [PEOPLE_HEADER, ...people], mode, [TEAMS_HEADER, ...teams]);
      expect(p.issues).toEqual([]);
      expect([p.added.length, p.changed.length, p.removed.length, p.newTeams.length, p.unchanged]).toEqual([0, 0, 0, 0, 111]);
    }
    const csv = parseText(toCsv(PEOPLE_HEADER, people));
    expect(plan(org, csv).unchanged).toBe(111);
  });

  it("update mode leaves blanks alone and clears with a dash", () => {
    const p = plan(org, [H, ["12", "Priya Patel", "", "Engineering Manager", "", "", "-"], ["900", "New Hire", "new@example.com", "Engineer", "engineering", "12", "Payments"]]);
    expect(errors(p)).toEqual([]);
    expect(p.changed).toHaveLength(1);
    expect(p.next.people["12"]).toMatchObject({ email: "priya.patel@example.com", title: "Engineering Manager", managerId: "5" });
    expect(p.next.people["900"]).toMatchObject({ department: "Engineering", teamIds: ["T1"] });
    expect(p.newDepartments).toEqual([]);
  });

  it("replace mode lists who disappears and asks for an admin", () => {
    const p = plan(org, [H, ["1", "Sarah Chen", "", "CEO", "Executive", "", ""], ["2", "Bo", "", "", "", "1", ""]], "replace");
    expect(p.removed).toHaveLength(109);
    expect(p.needsAdmin).toBe(true);
    expect(Object.values(p.next.teams).every((t) => !t.managerId || p.next.people[t.managerId])).toBe(true);
  });

  it("reports each kind of mistake with its Excel row", () => {
    const p = plan(blankOrg("X", { name: "Me" }), [H,
      ["1", "A", "a@x.co", "", "", "2", ""], ["2", "B", "", "", "", "1", ""], ["2", "C", "", "", "", "", ""],
      ["3", "", "", "", "", "", ""], ["4", "D", "a@x.co", "", "", "", ""], ["5", "E", "", "", "", "Nobody", ""], ["6", "F", "", "", "", "6", ""],
    ]);
    const found = p.issues.filter((i) => i.level === "error").map((i) => `${i.row}: ${i.message}`).join("\n");
    expect(found).toMatch(/4: Employee ID 2 is already used on row 3/);
    expect(found).toMatch(/5: The name is missing/);
    expect(found).toMatch(/6: a@x.co is already used on row 2/);
    expect(found).toMatch(/7: Manager "Nobody" isn't in the file or the chart/);
    expect(found).toMatch(/8: F is listed as their own manager/);
    expect(found).toMatch(/Reporting loop: A → B → A/);
    expect(indexOrg(p.next).unreachable).toEqual([]);
  });

  it("works with only names and manager names, as a startup would have", () => {
    const start = blankOrg("Tiny", { name: "Asha Rao", email: "asha@tiny.io" });
    const p = plan(start, [["Name", "Reports to", "Squad"], ["Asha Rao", "", ""], ["Ben", "Asha Rao", "Web"], ["Cy", "asha rao", "Web; Mobile"]]);
    expect(errors(p)).toEqual([]);
    expect(p.added.map((x) => x.name)).toEqual(["Ben", "Cy"]);
    expect(p.newTeams.map((t) => [t.name, t.managerId])).toEqual([["Web", "E1"], ["Mobile", "E1"]]);
  });

  it("refuses to guess between two people with one name", () => {
    const d = addPerson(org, { name: "Priya Patel", email: "priya2@example.com" });
    expect(errors(plan(d, [H, ["901", "X", "", "", "", "Priya Patel", ""]]))[0]).toMatch(/More than one person/);
  });

  it("matches by name when a row has no ID or email, and warns about namesakes", () => {
    const p = plan(org, [["Emp No", "Name", "Work Email", "Title"], ["", "Priya Patel", "", "Director"], ["950", "Lisa Chang", "", "Analyst"]]);
    expect(p.changed.map((c) => c.person.id)).toEqual(["12"]);
    expect(p.added.map((x) => x.id)).toEqual(["950"]);
    expect(p.issues.map((i) => i.message).join()).toMatch(/already a Lisa Chang in the chart \(ID 24\)/);
  });

  it("removes leavers and moves their people up", () => {
    const p = plan(org, [["Employee ID", "Name", "Status"], ["12", "Priya Patel", "Terminated"]]);
    expect(p.removed.map((x) => x.id)).toEqual(["12"]);
    expect(p.next.people["23"].managerId).toBe("5");
    expect(p.next.teams.T1.managerId).toBe("5");
  });

  it("handles files with only a header, and reserved IDs", () => {
    expect(errors(plan(org, [H]))).toEqual(["There are no people below the header row."]);
    expect(errors(plan(org, [H, ["constructor", "A", "", "", "", "", ""]]))[0]).toMatch(/can't be used/);
  });

  it("neutralises formulas in CSV", () => {
    expect(toCsv(["a"], [["=1+1"]])).toContain("'=1+1");
    const tricky = ["x;=1+1", "a\n+2", "; @x", "-1", "plain; text", "it's"];
    const csv = toCsv(["a"], tricky.map((v) => [v]));
    expect(csv).not.toMatch(/(^|[;\n"]) *[=+@-]/m);
    expect(parseText(csv).slice(1).map((r) => r[0])).toEqual(tricky);
  });
});

describe("scale", () => {
  it("handles 10,000 people quickly", () => {
    const big = largeOrg(10_000);
    const t = performance.now();
    indexOrg(big);
    const nodes = layoutOrg(big, { expanded: expandTo(big, null, 99), byTeam: true });
    expect(nodes.filter((n) => n.person)).toHaveLength(10_000);
    const { people, teams } = toRows(big);
    expect(plan(big, [PEOPLE_HEADER, ...people], "replace", [TEAMS_HEADER, ...teams]).unchanged).toBe(10_000);
    expect(performance.now() - t).toBeLessThan(5000);
  });
  it("exports a picture with escaped text", () => {
    const d = addPerson(org, { name: "<b>&", managerId: "1" });
    const { svg } = toSvg(layoutOrg(d, { expanded: { 1: true }, byTeam: true }), "T", () => "#000");
    expect(svg).toContain("&#60;b&#62;&#38;");
  });
});
