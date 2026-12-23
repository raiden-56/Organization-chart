import type { Delta, OrgData, PlanSummary } from "../types/org";
import { ApiError } from "./backend";
import type { Backend, Entry, Listener, Loaded, OpenPlan, Ran } from "./backend";

/** Talks to the server in /server, which decides who someone is and what they may do. */
async function call<T>(path: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { method, ...(method !== "GET" && { headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}) }) });
  } catch {
    throw new ApiError("The server can't be reached. Check your connection and try again. Nothing was saved.", 0);
  }
  const data = await res.json().catch(() => null) as { error?: string } | null;
  if (!res.ok || data === null) {
    throw new ApiError(data?.error ?? "The server didn't answer properly. Try again in a moment.", res.status);
  }
  return data as T;
}

const inviteToken = () => /^#invite=([\w-]+)$/.exec(location.hash)?.[1];

export interface Account { id: string; lastLogin: string | null; hasPassword: 0 | 1 }
export interface AccessOverview {
  accounts: Account[];
  invites: { id: string; expires: number }[];
  activity: { at: string; event: string; who: string; byName: string; ip: string }[];
}
export interface InviteLink { id: string; name: string; email: string; link: string }
export interface SetupForm { code: string; company: string; name: string; title: string; email: string; password: string; sample: boolean }

/** Signing in and managing who can. Only used when there is a server. */
export const accounts = {
  session: () => call<{ setup: boolean; me: string | null; sso: string | null; hasPassword: boolean }>("/api/session"),
  setup: (form: SetupForm) => call("/api/setup", form),
  signIn: (email: string, password: string) => call("/api/sign-in", { email, password }),
  signOut: () => call("/api/sign-out", {}),
  changePassword: (current: string, next: string) => call("/api/password", { current, next }),
  lookAtInvite: (token: string) => call<{ name: string; email: string; company: string }>("/api/invite/look", { token }),
  acceptInvite: (token: string, password: string) => call("/api/invite/accept", { token, password }),
  overview: () => call<AccessOverview>("/api/access"),
  invite: (ids: string[]) => call<{ links: InviteLink[] }>("/api/access/invite", { ids }),
  remove: (id: string) => call("/api/access/remove", { id }),
};

export const serverBackend: Backend = {
  kind: "server",
  async entry(): Promise<Entry> {
    const s = await accounts.session();
    const token = inviteToken();
    if (s.setup) return { state: "setup" };
    if (token) return { state: "invite", token, sso: s.sso };
    return s.me ? { state: "ready" } : { state: "signIn", sso: s.sso };
  },
  async load(): Promise<Loaded> {
    const [org, session] = await Promise.all([call<Omit<Loaded, "userId">>("/api/org"), accounts.session()]);
    return { ...org, userId: session.me };
  },
  run: (_, command, planId) => call<Ran>("/api/commands", { command, planId }),
  startPlan: (_, name, note) => call<OpenPlan>("/api/plans", { name, note }),
  openPlan: (id) => call<OpenPlan>(`/api/plans/${id}`),
  renamePlan: (id, name, note) => call(`/api/plans/${id}/rename`, { name, note }),
  refreshPlan: (_, id, choices) => call<OpenPlan>(`/api/plans/${id}/refresh`, { choices }),
  publishPlan: (now, id, choices) => call<Ran>(`/api/plans/${id}/publish`, { choices, rev: now.live.rev }),
  deletePlan: (id) => call(`/api/plans/${id}`, {}, "DELETE"),
  at: (_, moment) => call<OrgData>(`/api/org/at?time=${encodeURIComponent(moment)}`),

  listen(to: Listener) {
    let source: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let offline: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let first = true;
    const parse = <T>(e: Event) => JSON.parse((e as MessageEvent<string>).data) as T;
    const lost = () => { offline ??= setTimeout(() => to.online(false), 4000); };
    const connect = () => {
      if (stopped) return;
      source?.close();
      source = new EventSource("/api/events");
      // Anything may have changed while the connection was down, so every new connection starts by checking.
      source.addEventListener("hello", (e) => {
        clearTimeout(offline);
        offline = undefined;
        to.online(true);
        to.reload(first ? parse<{ rev: number }>(e).rev : undefined);
        first = false;
      });
      source.addEventListener("change", (e) => to.change(parse<Delta>(e)));
      source.addEventListener("plans", (e) => { const m = parse<{ plans: PlanSummary[]; reloaded?: string }>(e); to.plans(m.plans, m.reloaded); });
      source.addEventListener("reload", () => to.reload());
      source.addEventListener("bye", () => void check());
      source.onerror = () => {
        lost();
        // The browser reconnects by itself unless the server turned it away.
        if (source?.readyState === EventSource.CLOSED) void check();
      };
    };
    const check = async () => {
      source?.close();
      clearTimeout(retry);
      if (stopped) return;
      const s = await accounts.session().catch(() => null);
      if (stopped) return;
      if (s && !s.me) return to.signedOut();
      retry = setTimeout(connect, 3000);
    };
    connect();
    return () => {
      stopped = true;
      source?.close();
      clearTimeout(retry);
      clearTimeout(offline);
    };
  },
};
