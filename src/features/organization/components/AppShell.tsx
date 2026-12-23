import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useSearchParams } from "react-router-dom";
import { Alert, Badge, Box, Button, IconButton, LinearProgress, Menu, MenuItem, Snackbar, Typography } from "@mui/material";
import { Menu as MenuIcon } from "@mui/icons-material";
import { useOrg } from "../hooks/useOrganization";
import { useAppSelector } from "../hooks/useRedux";
import { dismissNotice, notify, revealPerson, selectPerson, undo } from "../store/organizationSlice";
import { AccountMenu } from "./AccountMenu";
import { DetailsPanel } from "./DetailsPanel";
import { DialogContext } from "./dialogContext";
import type { DialogRequest } from "./dialogContext";
import { PlanBar } from "./PlanBar";
import { SearchBar } from "./SearchBar";

const loadDialogs = () => import("./Dialogs");
const DialogHost = lazy(() => loadDialogs().then((m) => ({ default: m.DialogHost })));

/** A link such as /organization?person=E12 opens on that person. */
function useSharedLink() {
  const { data, dispatch } = useOrg();
  const [params, setParams] = useSearchParams();
  const id = params.get("person");
  useEffect(() => {
    if (!id) return;
    if (data.people[id]) {
      dispatch(selectPerson(id));
      dispatch(revealPerson(id));
    } else dispatch(notify({ text: "The person in this link is no longer in the chart.", tone: "info" }));
    setParams((p) => { p.delete("person"); return p; }, { replace: true });
  }, [id, data, dispatch, setParams]);
}

export function AppShell() {
  const { data, live, role, view, dispatch } = useOrg();
  const { pathname } = useLocation();
  useSharedLink();
  const notice = useAppSelector((s) => s.organization.notice);
  const [dialog, setDialog] = useState<{ request: DialogRequest; n: number } | null>(null);
  const [menuAt, setMenuAt] = useState<HTMLElement | null>(null);
  const open = useCallback((request: DialogRequest) => setDialog((d) => ({ request, n: (d?.n ?? 0) + 1 })), []);
  // Ready before anyone needs one, without holding up the chart.
  useEffect(() => { const timer = setTimeout(() => void loadDialogs(), 1500); return () => clearTimeout(timer); }, []);
  const pending = live.requests.filter((r) => r.status === "pending").length;

  const links = [
    { to: "/organization", label: "Chart" },
    { to: "/people", label: "People" },
    { to: "/teams", label: "Teams" },
    ...(view === "live" && role !== "employee" ? [{ to: "/my-teams", label: "My teams" }] : []),
    ...(role !== "employee" ? [{ to: "/insights", label: "Insights" }] : []),
    ...(view === "live" && role === "admin" ? [{ to: "/admin", label: "Admin" }] : []),
    ...(view !== "live" ? [{ to: "/changes", label: view === "plan" ? "Plan changes" : "Changes since" }] : []),
    { to: "/help", label: "Help" },
  ];
  const text = (l: (typeof links)[number]) => (l.to === "/admin" && pending ? <Badge badgeContent={pending} color="error" sx={{ "& .MuiBadge-badge": { right: -8 } }}>{l.label}</Badge> : l.label);

  const title = links.find((l) => pathname.startsWith(l.to))?.label;
  useEffect(() => { document.title = title ? `${title}, ${data.company}` : data.company; }, [title, data.company]);

  return (
    <DialogContext.Provider value={open}>
      <Box sx={{ height: "100dvh", display: "flex", flexDirection: "column" }}>
        <Box component="a" href="#main" sx={{ position: "absolute", left: 8, top: -60, zIndex: 2000, p: 1.5, bgcolor: "background.paper", color: "primary.main", borderRadius: 1, boxShadow: 3, "&:focus": { top: 8 } }}>Skip to content</Box>
        <Box component="header" sx={{ display: "flex", alignItems: "center", gap: { xs: 1, md: 2 }, px: { xs: 1, md: 2.5 }, height: 60, borderBottom: 1, borderColor: "divider", bgcolor: "background.paper", flexShrink: 0 }}>
          <IconButton aria-label="Menu" onClick={(e) => setMenuAt(e.currentTarget)} sx={{ display: { md: "none" } }}><MenuIcon /></IconButton>
          <Menu anchorEl={menuAt} open={Boolean(menuAt)} onClose={() => setMenuAt(null)}>
            {links.map((l) => <MenuItem key={l.to} component={NavLink} to={l.to} onClick={() => setMenuAt(null)}>{text(l)}</MenuItem>)}
          </Menu>
          <Typography noWrap sx={{ fontWeight: 700, fontSize: 17, maxWidth: 220, display: { xs: "none", sm: "block" } }}>{data.company}</Typography>
          <Box component="nav" aria-label="Main" sx={{ display: { xs: "none", md: "flex" }, alignSelf: "stretch", "& a": { display: "flex", alignItems: "center", px: 1.5, color: "text.secondary", textDecoration: "none", fontWeight: 600, fontSize: 14, borderBottom: "2px solid transparent", whiteSpace: "nowrap", "&:hover": { color: "text.primary" }, "&.active": { color: "primary.main", borderColor: "primary.main" } } }}>
            {links.map((l) => <NavLink key={l.to} to={l.to}>{text(l)}</NavLink>)}
          </Box>
          <Box sx={{ flex: 1, display: "flex", justifyContent: "flex-end", minWidth: 0 }}><SearchBar /></Box>
          <AccountMenu />
        </Box>
        <PlanBar />
        <Box sx={{ flex: 1, minHeight: 0, display: "flex" }}>
          <Box component="main" id="main" tabIndex={-1} sx={{ flex: 1, minWidth: 0, outline: "none" }}><Suspense fallback={<LinearProgress aria-label="Loading" />}><Outlet context={{ dialogOpen: Boolean(dialog) }} /></Suspense></Box>
          <DetailsPanel />
        </Box>
      </Box>
      {dialog && <Suspense fallback={null}><DialogHost key={`dialog-${dialog.n}`} request={dialog.request} onClose={() => setDialog(null)} /></Suspense>}
      <Snackbar key={`notice-${notice?.key}`} sx={{ bottom: { xs: 100, sm: 118 } }} open={Boolean(notice?.text)} autoHideDuration={notice?.tone === "error" ? 9000 : 6000} anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        onClose={(_, reason) => { if (reason !== "clickaway") dispatch(dismissNotice()); }}>
        <Alert severity={notice?.tone ?? "info"} variant="filled" onClose={() => dispatch(dismissNotice())}
          action={notice?.undoId ? <Button color="inherit" size="small" onClick={() => { dispatch(dismissNotice()); void dispatch(undo(notice.undoId!)); }}>Undo</Button> : undefined}>
          {notice?.text}
        </Alert>
      </Snackbar>
    </DialogContext.Provider>
  );
}
