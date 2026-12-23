import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import type { PayloadAction } from "@reduxjs/toolkit";
import type { ChangeRequest, HistoryEntry, OrgData, OrgDocument, Person, Result, Role } from "../types/org";
import { organizationApi } from "../api/organizationApi";
import { addPerson, applyPatch, diff, isBelow, movePeople, OrgError, removePerson } from "../model/ops";
import { sampleOrg } from "../model/seed";
import { indexOrg, roleOf } from "../model/view";
import { expandTo, teamKey } from "../model/layout";
import type { AppDispatch, RootState } from "./store";

const USER_KEY = "org-chart-user";
const HISTORY_LIMIT = 300;
const UNDO_LIMIT = 40;

export interface Notice {
  key: number;
  text: string;
  tone: "success" | "error" | "info";
  undoId?: string;
}

export interface OrganizationState {
  status: "loading" | "ready" | "error";
  error: string | null;
  doc: OrgDocument | null;
  userId: string | null;
  /** Person whose details panel is open. */
  selectedId: string | null;
  /** Team whose details panel is open. */
  selectedTeamId: string | null;
  /** Person the chart should scroll to. The counter lets the same person be shown twice. */
  reveal: { id: string; n: number } | null;
  /** Chart shows only this person's part of the organization. */
  focusId: string | null;
  expanded: Record<string, true>;
  byTeam: boolean;
  notice: Notice | null;
}

const initialState: OrganizationState = {
  status: "loading", error: null, doc: null, userId: null, selectedId: null, selectedTeamId: null,
  reveal: null, focusId: null, expanded: {}, byTeam: true, notice: null,
};

export const fetchOrganization = createAsyncThunk("organization/load", async () => {
  const stored = await organizationApi.load();
  return stored ?? { rev: 0, data: sampleOrg(), requests: [], history: [] };
});

function openAt(state: OrganizationState, id: string) {
  const data = state.doc!.data;
  const seen = new Set<string>();
  let child = data.people[id];
  while (child?.managerId && data.people[child.managerId] && !seen.has(child.id)) {
    seen.add(child.id);
    state.expanded[child.managerId] = true;
    child.teamIds.forEach((t) => {
      if (data.teams[t]?.managerId === child.managerId) state.expanded[teamKey(t)] = true;
    });
    child = data.people[child.managerId];
  }
}

/** Drop references to people and teams that no longer exist. */
function tidy(state: OrganizationState) {
  const { people, teams, adminIds } = state.doc!.data;
  if (state.selectedId && !people[state.selectedId]) state.selectedId = null;
  if (state.selectedTeamId && !teams[state.selectedTeamId]) state.selectedTeamId = null;
  if (state.focusId && !people[state.focusId]) state.focusId = null;
  if (!state.userId || !people[state.userId]) state.userId = adminIds[0] ?? null;
}

const organizationSlice = createSlice({
  name: "organization",
  initialState,
  reducers: {
    replaced(state, action: PayloadAction<OrgDocument>) {
      state.doc = action.payload;
      tidy(state);
    },
    notify(state, action: PayloadAction<Omit<Notice, "key">>) {
      state.notice = { ...action.payload, key: (state.notice?.key ?? 0) + 1 };
    },
    dismissNotice(state) {
      if (state.notice) state.notice.text = "";
    },
    viewAs(state, action: PayloadAction<string>) {
      state.userId = action.payload;
    },
    selectPerson(state, action: PayloadAction<string | null>) {
      state.selectedId = action.payload;
      state.selectedTeamId = null;
    },
    selectTeam(state, action: PayloadAction<string | null>) {
      state.selectedTeamId = action.payload;
      state.selectedId = null;
    },
    /** Open the branch down to someone and scroll to them. */
    revealPerson(state, action: PayloadAction<string>) {
      const id = action.payload;
      const data = state.doc?.data;
      if (!data?.people[id]) return;
      if (state.focusId && state.focusId !== id && !isBelow(data.people, id, state.focusId)) state.focusId = null;
      openAt(state, id);
      state.reveal = { id, n: (state.reveal?.n ?? 0) + 1 };
    },
    focusOn(state, action: PayloadAction<string | null>) {
      state.focusId = action.payload;
      if (action.payload && state.doc) Object.assign(state.expanded, expandTo(state.doc.data, action.payload, 1));
    },
    toggleExpand(state, action: PayloadAction<string>) {
      const id = action.payload;
      if (id in state.expanded) {
        delete state.expanded[id];
        return;
      }
      state.expanded[id] = true;
      const teams = state.doc && indexOrg(state.doc.data).teamsOf.get(id);
      teams?.forEach((t) => { state.expanded[teamKey(t.id)] = true; });
    },
    setExpanded(state, action: PayloadAction<Record<string, true>>) {
      state.expanded = action.payload;
    },
    setByTeam(state, action: PayloadAction<boolean>) {
      state.byTeam = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchOrganization.pending, (state) => {
        state.status = "loading";
        state.error = null;
      })
      .addCase(fetchOrganization.fulfilled, (state, action) => {
        state.status = "ready";
        state.doc = action.payload;
        state.expanded = expandTo(action.payload.data, null, 1);
        state.userId = readUser();
        tidy(state);
      })
      .addCase(fetchOrganization.rejected, (state, action) => {
        state.status = "error";
        state.error = action.error.message ?? "The organization could not be opened.";
      });
  },
});

