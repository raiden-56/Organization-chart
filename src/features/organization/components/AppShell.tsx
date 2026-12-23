import { useCallback, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { Alert, Badge, Box, Button, ButtonBase, IconButton, Menu, MenuItem, Popover, Snackbar, Typography } from "@mui/material";
import { ExpandMore, Menu as MenuIcon } from "@mui/icons-material";
import { useOrg } from "../hooks/useOrganization";
import { useAppSelector } from "../hooks/useRedux";
import { dismissNotice, undo, viewAs } from "../store/organizationSlice";
import { roleOf } from "../model/view";
import { DetailsPanel } from "./DetailsPanel";
import { DialogHost } from "./Dialogs";
import { DialogContext } from "./dialogContext";
import type { DialogRequest } from "./dialogContext";
import { PersonAvatar, PersonRow, Tag } from "./bits";
import { PersonPicker } from "./PersonPicker";
import { SearchBar } from "./SearchBar";

const ROLE = { admin: "Admin", manager: "Manager", employee: "Employee" };

function ViewAs() {
  const { data, index, me, role, dispatch } = useOrg();
  const navigate = useNavigate();
  const [at, setAt] = useState<HTMLElement | null>(null);
  if (!me) return null;
  const people = Object.values(data.people);
  const busiest = [...index.teamsOf].sort((a, b) => b[1].length - a[1].length).map(([id]) => data.people[id]).find((p) => p && roleOf(data, p.id) === "manager");
  const quick = [data.people[data.adminIds[0]], busiest, people.find((p) => p.status !== "open" && roleOf(data, p.id) === "employee")].filter((p) => p && p.id !== me.id);
  const choose = (id: string | null) => {
    if (!id) return;
    setAt(null);
    dispatch(viewAs(id));
    navigate("/organization");
  };
  return (
    <>
      <ButtonBase onClick={(e) => setAt(e.currentTarget)} aria-haspopup="dialog" aria-label={`Viewing as ${me.name}, ${ROLE[role]}. Change`} sx={{ gap: 1, px: 1, py: 0.5, borderRadius: 1, "&:hover": { bgcolor: "action.hover" } }}>
        <PersonAvatar data={data} person={me} size={32} />
        <Box sx={{ textAlign: "left", display: { xs: "none", lg: "block" } }}>
          <Typography variant="body2" noWrap sx={{ fontWeight: 600, lineHeight: 1.2, maxWidth: 140 }}>{me.name}</Typography>
          <Typography variant="caption" color="textSecondary" sx={{ lineHeight: 1.2 }}>{ROLE[role]}</Typography>
        </Box>
        <ExpandMore fontSize="small" />
      </ButtonBase>
      <Popover open={Boolean(at)} anchorEl={at} onClose={() => setAt(null)} anchorOrigin={{ vertical: "bottom", horizontal: "right" }} transformOrigin={{ vertical: "top", horizontal: "right" }}>
        <Box sx={{ width: 340, p: 2, display: "grid", gap: 1.5 }}>
          <Box>
            <Typography sx={{ fontWeight: 700 }}>View as</Typography>
            <Typography variant="body2" color="textSecondary">See the app the way someone else does. There is no sign-in yet, so anyone using this browser can switch.</Typography>
          </Box>
          <Box>{quick.map((p) => <PersonRow key={p!.id} data={data} person={p!} onClick={() => choose(p!.id)} action={<Tag>{ROLE[roleOf(data, p!.id)]}</Tag>} />)}</Box>
          <PersonPicker data={data} label="Someone else" value={null} onChange={choose} hide={(p) => p.status === "open"} />
        </Box>
      </Popover>
    </>
  );
}

export function AppShell() {
  const { data, doc, role, dispatch } = useOrg();
  const notice = useAppSelector((s) => s.organization.notice);
  const [dialog, setDialog] = useState<{ request: DialogRequest; n: number } | null>(null);
  const [menuAt, setMenuAt] = useState<HTMLElement | null>(null);
  const open = useCallback((request: DialogRequest) => setDialog((d) => ({ request, n: (d?.n ?? 0) + 1 })), []);
  const pending = doc.requests.filter((r) => r.status === "pending").length;

  const links = [
    { to: "/organization", label: "Chart" },
    { to: "/people", label: "People" },
    { to: "/teams", label: "Teams" },
    ...(role !== "employee" ? [{ to: "/my-teams", label: "My teams" }] : []),
    ...(role === "admin" ? [{ to: "/admin", label: "Admin" }] : []),
    { to: "/help", label: "Help" },
  ];
  const text = (l: (typeof links)[number]) => (l.to === "/admin" && pending ? <Badge badgeContent={pending} color="error" sx={{ "& .MuiBadge-badge": { right: -8 } }}>{l.label}</Badge> : l.label);

  return (
    <DialogContext.Provider value={open}>
      <Box sx={{ height: "100dvh", display: "flex", flexDirection: "column" }}>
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
          <ViewAs />
        </Box>
        <Box sx={{ flex: 1, minHeight: 0, display: "flex" }}>
          <Box component="main" sx={{ flex: 1, minWidth: 0 }}><Outlet context={{ dialogOpen: Boolean(dialog) }} /></Box>
          <DetailsPanel />
        </Box>
      </Box>
      <DialogHost key={`dialog-${dialog?.n}`} request={dialog?.request ?? null} onClose={() => setDialog(null)} />
      <Snackbar key={`notice-${notice?.key}`} sx={{ bottom: { xs: 100, sm: 84 } }} open={Boolean(notice?.text)} autoHideDuration={notice?.tone === "error" ? 9000 : 6000} anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        onClose={(_, reason) => { if (reason !== "clickaway") dispatch(dismissNotice()); }}>
        <Alert severity={notice?.tone ?? "info"} variant="filled" onClose={() => dispatch(dismissNotice())}
          action={notice?.undoId ? <Button color="inherit" size="small" onClick={() => dispatch(undo(notice.undoId!))}>Undo</Button> : undefined}>
          {notice?.text}
        </Alert>
      </Snackbar>
    </DialogContext.Provider>
  );
}
