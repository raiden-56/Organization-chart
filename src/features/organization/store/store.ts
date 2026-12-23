import { configureStore } from "@reduxjs/toolkit";
import { backend } from "../api";
import { rememberUser } from "../api/browserBackend";
import organizationReducer, { notify, openPlan, received, reload, setOnline, signedOut, start, takeDelta } from "./organizationSlice";

export const store = configureStore({
  reducer: { organization: organizationReducer },
  // The development-only checks walk the whole state on every action, which is slow for large organizations.
  middleware: (getDefault) => getDefault({ immutableCheck: false, serializableCheck: false }),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

/** Follow changes made by other people or in another tab for as long as the organization is open. */
let stop: (() => void) | null = null;
store.subscribe(() => {
  const { status, userId } = store.getState().organization;
  if (backend.kind === "browser" && status === "ready") rememberUser(userId);
  if (status === "ready" && !stop) {
    stop = backend.listen({
      change: (delta) => store.dispatch(takeDelta(delta)),
      replaced: ({ doc, plans }) => {
        const s = store.getState().organization;
        store.dispatch(received({ plans, ...(doc.rev !== s.live?.rev && { live: doc }) }));
        if (s.plan) void store.dispatch(openPlan(s.plan.summary.id, true));
        if (doc.rev !== s.live?.rev) store.dispatch(notify({ text: "Updated with changes from another tab", tone: "info" }));
      },
      plans: (plans, reloaded) => {
        const { plan } = store.getState().organization;
        store.dispatch(received({ plans }));
        if (plan && (reloaded === plan.summary.id || !plans.some((p) => p.id === plan.summary.id))) void store.dispatch(openPlan(plan.summary.id, true));
      },
      reload: (rev) => { if (rev === undefined || rev !== store.getState().organization.live?.rev) void store.dispatch(reload()); },
      signedOut: () => void store.dispatch(signedOut()),
      online: (yes) => { if (store.getState().organization.online !== yes) store.dispatch(setOnline(yes)); },
    });
  } else if (status === "entry" && stop) {
    stop();
    stop = null;
  }
});

void store.dispatch(start());
