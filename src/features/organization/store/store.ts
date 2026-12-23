import { configureStore } from "@reduxjs/toolkit";
import organizationReducer, { fetchOrganization, notify, rememberUser, replaced } from "./organizationSlice";
import { organizationApi } from "../api/organizationApi";

export const store = configureStore({
  reducer: { organization: organizationReducer },
  // The development-only checks walk the whole state on every action, which is slow for large organizations.
  middleware: (getDefault) => getDefault({ immutableCheck: false, serializableCheck: false }),
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

/** Save after every change, and pick up changes made in another tab. */
const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("org-chart");
let savedRev = -1;
let saving = false;

async function save() {
  if (saving) return;
  saving = true;
  try {
    for (;;) {
      const { doc, status } = store.getState().organization;
      if (status !== "ready" || !doc || doc.rev === savedRev) break;
      await organizationApi.save(doc);
      savedRev = doc.rev;
      channel?.postMessage(doc.rev);
    }
  } catch {
    savedRev = store.getState().organization.doc?.rev ?? savedRev;
    store.dispatch(notify({ text: "Your changes couldn't be saved in this browser. Export to Excel to keep them.", tone: "error" }));
  } finally {
    saving = false;
  }
}

store.subscribe(() => {
  const { doc, status, userId } = store.getState().organization;
  if (status !== "ready" || !doc) return;
  if (savedRev === -1) savedRev = doc.rev;
  rememberUser(userId);
  if (doc.rev !== savedRev) void save();
});

channel?.addEventListener("message", async (event) => {
  const current = store.getState().organization.doc;
  if (!current || event.data <= current.rev) return;
  const latest = await organizationApi.load();
  if (!latest || latest.rev <= (store.getState().organization.doc?.rev ?? 0)) return;
  savedRev = latest.rev;
  store.dispatch(replaced(latest));
  store.dispatch(notify({ text: "Updated with changes from another tab", tone: "info" }));
});

void store.dispatch(fetchOrganization());