export const {
  replaced, notify, dismissNotice, viewAs, selectPerson, selectTeam, revealPerson,
  focusOn, toggleExpand, setExpanded, setByTeam,
} = organizationSlice.actions;

function readUser(): string | null {
  try { return localStorage.getItem(USER_KEY); } catch { return null; }
}

export function rememberUser(id: string | null) {
  try { if (id) localStorage.setItem(USER_KEY, id); } catch { /* private window: the choice lasts until reload */ }
}

type Thunk<T> = (dispatch: AppDispatch, getState: () => RootState) => T;

const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

function actor(state: OrganizationState): { person: Person; role: Role } {
  const data = state.doc!.data;
  const person = state.userId ? data.people[state.userId] : undefined;
  if (!person) throw new OrgError("Choose who you are first.");
  return { person, role: roleOf(data, person.id) };
}

function logged(doc: OrgDocument, next: OrgData, byName: string, summary: string, detail: string[]): OrgDocument {
  const entry: HistoryEntry = { id: uid(), at: new Date().toISOString(), byName, summary, detail, before: diff(doc.data, next) };
  const history = [entry, ...doc.history].slice(0, HISTORY_LIMIT)
    .map((h, i) => (i >= UNDO_LIMIT && h.before ? { ...h, before: null } : h));
  return { ...doc, rev: doc.rev + 1, data: next, history };
}

interface ChangeOptions {
  detail?: string[];
  /** Set when a manager may do this too, for something inside their own area. */
  managerMay?: (data: OrgData, me: string) => boolean;
  quiet?: boolean;
}

/** The single way the organization is edited: checks permission, applies, records history, offers undo. */
export function change(edit: (data: OrgData) => OrgData, summary: string, options: ChangeOptions = {}): Thunk<Result> {
  return (dispatch, getState) => {
    const state = getState().organization;
    const doc = state.doc!;
    try {
      const { person, role } = actor(state);
      if (role !== "admin" && !options.managerMay?.(doc.data, person.id)) throw new OrgError("Only an admin can do this.");
      const next = edit(doc.data);
      if (next === doc.data) return { ok: true };
      const saved = logged(doc, next, person.name, summary, options.detail ?? []);
      dispatch(replaced(saved));
      if (!options.quiet) dispatch(notify({ text: summary, tone: "success", undoId: saved.history[0].id }));
      return { ok: true };
    } catch (e) {
      if (!(e instanceof OrgError)) throw e;
      return { ok: false, error: e.message };
    }
  };
}

/** Only the latest change that hasn't been undone can be, otherwise later edits would be overwritten. */
export const nextUndo = (doc: OrgDocument) => {
  const latest = doc.history.find((h) => !h.undone);
  return latest?.before ? latest : null;
};

export function undo(id: string): Thunk<void> {
  return (dispatch, getState) => {
    const state = getState().organization;
    const doc = state.doc!;
    const entry = nextUndo(doc);
    if (!entry || entry.id !== id) {
      dispatch(notify({ text: "Something else changed since, so this can't be undone on its own. See Change history.", tone: "error" }));
      return;
    }
    const { person, role } = actor(state);
    if (role !== "admin" && entry.byName !== person.name) {
      dispatch(notify({ text: "Only an admin can undo someone else's change.", tone: "error" }));
      return;
    }
    const history = doc.history.map((h) => (h.id === id ? { ...h, undone: true, before: null } : h));
    dispatch(replaced({ ...doc, rev: doc.rev + 1, data: applyPatch(doc.data, entry.before!), history }));
    dispatch(notify({ text: `Undone: ${entry.summary}`, tone: "info" }));
  };
}

