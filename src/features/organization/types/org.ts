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
}

export interface HistoryEntry {
  id: string;
  at: string;
  byName: string;
  summary: string;
  detail: string[];
  /** Dropped on old entries to keep storage small; those can no longer be undone. */
  before: Patch | null;
  undone?: boolean;
}

export interface OrgDocument {
  rev: number;
  data: OrgData;
  requests: ChangeRequest[];
  history: HistoryEntry[];
}

export type Role = "admin" | "manager" | "employee";
export type Result = { ok: true } | { ok: false; error: string };
