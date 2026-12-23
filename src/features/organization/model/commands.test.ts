import { describe, expect, it } from "vitest";
import type { OrgData, OrgDocument } from "../types/org";
import { canUndo, dataAt, execute } from "./commands";
import type { Command } from "./commands";
import { diff, movePeople, addPerson, removePerson, updatePerson, validateOrg } from "./ops";
import { compareOrgs, mergePlan, orgStats, publishable } from "./plan";
import { largeOrg, sampleOrg } from "./seed";
import { parseDate, planImport } from "./sheet";

let n = 0;
const ctx = () => ({ now: new Date(1_800_000_000_000 + ++n * 1000).toISOString(), newKey: () => `k${++n}` });
const fresh = (): OrgDocument => ({ rev: 1, data: sampleOrg(), requests: [], history: [] });
const ADMIN = "4", PRIYA = "12", DAVID = "11", LISA = "24";
const nextUndo = (doc: OrgDocument) => doc.history.find(canUndo) ?? null;
const run = (doc: OrgDocument, who: string, c: Command) => execute(doc, who, c, ctx()).doc;

describe("permissions", () => {
  const adminOnly: Command[] = [
    { type: "addPerson", person: { name: "X", managerId: PRIYA } },
    { type: "editPerson", id: LISA, set: { title: "Boss" } },
    { type: "movePeople", ids: [LISA], managerId: DAVID },
    { type: "removePerson", id: LISA, plan: { mode: "open" } },
    { type: "setDepartment", ids: [LISA], department: "Legal" },
    { type: "saveDepartment", from: "", to: "New", color: "#000000" },
    { type: "removeDepartment", name: "Legal" },
    { type: "renameOrg", company: "Mine" },
    { type: "setAdmins", add: [PRIYA], remove: [] },
    { type: "import", rev: 1, after: { people: {}, teams: {}, adminIds: [PRIYA] }, file: "x" },
  ];
  it("keeps admin commands to admins", () => {
    for (const c of adminOnly) for (const who of [PRIYA, LISA]) expect(() => run(fresh(), who, c), `${c.type} by ${who}`).toThrow(/Only an admin/);
  });
  it("lets managers change only their own teams", () => {
    const doc = fresh();
    expect(run(doc, PRIYA, { type: "switchTeam", personId: LISA, from: "T2", to: "T1" }).data.people[LISA].teamIds[0]).toBe("T1");
    expect(run(doc, PRIYA, { type: "saveTeam", set: { name: "Mine", managerId: PRIYA }, add: [LISA], remove: [] }).data.people[LISA].teamIds).toHaveLength(3);
    const no: Command[] = [
      { type: "saveTeam", id: "T3", set: { name: "Taken" }, add: [], remove: [] },
      { type: "saveTeam", id: "T3", set: { managerId: PRIYA }, add: [], remove: [] },
      { type: "saveTeam", id: "T1", set: { managerId: DAVID }, add: [], remove: [] },
      { type: "saveTeam", id: "T1", set: {}, add: ["1"], remove: [] },
      { type: "saveTeam", set: { name: "For nobody", managerId: null }, add: [], remove: [] },
      { type: "removeTeam", id: "T3" },
      { type: "switchTeam", personId: LISA, from: "T2", to: "T3" },
      { type: "switchTeam", personId: "20", from: null, to: "T1" },
      { type: "switchTeam", personId: "20", from: "T1", to: "T2" },
    ];
    for (const c of no) expect(() => run(doc, PRIYA, c), JSON.stringify(c)).toThrow(/Only an admin/);
  });
  it("lets people edit their own profile and nothing more", () => {
    const doc = run(fresh(), LISA, { type: "editProfile", set: { phone: "+41 1", about: "Hi" } });
    expect(doc.data.people[LISA]).toMatchObject({ phone: "+41 1", about: "Hi" });
    expect(doc.history[0].summary).toBe("Lisa Chang updated their profile");
  });
  it("handles requests by role", () => {
    const request = { kind: "move" as const, personId: LISA, personName: "ignored", managerId: DAVID, note: "" };
    expect(() => run(fresh(), LISA, { type: "ask", request })).toThrow(/Only managers/);
    expect(() => run(fresh(), DAVID, { type: "ask", request })).toThrow(/below you/);
    const asked = run(fresh(), PRIYA, { type: "ask", request });
    expect(asked.requests[0].personName).toBe("Lisa Chang");
    const id = asked.requests[0].id;
    expect(() => run(asked, PRIYA, { type: "ask", request })).toThrow(/already an open request/);
    expect(() => run(asked, PRIYA, { type: "decide", id, status: "approved", reply: "" })).toThrow(/Only an admin/);
    expect(() => run(asked, DAVID, { type: "decide", id, status: "withdrawn", reply: "" })).toThrow();
    const done = run(asked, ADMIN, { type: "decide", id, status: "approved", reply: "ok" });
    expect(done.data.people[LISA].managerId).toBe(DAVID);
    expect(done.rev).toBe(asked.rev + 1);
    expect(() => run(done, ADMIN, { type: "decide", id, status: "declined", reply: "" })).toThrow(/already been handled/);
  });
  it("lets a manager undo their own latest change only", () => {
    const mine = run(fresh(), PRIYA, { type: "switchTeam", personId: LISA, from: "T2", to: "T1" });
    expect(() => run(mine, DAVID, { type: "undo", id: mine.history[0].id })).toThrow(/someone else/);
    expect(run(mine, PRIYA, { type: "undo", id: mine.history[0].id }).data.people[LISA].teamIds).toEqual(sampleOrg().people[LISA].teamIds);
  });
  it("doesn't let an employee become a manager", () => {
    const doc = fresh();
    expect(() => run(doc, LISA, { type: "saveTeam", set: { name: "Mine", managerId: LISA }, add: [], remove: [] })).toThrow(/Only an admin/);
    // Nor by bringing back a team from when they were one.
    const boss = run(doc, ADMIN, { type: "saveTeam", set: { name: "Lisa's", managerId: LISA }, add: [], remove: [] });
    const id = Object.values(boss.data.teams).find((x) => x.managerId === LISA)!.id;
    const gone = run(boss, LISA, { type: "removeTeam", id });
    const undo: Command = { type: "undo", id: gone.history[0].id };
    expect(run(gone, LISA, undo).data.teams[id]).toBeDefined();
    const later = run(gone, ADMIN, { type: "movePeople", ids: ["23"], managerId: DAVID });
    expect(() => run(later, LISA, undo)).toThrow(/only an admin/);
    expect(run(later, ADMIN, undo).data.teams[id]).toBeDefined();
  });
  it("limits how many requests one person can have open", () => {
    let doc = fresh();
    const add: Command = { type: "ask", request: { kind: "add", personName: "New", managerId: PRIYA, note: "" } };
    for (let i = 0; i < 50; i++) doc = run(doc, PRIYA, add);
    expect(() => run(doc, PRIYA, add)).toThrow(/50 open requests/);
    expect(run(doc, DAVID, { type: "ask", request: { ...add.request, managerId: DAVID } }).requests.length).toBe(51);
  });
  it("won't leave an open position as admin", () => {
    const doc = fresh();
    expect(() => run(doc, ADMIN, { type: "editPerson", id: ADMIN, set: { status: "open" } })).toThrow(/only admin/);
    const two = run(doc, ADMIN, { type: "setAdmins", add: [PRIYA], remove: [] });
    expect(run(two, ADMIN, { type: "editPerson", id: PRIYA, set: { status: "open" } }).data.adminIds).toEqual([ADMIN]);
  });
  it("refuses an actor who isn't in the chart", () => {
    expect(() => run(fresh(), "nobody", adminOnly[0])).toThrow();
  });
});

