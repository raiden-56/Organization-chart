import type { Delta, OrgData, OrgDocument, PlanSummary } from "../types/org";
import type { Command } from "../model/commands";
import type { Side } from "../model/plan";

export interface Loaded { doc: OrgDocument; userId: string | null; plans: PlanSummary[]; since: string | null }
export interface OpenPlan { summary: PlanSummary; base: OrgData; doc: OrgDocument }

/** What a command led to: a whole new document (this browser) or only what changed (a server). Neither when nothing did. */
export interface Ran { doc?: OrgDocument; delta?: Delta | null; text: string; tone: "success" | "info"; undoId?: string; personId?: string }

export type Entry = { state: "ready" } | { state: "setup" } | { state: "signIn"; sso: string | null } | { state: "invite"; token: string; sso: string | null };

/** The parts of the store a backend may need. */
export interface Current { live: OrgDocument; userId: string | null; plan: OpenPlan | null }

export interface Listener {
  change(delta: Delta): void;
  replaced(loaded: Pick<Loaded, "doc" | "plans">): void;
  plans(plans: PlanSummary[], reloaded?: string): void;
  /** Fetch everything again, unless the version named is the one already here. */
  reload(rev?: number): void;
  signedOut(): void;
  online(yes: boolean): void;
}

/** Where the organization is kept. The rest of the app doesn't know which one is in use. */
export interface Backend {
  kind: "browser" | "server";
  entry(): Promise<Entry>;
  load(): Promise<Loaded>;
  run(now: Current, command: Command, planId: string | null): Promise<Ran>;
  startPlan(now: Current, name: string, note: string): Promise<OpenPlan>;
  openPlan(id: string): Promise<OpenPlan>;
  renamePlan(id: string, name: string, note: string): Promise<void>;
  refreshPlan(now: Current, id: string, choices: Record<string, Side>): Promise<OpenPlan>;
  publishPlan(now: Current, id: string, choices: Record<string, Side>): Promise<Ran>;
  deletePlan(id: string): Promise<void>;
  /** The chart at a moment in the past, or null when that isn't known. */
  at(now: Current, moment: string): Promise<OrgData | null>;
  /** This browser only: swap in a different organization. */
  startOver?(doc: OrgDocument): Promise<void>;
  listen(to: Listener): () => void;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
