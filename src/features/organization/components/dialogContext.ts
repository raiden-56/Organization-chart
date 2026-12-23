import { createContext, useContext } from "react";

export type DialogRequest =
  | { type: "person"; id?: string; managerId?: string | null; teamId?: string | null }
  | { type: "move"; ids: string[]; managerId?: string | null; teamId?: string | null }
  | { type: "profile" }
  | { type: "remove"; id: string }
  | { type: "team"; id?: string; managerId?: string | null }
  | { type: "removeTeam"; id: string };

export const DialogContext = createContext<(request: DialogRequest) => void>(() => {});
export const useDialogs = () => useContext(DialogContext);