describe("history", () => {
  it("steps back through several changes, and undoing is itself recorded", () => {
    const start = fresh();
    const a = run(start, ADMIN, { type: "editPerson", id: LISA, set: { title: "A" } });
    const b = run(a, ADMIN, { type: "editPerson", id: LISA, set: { title: "B" } });
    const c = run(b, ADMIN, { type: "undo", id: nextUndo(b)!.id });
    expect(c.data.people[LISA].title).toBe("A");
    expect(nextUndo(c)!.id).toBe(a.history[0].id);
    const d = run(c, ADMIN, { type: "undo", id: nextUndo(c)!.id });
    expect(d.data).toEqual(start.data);
    expect(nextUndo(d)).toBeNull();
    // Looking back shows each moment as it really was, undone changes included.
    const title = (doc: OrgDocument) => dataAt(d.data, d.history, doc.history[0].at)!.people[LISA].title;
    expect([a, b, c, d].map(title)).toEqual(["A", "B", "A", "Backend Developer"]);
    expect(dataAt(d.data, d.history, "2000")).toEqual(start.data);
    expect(dataAt(d.data, [...d.history.slice(0, 1), { ...d.history[1], before: null }], "2000")).toBeNull();
  });
  it("undoes an older change when nothing it touched has changed since", () => {
    const a = run(fresh(), ADMIN, { type: "editPerson", id: LISA, set: { title: "A" } });
    const b = run(a, ADMIN, { type: "editPerson", id: "23", set: { title: "B" } });
    const undo: Command = { type: "undo", id: a.history[0].id };
    const c = run(b, ADMIN, undo);
    expect([c.data.people[LISA].title, c.data.people["23"].title]).toEqual(["Backend Developer", "B"]);
    expect(c.history.find((h) => h.id === a.history[0].id)!.undone).toBe(true);
    expect(() => run(c, ADMIN, undo)).toThrow(/already undone/);
    expect(() => run(run(b, LISA, { type: "editProfile", set: { phone: "1" } }), ADMIN, undo)).toThrow(/Lisa Chang was changed again/);
  });
  it("won't undo into a broken chart, and brings a deleted department back", () => {
    const moved = run(fresh(), ADMIN, { type: "movePeople", ids: [LISA], managerId: "23" });
    const left = run(moved, ADMIN, { type: "removePerson", id: PRIYA, plan: { mode: "reassign", toId: DAVID } });
    expect(() => run(left, ADMIN, { type: "undo", id: moved.history[0].id })).toThrow(/because of a later change/);
    let doc = run(fresh(), ADMIN, { type: "addPerson", person: { name: "N", department: "Labs" } });
    const id = Object.values(doc.data.people).find((p) => p.name === "N")!.id;
    doc = run(doc, ADMIN, { type: "editPerson", id, set: { department: "Engineering" } });
    const change = doc.history[0].id;
    doc = run(doc, ADMIN, { type: "removeDepartment", name: "Labs" });
    expect(run(doc, ADMIN, { type: "undo", id: change }).data.departments.Labs).toBeDefined();
  });
  it("moves thousands of people to a department in one go", () => {
    const big = { ...fresh(), data: largeOrg(5000) };
    const ids = Object.keys(big.data.people), start = performance.now();
    const next = run(big, "L1", { type: "setDepartment", ids, department: "One" });
    expect(Object.values(next.data.people).every((p) => p.department === "One")).toBe(true);
    expect(performance.now() - start).toBeLessThan(1500);
  });
  it("never gives an ID to a second person, however the first one left", () => {
    const add = (doc: OrgDocument, name: string) => run(doc, ADMIN, { type: "addPerson", person: { name, email: `${name}@x.example`, managerId: ADMIN } });
    const idOf = (doc: OrgDocument, name: string) => Object.values(doc.data.people).find((p) => p.name === name)!.id;
    let doc = add(fresh(), "one");
    const first = idOf(doc, "one");
    doc = run(doc, ADMIN, { type: "removePerson", id: first, plan: { mode: "reassign", toId: null } });
    const two = add(doc, "two"), second = idOf(two, "two");
    const undone = run(two, ADMIN, { type: "undo", id: two.history[0].id });
    expect(undone.data.people[second]).toBeUndefined();
    expect(new Set([first, second, idOf(add(undone, "three"), "three")]).size).toBe(3);
    // Nor does an import, or a number so long that it can't be counted from.
    expect(planImport(doc.data, [["Name"], ["New Person"]], 0, { name: 0 }, null, { mode: "update" }).next.people[first]).toBeUndefined();
    expect(idOf(add(run(doc, ADMIN, { type: "addPerson", person: { id: "E99999999999999999999", name: "long" } }), "z"), "z")).toMatch(/^E\d{1,4}$/);
  });
  it("closes requests about, by or to someone who leaves", () => {
    const asked = run(fresh(), PRIYA, { type: "ask", request: { kind: "move", personId: LISA, personName: "", managerId: "23", note: "" } });
    const leave = (id: string) => run(asked, ADMIN, { type: "removePerson", id, plan: { mode: "reassign", toId: ADMIN } }).requests[0];
    for (const id of [LISA, "23", PRIYA]) expect(leave(id).status, id).toBe("declined");
    expect(leave(LISA).reply).toMatch(/Lisa Chang is no longer/);
    expect(leave(PRIYA).byId).toBe("");
    expect(run(asked, ADMIN, { type: "editPerson", id: LISA, set: { name: "Bo Li", email: "bo@x.example" } }).requests[0].status).toBe("declined");
    expect(run(asked, ADMIN, { type: "editPerson", id: LISA, set: { name: "Lisa Li" } }).requests[0].status).toBe("pending");
    const remove = run(fresh(), PRIYA, { type: "ask", request: { kind: "remove", personId: LISA, personName: "", note: "" } });
    expect(run(remove, ADMIN, { type: "decide", id: remove.requests[0].id, status: "approved", reply: "" }).requests[0].status).toBe("approved");
  });
  it("ignores edits that change nothing", () => {
    const doc = fresh();
    expect(run(doc, ADMIN, { type: "editPerson", id: LISA, set: { title: doc.data.people[LISA].title } })).toBe(doc);
  });
  it("refuses an import compared with an older version, or one that breaks the chart", () => {
    const doc = fresh();
    const after = (next: OrgData) => diff(next, doc.data);
    const moved = movePeople(doc.data, [LISA], DAVID);
    expect(run(doc, ADMIN, { type: "import", rev: 1, after: after(moved), file: "f" }).data).toEqual(moved);
    expect(() => run(doc, ADMIN, { type: "import", rev: 0, after: after(moved), file: "f" })).toThrow(/changed while/);
    const bad = (people: OrgData["people"]) => () => run(doc, ADMIN, { type: "import", rev: 1, after: { people, teams: {} }, file: "f" });
    const p = doc.data.people;
    expect(bad({ 1: { ...p[1], managerId: LISA } })).toThrow(/loop/);
    expect(bad({ 24: { ...p[24], managerId: "999" } })).toThrow(/manager isn't/);
    expect(bad({ 24: { ...p[24], email: p[23].email } })).toThrow(/used by both/);
    expect(bad({ 24: { ...p[24], id: "23" } })).toThrow(/used twice/);
    expect(() => run(doc, ADMIN, { type: "import", rev: 1, after: { people: {}, teams: {}, adminIds: [] }, file: "f" })).toThrow(/at least one admin/);
  });
});

describe("plans", () => {
  const base = sampleOrg();
  it("applies the plan on top of unrelated live changes", () => {
    const plan = movePeople(base, [LISA], DAVID, "T3");
    const live = updatePerson(updatePerson(base, LISA, { title: "Senior" }), "23", { location: "Oslo" });
    const m = publishable(base, plan, live, {});
    expect(m.conflicts).toEqual([]);
    expect(m.next.people[LISA]).toMatchObject({ managerId: DAVID, title: "Senior" });
    expect(m.next.people["23"].location).toBe("Oslo");
  });
  it("asks when both changed the same field, and respects the answer", () => {
    const plan = movePeople(base, [LISA], DAVID);
    const live = movePeople(base, [LISA], "13");
    const m = mergePlan(base, plan, live);
    expect(m.conflicts).toMatchObject([{ key: `person:${LISA}:managerId`, plan: "David Kim", live: "Marcus Johnson" }]);
    expect(m.next.people[LISA].managerId).toBe(DAVID);
    expect(mergePlan(base, plan, live, { [m.conflicts[0].key]: "live" }).next.people[LISA].managerId).toBe("13");
  });
  it("gives new people a new ID when the live chart used it meanwhile", () => {
    const id = "E500";
    const plan = addPerson(addPerson(base, { id, name: "Plan Hire", managerId: PRIYA }), { id: "E501", name: "Their Report", managerId: id });
    const live = addPerson(base, { id, name: "Live Hire", managerId: DAVID });
    const next = publishable(base, plan, live, {}).next;
    expect(next.people[id].name).toBe("Live Hire");
    const hire = Object.values(next.people).find((p) => p.name === "Plan Hire")!;
    expect(next.people.E501.managerId).toBe(hire.id);
  });
  it("doesn't apply a plan to somebody else who got the same record", () => {
    const plan = movePeople(updatePerson(base, LISA, { title: "Lead" }), ["40"], LISA);
    const live = updatePerson(base, LISA, { name: "Bo Li", email: "bo@x.example" });
    const m = publishable(base, plan, live, {});
    expect(m.next.people[LISA]).toMatchObject({ name: "Bo Li", title: "Backend Developer" });
    expect(m.next.people["40"].managerId).toBe(PRIYA);
    expect(m.dropped).toEqual(["Lisa Chang's place now belongs to Bo Li, so the plan's changes to it are skipped."]);
    // Nor to someone who came and left with the ID the plan gave to its own new person.
    const hired = run(fresh(), ADMIN, { type: "addPerson", person: { name: "Plan Hire" } }).data;
    const id = Object.keys(hired.people).find((k) => !base.people[k])!;
    const came = run(fresh(), ADMIN, { type: "addPerson", person: { name: "Briefly Here" } });
    const left = run(came, ADMIN, { type: "removePerson", id, plan: { mode: "reassign", toId: null } }).data;
    const next = publishable(base, hired, left, {}).next;
    expect(next.people[id]).toBeUndefined();
    expect(Object.values(next.people).some((p) => p.name === "Plan Hire")).toBe(true);
  });
  it("finds a new manager for people hired under someone the plan removes", () => {
    const plan = removePerson(base, PRIYA, { mode: "reassign", toId: DAVID });
    const live = addPerson(base, { id: "N1", name: "New Hire", managerId: PRIYA, teamIds: ["T1"] });
    const m = publishable(base, plan, live, {});
    expect(m.next.people.N1.managerId).toBe(base.people[PRIYA].managerId);
    expect(m.next.teams.T1.managerId).toBe(DAVID);
  });
  it("skips changes to people who left, and stops a loop made by two sides", () => {
    const left = removePerson(base, LISA, { mode: "reassign", toId: null });
    expect(mergePlan(base, updatePerson(base, LISA, { title: "Lead" }), left).dropped).toHaveLength(1);
    const plan = movePeople(base, [PRIYA], DAVID), live = movePeople(base, [DAVID], PRIYA);
    expect(() => publishable(base, plan, live, {})).toThrow(/loop/);
  });
  it("never lets a plan change who is an admin", () => {
    const next = mergePlan(base, { ...base, adminIds: [LISA] }, base).next;
    expect(next.adminIds).toEqual(base.adminIds);
    expect(() => publishable(base, { ...base, people: Object.fromEntries(Object.entries(base.people).filter(([k]) => k !== ADMIN).map(([k, p]) => [k, p.managerId === ADMIN ? { ...p, managerId: "1" } : p])) }, base, {})).toThrow(/admin/);
  });
  it("lists differences by kind", () => {
    const after = updatePerson(movePeople(addPerson(base, { id: "N", name: "N" }), [LISA], DAVID), LISA, { title: "Lead" });
    const d = compareOrgs(base, after);
    expect([d.joined.length, d.moved.length, d.changed.length, d.total]).toEqual([1, 1, 1, 2]);
    expect(compareOrgs(base, structuredClone(base)).total).toBe(0);
  });
  it("keeps requests, admins and profiles out of plans", () => {
    expect(() => execute(fresh(), ADMIN, { type: "setAdmins", add: [LISA], remove: [] }, { ...ctx(), inPlan: true })).toThrow(/plan/);
  });
});

describe("figures and dates", () => {
  it("counts the sample correctly", () => {
    const s = orgStats(sampleOrg());
    expect([s.people, s.open, s.onLeave]).toEqual([110, 1, 1]);
    expect(s.levels.reduce((a, b) => a + b)).toBe(111);
    expect(s.departments.reduce((a, [, x]) => a + x, 0)).toBe(110);
    expect([...s.spans].reduce((a, [span, m]) => a + span * m, 0)).toBe(110); // everyone but the CEO reports to someone
    expect(orgStats(sampleOrg(), PRIYA).people).toBe(6);
  });
  it("puts whole years in the right tenure band", () => {
    const base = sampleOrg();
    const at = (startDate: string) => orgStats(updatePerson(base, LISA, { startDate }), null, new Date("2026-06-15")).tenure.findIndex((t) => t.n);
    expect(["2026-01-01", "2025-01-01", "2023-01-01", "2020-01-01", "2010-01-01", "2027-01-01"].map(at)).toEqual([0, 1, 2, 3, 4, -1]);
  });
  it("reads only unambiguous dates", () => {
    expect(["2024-03-01", "2024-03-01T00:00:00Z", "13/02/2024", "02/13/2024", "5 Mar 2024", "March 5, 2024", "04/04/2024"].map(parseDate))
      .toEqual(["2024-03-01", "2024-03-01", "2024-02-13", "2024-02-13", "2024-03-05", "2024-03-05", "2024-04-04"]);
    expect(["03/04/2024", "2024-02-30", "soon", "45000", "0024-01-01"].map(parseDate)).toEqual([null, null, null, null, null]);
  });
  it("accepts the sample as a valid organization", () => { expect(() => validateOrg(sampleOrg())).not.toThrow(); });
});