/** Swap in a whole different organization (sample, blank or restored backup). */
export function startOver(data: OrgData, summary: string): Thunk<void> {
  return (dispatch, getState) => {
    const doc = getState().organization.doc!;
    dispatch(replaced({ rev: doc.rev + 1, data, requests: [], history: [] }));
    dispatch(viewAs(data.adminIds[0]));
    dispatch(focusOn(null));
    dispatch(selectPerson(null));
    dispatch(setExpanded(expandTo(data, null, 1)));
    dispatch(notify({ text: summary, tone: "success" }));
  };
}

export type RequestInput = Pick<ChangeRequest, "kind" | "personId" | "personName" | "managerId" | "teamId" | "person" | "note">;

export function submitRequest(input: RequestInput): Thunk<Result> {
  return (dispatch, getState) => {
    const state = getState().organization;
    const doc = state.doc!;
    try {
      const { person, role } = actor(state);
      if (role === "employee") throw new OrgError("Only managers can ask for changes.");
      const target = input.kind === "add" ? input.managerId : input.personId;
      if (target !== person.id && !(target && isBelow(doc.data.people, target, person.id))) {
        throw new OrgError("You can only ask for changes to people below you.");
      }
      if (doc.requests.some((r) => r.status === "pending" && r.kind !== "add" && r.personId === input.personId && input.kind !== "add")) {
        throw new OrgError(`There is already an open request about ${input.personName}.`);
      }
      const request: ChangeRequest = { ...input, id: uid(), byId: person.id, byName: person.name, at: new Date().toISOString(), status: "pending" };
      dispatch(replaced({ ...doc, rev: doc.rev + 1, requests: [request, ...doc.requests] }));
      dispatch(notify({ text: "Request sent to your admins", tone: "success" }));
      return { ok: true };
    } catch (e) {
      if (!(e instanceof OrgError)) throw e;
      return { ok: false, error: e.message };
    }
  };
}

export function describeRequest(data: OrgData, r: ChangeRequest): string {
  const name = (id?: string | null) => (id ? (data.people[id]?.name ?? "someone who has left") : "nobody");
  const team = r.teamId && data.teams[r.teamId] ? ` in ${data.teams[r.teamId].name}` : "";
  if (r.kind === "add") return `Add ${r.personName} (${r.person?.title || "no title"}) under ${name(r.managerId)}${team}`;
  if (r.kind === "move") return `Move ${r.personName} to report to ${name(r.managerId)}${team}`;
  return `Remove ${r.personName} from the chart`;
}

export function decideRequest(id: string, status: "approved" | "declined" | "withdrawn", reply = ""): Thunk<Result> {
  return (dispatch, getState) => {
    const request = getState().organization.doc!.requests.find((r) => r.id === id);
    if (!request || request.status !== "pending") return { ok: false, error: "This request has already been handled." };
    const me = getState().organization.userId;
    const allowed = status === "withdrawn" ? request.byId === me : roleOf(getState().organization.doc!.data, me) === "admin";
    if (!allowed) return { ok: false, error: "Only an admin can decide on requests." };
    if (status === "approved") {
      const result = dispatch(change((d) => {
        if (request.kind === "add") {
          return addPerson(d, { ...request.person, managerId: request.managerId ?? null, teamIds: request.teamId && d.teams[request.teamId] ? [request.teamId] : [] });
        }
        if (!d.people[request.personId!]) throw new OrgError(`${request.personName} is no longer in the chart. Decline this request instead.`);
        if (request.kind === "move") return movePeople(d, [request.personId!], request.managerId ?? null, request.teamId);
        return removePerson(d, request.personId!, { mode: "reassign", toId: d.people[request.personId!].managerId });
      }, `Approved: ${describeRequest(getState().organization.doc!.data, request)}`, { detail: [`Requested by ${request.byName}`] }));
      if (!result.ok) return result;
    }
    const doc = getState().organization.doc!;
    const decidedBy = doc.data.people[me!]?.name;
    dispatch(replaced({ ...doc, rev: doc.rev + 1, requests: doc.requests.map((r) => (r.id === id ? { ...r, status, reply, decidedBy } : r)) }));
    if (status !== "approved") dispatch(notify({ text: `Request ${status}`, tone: "info" }));
    return { ok: true };
  };
}

export default organizationSlice.reducer;
