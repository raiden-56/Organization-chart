import { createAsyncThunk, createSlice } from "@reduxjs/toolkit";
import type { PayloadAction } from "@reduxjs/toolkit";
import type { Delta, OrgData, OrgDocument, PlanSummary, Result } from "../types/org";
import { backend } from "../api";
import { ApiError } from "../api/backend";
import type { Current, Entry, Loaded, OpenPlan, Ran } from "../api/backend";
import type { Command } from "../model/commands";
import { applyPatch, isBelow, OrgError } from "../model/ops";
import type { Side } from "../model/plan";
import { indexOrg } from "../model/view";
import { expandTo, teamKey } from "../model/layout";
import type { AppDispatch, RootState } from "./store";

export interface Notice {
  key: number;
  text: string;
  tone: "success" | "error" | "info";
  undoId?: string;
}

export interface OrganizationState {
  status: "loading" | "ready" | "error" | "entry";
  error: string | null;
  /** What to show instead of the chart: setting up, signing in or choosing a password. */
  entry: Entry | null;
  /** The real organization. */
  live: OrgDocument | null;
  /** The plan being worked on, if any. */
  plan: OpenPlan | null;
  /** A moment being looked back at, if any. */
  past: { at: string; data: OrgData } | null;
  /** Whichever of the three is on screen. Follows from them; never set directly. */
  doc: OrgDocument | null;
  plans: PlanSummary[];
  /** The first recorded change: how far back it is possible to look. */
  since: string | null;
  online: boolean;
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
  status: "loading", error: null, entry: null, live: null, plan: null, past: null, doc: null, plans: [], since: null, online: true,
  userId: null, selectedId: null, selectedTeamId: null, reveal: null, focusId: null, expanded: {}, byTeam: true, notice: null,
};

