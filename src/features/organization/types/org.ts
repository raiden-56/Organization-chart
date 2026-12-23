export type PersonStatus = "active" | "leave" | "open";

export interface Person {
  id: string;
  name: string;
  email: string;
  title: string;
  department: string;
  location: string;
  /** Solid-line manager. Everyone has at most one, which is what keeps the chart a tree. */
  managerId: string | null;
  /** Dotted-line (matrix) managers. Never affect the tree. */
  dottedIds: string[];
  /** Teams the person belongs to. The first one is their main team. */
  teamIds: string[];
  /** "open" is an unfilled position that still holds a place in the chart. */
  status: PersonStatus;
  image?: string;
  phone?: string;
  /** First working day, as YYYY-MM-DD. */
  startDate?: string;
  /** A line or two people write about themselves. */
  about?: string;
}

/** A manager can run any number of teams; a team has at most one manager. */
export interface Team {
  id: string;
  name: string;
  managerId: string | null;
  department: string;
  description: string;
}

export interface OrgData {
  company: string;
  people: Record<string, Person>;
  teams: Record<string, Team>;
  /** Department name -> colour. */
  departments: Record<string, string>;
  /** Highest employee and team numbers ever used, so they aren't given to somebody else later. */
  last?: { E: number; T: number };
  adminIds: string[];
}

export type RequestKind = "add" | "move" | "remove";

export interface ChangeRequest {
  id: string;
  kind: RequestKind;
  /** Absent for "add". */
  personId?: string;
  personName: string;
  /** Destination for "add" and "move". */
  managerId?: string | null;
  teamId?: string | null;
  /** New person's details for "add". */
  person?: Partial<Person>;
  note: string;
  byId: string;
  byName: string;
  at: string;
  status: "pending" | "approved" | "declined" | "withdrawn";
  reply?: string;
  decidedBy?: string;
}

/** Previous values of every record a change touched; null means "did not exist". */
export interface Patch {
  people: Record<string, Person | null>;
  teams: Record<string, Team | null>;
  departments?: Record<string, string>;
  adminIds?: string[];
  company?: string;
  last?: OrgData["last"];
}

export interface HistoryEntry {
  id: string;
  at: string;
  byId?: string;
  byName: string;
  summary: string;
  detail: string[];
  /** Dropped on old entries to keep storage small; those can no longer be undone. */
  before: Patch | null;
  undone?: boolean;
  /** This entry is itself the undoing of another one. */
  undoes?: string;
  /** A server keeps `before` to itself and says this instead. */
  canUndo?: boolean;
}

export interface OrgDocument {
  rev: number;
  data: OrgData;
  requests: ChangeRequest[];
  history: HistoryEntry[];
}

export type Role = "admin" | "manager" | "employee";
export type Result = { ok: true } | { ok: false; error: string };

/** A reorganization being prepared. Only admins see it until it is published. */
export interface Plan {
  id: string;
  name: string;
  note: string;
  byId: string;
  byName: string;
  at: string;
  updatedAt: string;
  /** The live chart when the plan was started, or last brought up to date. */
  base: OrgData;
  doc: OrgDocument;
}

export type PlanSummary = Omit<Plan, "base" | "doc"> & { changes: number };

/** One change to an organization or a plan, as a server sends it to everyone who is looking. */
export interface Delta {
  planId: string | null;
  /** The version this applies to, and the version it leads to. */
  from: number;
  rev: number;
  after: Patch;
  /** Complete new list, when it changed. */
  requests?: ChangeRequest[];
  /** New entries, newest first. */
  history: HistoryEntry[];
  undone?: string;
}
