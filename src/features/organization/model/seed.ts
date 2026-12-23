import type { Employee } from "../types/employee";
import type { OrgData, Person, Team } from "../types/org";
import { DEPARTMENT_COLORS } from "../constants";
import { MOCK_ORGANIZATION } from "../constants/mockData";
import { blankPerson } from "./ops";

/** [id, name, manager, description, members] */
const TEAMS: [string, string, string, string, string[]][] = [
  ["T1", "Payments", "12", "Card, bank and invoice payments", ["23", "42", "43"]],
  ["T2", "Platform Services", "12", "Shared APIs used by every product", ["24", "44"]],
  ["T3", "Web App", "11", "The customer-facing web application", ["20", "40", "41"]],
  ["T4", "Design System", "11", "Shared components and patterns", ["21", "22", "49"]],
  ["T5", "Cloud Operations", "13", "Deployments and environments", ["25", "26"]],
  ["T6", "Incident Response", "13", "On-call group across departments", ["26", "24", "129"]],
  ["T7", "Quality Engineering", "130", "Release testing and automation", ["131", "132", "133"]],
  ["T8", "Core Product", "14", "Roadmap and discovery", ["45", "46"]],
  ["T9", "Interface Design", "15", "Product screens and visual design", ["47", "49", "50"]],
  ["T10", "User Research", "15", "Interviews and usability studies", ["48"]],
  ["T11", "Financial Planning", "7", "Budgets and forecasts", ["16", "51", "52"]],
  ["T12", "Accounting", "7", "Books, payables and close", ["17", "53", "54"]],
  ["T13", "Recruiting", "9", "Hiring for all departments", ["18", "57", "58"]],
  ["T14", "Content and Search", "102", "Blog, SEO and landing pages", ["103", "104"]],
  ["T15", "Social Media", "102", "Channels and community", ["105"]],
  ["T16", "Technical Support", "123", "Customer issues and escalations", ["124", "125", "126"]],
  ["T18", "Accessibility Group", "", "Volunteers from several departments", ["49", "22"]],
  ["T17", "Help Desk", "151", "Support for employees", ["152", "153"]],
];
const DOTTED: Record<string, string[]> = { 49: ["11"], 107: ["15"], 148: ["206"], 129: ["13"] };
const CITIES: Record<string, string> = {
  Engineering: "Bengaluru", Product: "Bengaluru", Design: "Bengaluru", "Data Science": "Bengaluru",
  Finance: "Zurich", Legal: "Zurich", Executive: "Zurich", Sales: "London", Marketing: "London",
};

export function sampleOrg(): OrgData {
  const people: Record<string, Person> = {};
  const stack: [Employee, string | null][] = [[MOCK_ORGANIZATION, null]];
  while (stack.length) {
    const [node, managerId] = stack.pop()!;
    const handle = node.name.toLowerCase().replace(/[^a-z ]/g, "").replace(/ /g, ".");
    people[node.id] = blankPerson({
      id: node.id, name: node.name, title: node.designation, department: node.department,
      email: node.email ?? `${handle}@example.com`, managerId, image: node.image || undefined,
      location: CITIES[node.department] ?? "Austin",
      dottedIds: DOTTED[node.id] ?? [],
      teamIds: TEAMS.filter((t) => t[4].includes(node.id)).map((t) => t[0]),
    });
    node.children?.forEach((c) => stack.push([c, node.id]));
  }
  people["43"].status = "leave";
  people["301"] = blankPerson({ id: "301", name: "Open: Product Designer", title: "Product Designer", department: "Design", location: "Bengaluru", managerId: "15", teamIds: ["T9"], status: "open" });
  const teams: Record<string, Team> = {};
  for (const [id, name, managerId, description] of TEAMS) {
    teams[id] = { id, name, managerId: managerId || null, description, department: people[managerId]?.department ?? "" };
  }
  return { company: "Acme Group", people, teams, departments: { ...DEPARTMENT_COLORS }, adminIds: ["4"] };
}

export function blankOrg(company: string, admin: Partial<Person>): OrgData {
  const first = blankPerson({ ...admin, id: "E1" });
  return { company, people: { E1: first }, teams: {}, departments: {}, adminIds: ["E1"] };
}

/** A made-up organization of any size, for trying out how the chart copes. */
export function largeOrg(size: number): OrgData {
  const first = ["Asha", "Ben", "Chen", "Dina", "Elif", "Femi", "Grace", "Hugo", "Ines", "Jon", "Kira", "Liam", "Maya", "Noor", "Omar", "Pia"];
  const last = ["Rao", "Smith", "Wang", "Costa", "Yilmaz", "Okafor", "Lind", "Meyer", "Silva", "Berg", "Novak", "Kelly", "Iyer", "Haddad"];
  const depts = Object.keys(DEPARTMENT_COLORS);
  const people: Record<string, Person> = {};
  const teams: Record<string, Team> = {};
  for (let i = 0; i < size; i++) {
    const id = `L${i + 1}`;
    const boss = i === 0 ? null : `L${Math.floor((i - 1) / 7) + 1}`;
    const department = i === 0 ? "Executive" : i <= 7 ? depts[i % depts.length] : people[boss!].department;
    people[id] = blankPerson({
      id, managerId: boss, department, location: ["Zurich", "Bengaluru", "Austin", "London"][i % 4],
      name: `${first[i % first.length]} ${last[Math.floor(i / first.length) % last.length]}`,
      title: i === 0 ? "Chief Executive Officer" : i * 7 + 1 < size ? `${department} Manager` : `${department} Specialist`,
      email: `person${i + 1}@example.com`,
    });
    if (i > 7 && i % 10 === 0 && i * 7 + 1 < size) {
      for (const n of ["A", "B"]) teams[`LT${i}${n}`] = { id: `LT${i}${n}`, name: `${department} ${i}${n}`, managerId: id, department, description: "" };
    }
  }
  for (const p of Object.values(people)) {
    const n = Number(p.managerId?.slice(1)) - 1;
    if (teams[`LT${n}A`]) p.teamIds = [`LT${n}${Number(p.id.slice(1)) % 2 ? "A" : "B"}`];
  }
  return { company: `Large sample (${size.toLocaleString("en")} people)`, people, teams, departments: { ...DEPARTMENT_COLORS }, adminIds: ["L1"] };
}
