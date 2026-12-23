import { useAppDispatch, useAppSelector } from "./useRedux";
import { indexOrg, roleOf } from "../model/view";

/** The loaded organization and who is looking at it. Only use below the loading screen. */
export function useOrg() {
  const dispatch = useAppDispatch();
  const doc = useAppSelector((s) => s.organization.doc)!;
  const userId = useAppSelector((s) => s.organization.userId);
  const { data } = doc;
  return {
    dispatch, doc, data,
    index: indexOrg(data),
    me: userId ? (data.people[userId] ?? null) : null,
    role: roleOf(data, userId),
  };
}