/** Opens the app: signing in when that is needed, the organization otherwise. */
export const start = createAsyncThunk("organization/start", async (): Promise<{ entry: Entry } | { loaded: Loaded }> => {
  const entry = await backend.entry();
  return entry.state === "ready" ? { loaded: await backend.load() } : { entry };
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

/** Works out what is on screen, and drops references to people and teams that aren't in it. */
function settle(state: OrganizationState) {
  if (!state.live) return;
  state.doc = state.past ? { rev: state.live.rev, data: state.past.data, requests: [], history: [] } : (state.plan?.doc ?? state.live);
  const { people, teams } = state.doc.data;
  if (state.selectedId && !people[state.selectedId]) state.selectedId = null;
  if (state.selectedTeamId && !teams[state.selectedTeamId]) state.selectedTeamId = null;
  if (state.focusId && !people[state.focusId]) state.focusId = null;
  // Without a server anyone may act as anyone, so there is always somebody to be.
  if (backend.kind === "browser" && (!state.userId || !state.live.data.people[state.userId])) state.userId = state.live.data.adminIds[0] ?? null;
}

/** The document after a change, or null when something in between was missed. */
export function applyDelta(doc: OrgDocument, d: Delta): OrgDocument | null {
  if (doc.rev >= d.rev) return doc;
  if (doc.rev !== d.from) return null;
  const history = [...d.history, ...doc.history].slice(0, 300);
  return {
    rev: d.rev, data: applyPatch(doc.data, d.after), requests: d.requests ?? doc.requests,
    history: d.undone ? history.map((h) => (h.id === d.undone ? { ...h, undone: true } : h)) : history,
  };
}

const organizationSlice = createSlice({
  name: "organization",
  initialState,
  reducers: {
    /** New versions of what is held here; anything left out stays as it is. */
    received(state, { payload }: PayloadAction<{ live?: OrgDocument; plan?: OpenPlan | null; past?: OrganizationState["past"]; plans?: PlanSummary[]; since?: string | null; userId?: string | null }>) {
      Object.assign(state, payload);
      if (state.live && !state.since && state.live.history.length) state.since = state.live.history.at(-1)!.at;
      settle(state);
    },
    leftForEntry(state, action: PayloadAction<Entry>) {
      return { ...initialState, status: "entry", entry: action.payload, notice: state.notice };
    },
    setOnline(state, action: PayloadAction<boolean>) {
      state.online = action.payload;
    },
    notify(state, action: PayloadAction<Omit<Notice, "key">>) {
      state.notice = { ...action.payload, key: (state.notice?.key ?? 0) + 1 };
    },
    dismissNotice(state) {
      if (state.notice) state.notice.text = "";
    },
    viewAs(state, action: PayloadAction<string>) {
      if (backend.kind === "browser") state.userId = action.payload;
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
      .addCase(start.pending, (state) => {
        state.status = "loading";
        state.error = null;
      })
      .addCase(start.fulfilled, (state, { payload }) => {
        if ("entry" in payload) {
          state.status = "entry";
          state.entry = payload.entry;
          return;
        }
        const { doc, ...rest } = payload.loaded;
        Object.assign(state, rest, { status: "ready", entry: null, live: doc, plan: null, past: null, expanded: expandTo(doc.data, null, 1) });
        settle(state);
      })
      .addCase(start.rejected, (state, action) => {
        state.status = "error";
        state.error = action.error.message ?? "The organization could not be opened.";
      });
  },
});

export const {
  received, leftForEntry, setOnline, notify, dismissNotice, viewAs, selectPerson, selectTeam, revealPerson,
  focusOn, toggleExpand, setExpanded, setByTeam,
} = organizationSlice.actions;

type Thunk<T> = (dispatch: AppDispatch, getState: () => RootState) => T;

const current = (s: OrganizationState): Current => ({ live: s.live!, userId: s.userId, plan: s.plan });

/** Turns anything that can go wrong into a message, and goes to the sign-in page when a session has ended. */
function failed(dispatch: AppDispatch, e: unknown): { ok: false; error: string } {
  if (e instanceof ApiError && e.status === 401) {
    void dispatch(signedOut());
    return { ok: false, error: e.message };
  }
  if (e instanceof OrgError || e instanceof ApiError) return { ok: false, error: e.message };
  console.error(e);
  return { ok: false, error: "This couldn't be saved. If it keeps happening, download an Excel copy and reload the page." };
}

export function signedOut(): Thunk<Promise<void>> {
  return async (dispatch) => {
    const entry = await backend.entry().catch((): Entry => ({ state: "signIn", sso: null }));
    if (entry.state !== "ready") dispatch(leftForEntry(entry));
    else void dispatch(start());
  };
}

/** Fetches everything again without disturbing what is open. Does nothing visible when it was up to date. */
export function reload(): Thunk<Promise<void>> {
  return async (dispatch, getState) => {
    try {
      const { doc, ...rest } = await backend.load();
      const s = getState().organization;
      if (s.status !== "ready") return;
      dispatch(received({ ...rest, ...(doc.rev !== s.live?.rev || rest.userId !== s.userId || doc.history.length !== s.live.history.length ? { live: doc } : {}) }));
      if (s.plan) await dispatch(openPlan(s.plan.summary.id, true));
    } catch (e) {
      failed(dispatch, e);
    }
  };
}

/** Takes in a change made here or by someone else. */
export function takeDelta(delta: Delta): Thunk<void> {
  return (dispatch, getState) => {
    const s = getState().organization;
    if (delta.planId) {
      if (s.plan?.summary.id !== delta.planId) return;
      const doc = applyDelta(s.plan.doc, delta);
      if (doc) dispatch(received({ plan: { ...s.plan, doc } }));
      else void dispatch(openPlan(delta.planId, true));
      return;
    }
    const live = s.live && applyDelta(s.live, delta);
    if (live) dispatch(received({ live }));
    else void dispatch(reload());
  };
}

function take(dispatch: AppDispatch, getState: () => RootState, ran: Ran, planId: string | null, quiet?: boolean) {
  if (ran.delta) dispatch(takeDelta(ran.delta));
  else if (ran.doc) {
    const { plan } = getState().organization;
    if (!planId) dispatch(received({ live: ran.doc }));
    else if (plan) dispatch(received({ plan: { ...plan, doc: ran.doc } }));
  }
  if (ran.text && !quiet) dispatch(notify({ text: ran.text, tone: ran.tone, undoId: ran.undoId }));
}

interface RunOptions {
  /** Show whoever the change was about in the chart afterwards. */
  reveal?: boolean;
  /** For buttons with nowhere of their own to show a problem. */
  tellErrors?: boolean;
  quiet?: boolean;
}

/** The single way anything is edited. In a plan, only the plan changes. */
export function run(command: Command, { reveal, tellErrors, quiet }: RunOptions = {}): Thunk<Promise<Result>> {
  return async (dispatch, getState) => {
    const s = getState().organization;
    try {
      if (s.past) throw new OrgError("You are looking at the past, which can't be changed.");
      const planId = s.plan?.summary.id ?? null;
      const ran = await backend.run(current(s), command, planId);
      take(dispatch, getState, ran, planId, quiet);
      if (reveal && ran.personId) dispatch(revealPerson(ran.personId));
      return { ok: true };
    } catch (e) {
      const result = failed(dispatch, e);
      if (tellErrors) dispatch(notify({ text: result.error, tone: "error" }));
      return result;
    }
  };
}

export const undo = (id: string) => run({ type: "undo", id }, { tellErrors: true });

async function attempt(dispatch: AppDispatch, work: () => Promise<void>): Promise<Result> {
  try {
    await work();
    return { ok: true };
  } catch (e) {
    return failed(dispatch, e);
  }
}

const back = { past: null } as const;

export const startPlan = (name: string, note: string): Thunk<Promise<Result>> => (dispatch, getState) => attempt(dispatch, async () => {
  const plan = await backend.startPlan(current(getState().organization), name, note);
  const { plans } = getState().organization;
  dispatch(received({ ...back, plan, plans: [plan.summary, ...plans.filter((p) => p.id !== plan.summary.id)] }));
});

export const openPlan = (id: string, again = false): Thunk<Promise<Result>> => (dispatch) => attempt(dispatch, async () => {
  try {
    dispatch(received({ ...(!again && back), plan: await backend.openPlan(id) }));
  } catch (e) {
    if (again && !(e instanceof ApiError && (e.status === 0 || e.status === 401))) {
      dispatch(received({ plan: null }));
      dispatch(notify({ text: "This plan was published or deleted, so you are back in the live chart.", tone: "info" }));
      return;
    }
    throw e;
  }
});

export const leavePlan = (): Thunk<void> => (dispatch) => { dispatch(received({ plan: null })); };

export const renamePlan = (id: string, name: string, note: string): Thunk<Promise<Result>> => (dispatch, getState) => attempt(dispatch, async () => {
  if (!name.trim()) throw new OrgError("Give the plan a name.");
  await backend.renamePlan(id, name, note);
  const { plan, plans } = getState().organization;
  const named = (p: PlanSummary) => (p.id === id ? { ...p, name: name.trim(), note: note.trim() } : p);
  dispatch(received({ plans: plans.map(named), ...(plan && { plan: { ...plan, summary: named(plan.summary) } }) }));
});

export const refreshPlan = (id: string, choices: Record<string, Side>): Thunk<Promise<Result>> => (dispatch, getState) => attempt(dispatch, async () => {
  const plan = await backend.refreshPlan(current(getState().organization), id, choices);
  dispatch(received({ plan }));
  dispatch(notify({ text: "The plan now includes the latest changes", tone: "success" }));
});

export const publishPlan = (id: string, choices: Record<string, Side>): Thunk<Promise<Result>> => (dispatch, getState) => attempt(dispatch, async () => {
  const ran = await backend.publishPlan(current(getState().organization), id, choices);
  dispatch(received({ plan: null, plans: getState().organization.plans.filter((p) => p.id !== id) }));
  take(dispatch, getState, ran, null);
});

export const deletePlan = (id: string): Thunk<Promise<Result>> => (dispatch, getState) => attempt(dispatch, async () => {
  await backend.deletePlan(id);
  const { plan, plans } = getState().organization;
  dispatch(received({ plans: plans.filter((p) => p.id !== id), ...(plan?.summary.id === id && { plan: null }) }));
  dispatch(notify({ text: "Plan deleted", tone: "info" }));
});

/** Shows the chart as it was at a moment, or returns to today. */
export const lookBack = (moment: string | null): Thunk<Promise<Result>> => (dispatch, getState) => attempt(dispatch, async () => {
  if (!moment) { dispatch(received(back)); return; }
  const data = await backend.at(current(getState().organization), moment);
  if (!data) throw new OrgError("The history doesn't go back that far.");
  dispatch(received({ past: { at: moment, data }, plan: null }));
});

/** Swap in a whole different organization. Only without a server, where the data is just this person's. */
export const startOver = (data: OrgData, text: string): Thunk<Promise<Result>> => (dispatch, getState) => attempt(dispatch, async () => {
  const live: OrgDocument = { rev: getState().organization.live!.rev + 1, data, requests: [], history: [] };
  await backend.startOver!(live);
  dispatch(received({ live, plan: null, past: null, plans: [], since: null, userId: data.adminIds[0] }));
  dispatch(focusOn(null));
  dispatch(selectPerson(null));
  dispatch(setExpanded(expandTo(data, null, 1)));
  dispatch(notify({ text, tone: "success" }));
});

export default organizationSlice.reducer;
