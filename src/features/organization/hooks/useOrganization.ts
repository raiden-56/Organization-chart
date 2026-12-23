import { shallowEqual } from "react-redux";
import { useAppDispatch, useAppSelector } from "./useRedux";
import { backend } from "../api";
import { indexOrg, roleOf } from "../model/view";
import type { Role } from "../types/org";

/** The organization on screen and who is looking at it. Only use below the loading screen. */
export function useOrg() {
  const dispatch = useAppDispatch();
  const s = useAppSelector(({ organization: o }) => ({ doc: o.doc!, live: o.live!, userId: o.userId, plan: o.plan, past: o.past }), shallowEqual);
  const { data } = s.doc;
  const liveRole = roleOf(s.live.data, s.userId);
  // Planning is for admins, whatever happens to them in the plan. The past can only be looked at.
  const role: Role = s.past ? "employee" : s.plan ? "admin" : liveRole;
  return {
    dispatch, doc: s.doc, live: s.live, data, plan: s.plan, past: s.past, liveRole, role,
    view: s.past ? "past" as const : s.plan ? "plan" as const : "live" as const,
    server: backend.kind === "server",
    index: indexOrg(data),
    me: s.userId ? (data.people[s.userId] ?? null) : null,
    userId: s.userId,
  };
}
