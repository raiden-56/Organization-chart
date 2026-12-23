import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Box, Button, Divider, Drawer, IconButton, Link, ListItemIcon, Menu, MenuItem, Tab, Tabs, Typography, useMediaQuery, useTheme } from "@mui/material";
import { AccountTreeOutlined, Close, LinkOutlined, DeleteOutlined, DriveFileMoveOutlined, EditOutlined, FilterCenterFocus, MoreVert, PersonAddOutlined } from "@mui/icons-material";
import { useOrg } from "../hooks/useOrganization";
import { focusOn, notify, revealPerson, selectPerson, selectTeam } from "../store/organizationSlice";
import { chainTo, colorOf, departmentInk, groupReports } from "../model/view";
import { isBelow } from "../model/ops";
import { useAppSelector } from "../hooks/useRedux";
import { PersonAvatar, PersonRow, Tag } from "./bits";
import { plural } from "../utils/text";
import { day } from "../utils/time";
import { useDialogs } from "./dialogContext";

const LIST_LIMIT = 50;

interface Action {
  label: string;
  icon: ReactNode;
  run: () => void;
  danger?: boolean;
}

/** The first few actions as buttons, the rest behind one menu, always on a single line. */
function Actions({ actions, inline }: { actions: Action[]; inline: number }) {
  const [at, setAt] = useState<HTMLElement | null>(null);
  const shown = actions.slice(0, inline);
  const rest = actions.slice(inline);
  if (!actions.length) return null;
  return (
    <Box sx={{ display: "flex", gap: 0.75, alignItems: "center" }}>
      {shown.map((a) => <Button key={a.label} size="small" variant="outlined" color={a.danger ? "error" : "primary"} startIcon={a.icon} onClick={a.run} sx={{ whiteSpace: "nowrap" }}>{a.label}</Button>)}
      {rest.length > 0 && (
        <>
          <IconButton size="small" aria-label="More actions" aria-haspopup="menu" onClick={(e) => setAt(e.currentTarget)} sx={{ ml: "auto" }}><MoreVert /></IconButton>
          <Menu anchorEl={at} open={Boolean(at)} onClose={() => setAt(null)}>
            {rest.map((a) => (
              <MenuItem key={a.label} onClick={() => { setAt(null); a.run(); }} sx={{ color: a.danger ? "error.main" : undefined }}>
                <ListItemIcon sx={{ color: a.danger ? "error.main" : undefined }}>{a.icon}</ListItemIcon>{a.label}
              </MenuItem>
            ))}
          </Menu>
        </>
      )}
    </Box>
  );
}

/** Header, actions and tabs stay in place; only `children` scrolls. */
function Frame({ header, tabs, scrollKey, children }: { header: ReactNode; tabs?: ReactNode; scrollKey: string; children: ReactNode }) {
  return (
    <>
      <Box sx={{ flexShrink: 0, borderBottom: 1, borderColor: "divider" }}>
        <Box sx={{ p: 2, pb: tabs ? 1 : 2, display: "grid", gap: 1.5 }}>{header}</Box>
        {tabs}
      </Box>
      <Box key={scrollKey} tabIndex={0} role="region" aria-label="Details content" sx={{ flex: 1, minHeight: 0, overflow: "auto", px: 2, pb: 2, "&:focus-visible": { outline: "2px solid var(--mui-palette-primary-main)", outlineOffset: -2 } }}>{children}</Box>
    </>
  );
}

/** The heading sticks while its own list scrolls past, so it's always clear which team is shown. */
function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <Box component="section" sx={{ pt: 1 }}>
      <Box sx={{ position: "sticky", top: 0, zIndex: 1, bgcolor: "background.paper", display: "flex", alignItems: "center", justifyContent: "space-between", py: 0.5, minHeight: 40 }}>
        <Typography variant="body2" component="h3" sx={{ fontWeight: 700 }}>{title}</Typography>
        {action}
      </Box>
      {children}
    </Box>
  );
}

const clamp = { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", overflowWrap: "anywhere" };

type PersonTab = "about" | "people";

function PersonDetails({ id, tab, setTab }: { id: string; tab: PersonTab; setTab: (t: PersonTab) => void }) {
  const { data, index, me, role, view, dispatch } = useOrg();
  const ask = useDialogs();
  const navigate = useNavigate();
  const person = data.people[id];
  const open = (p: { id: string }) => { dispatch(selectPerson(p.id)); dispatch(revealPerson(p.id)); };
  const manager = person.managerId ? data.people[person.managerId] : undefined;
  const above = chainTo(data, id).slice(0, -2);
  const { groups, rest } = groupReports(data, id);
  const reports = index.reports.get(id)?.length ?? 0;
  const total = index.headcount.get(id) ?? 0;
  const admin = role === "admin";
  const mine = !admin && Boolean(me) && isBelow(data.people, id, me!.id);
  const self = !admin && me?.id === id && role === "manager";
  const memberOf = person.teamIds.flatMap((t) => data.teams[t] ?? []);

  const inTeams = new Set([...groups.flatMap((g) => [...g.direct, ...g.others]), ...rest].map((p) => p.id)).size;
  const hasPeople = groups.length > 0 || rest.length > 0;
  const current = hasPeople ? tab : "about";

  const edits: Action[] = [
    ...(!admin && view === "live" && me?.id === id ? [{ label: "Edit profile", icon: <EditOutlined fontSize="small" />, run: () => ask({ type: "profile" }) }] : []),
    ...(admin ? [{ label: "Edit", icon: <EditOutlined fontSize="small" />, run: () => ask({ type: "person", id }) }] : []),
    ...(admin || mine ? [{ label: admin ? "Move" : "Ask to move", icon: <DriveFileMoveOutlined fontSize="small" />, run: () => ask({ type: "move", ids: [id] }) }] : []),
    ...(admin || mine || self ? [{ label: admin ? "Add report" : "Ask to add report", icon: <PersonAddOutlined fontSize="small" />, run: () => ask({ type: "person", managerId: id }) }] : []),
  ];
  const actions: Action[] = [
    ...edits,
    ...(total > 0 ? [{ label: "Show only their group", icon: <FilterCenterFocus fontSize="small" />, run: () => { dispatch(focusOn(id)); navigate("/organization"); } }] : []),
    { label: "Find in chart", icon: <AccountTreeOutlined fontSize="small" />, run: () => { dispatch(revealPerson(id)); navigate("/organization"); } },
    ...(view === "live" ? [{ label: "Copy link", icon: <LinkOutlined fontSize="small" />, run: () => {
      navigator.clipboard.writeText(`${location.origin}/organization?person=${encodeURIComponent(id)}`).then(
        () => dispatch(notify({ text: "Link copied", tone: "success" })), () => dispatch(notify({ text: "Your browser didn't allow copying.", tone: "error" })));
    } }] : []),
    ...(admin || mine ? [{ label: admin ? "Remove" : "Ask to remove", icon: <DeleteOutlined fontSize="small" />, danger: true, run: () => ask({ type: "remove", id }) }] : []),
  ];

  const header = (
    <>
      <Box sx={{ display: "flex", gap: 1.5, alignItems: "center", pr: 5 }}>
        <PersonAvatar data={data} person={person} size={48} />
        <Box sx={{ minWidth: 0 }}>
          <Typography component="h2" tabIndex={-1} title={person.name} sx={{ fontSize: 18, fontWeight: 700, lineHeight: 1.25, ...clamp }}>{person.name}</Typography>
          <Typography variant="body2" color="textSecondary" noWrap title={person.title}>{person.title || "No job title"}</Typography>
          <Typography variant="body2" noWrap sx={{ color: departmentInk(colorOf(data, person.department)), fontWeight: 600 }}>{person.department || "No department"}</Typography>
        </Box>
      </Box>
      {(data.adminIds.includes(id) || groups.length > 1 || person.status !== "active") && (
        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
          {data.adminIds.includes(id) && <Tag tone="blue">Admin</Tag>}
          {groups.length > 1 && <Tag tone="blue">Manages {groups.length} teams</Tag>}
          {person.status === "leave" && <Tag tone="amber">On leave</Tag>}
          {person.status === "open" && <Tag tone="amber">Open position</Tag>}
        </Box>
      )}
      <Actions actions={actions} inline={admin ? 3 : 2} />
    </>
  );
  const tabs = hasPeople && (
    <Tabs value={current} onChange={(_, t) => setTab(t)} variant="fullWidth" sx={{ minHeight: 40, "& .MuiTab-root": { minHeight: 40, py: 0 } }}>
      <Tab value="about" label="About" />
      <Tab value="people" label={groups.length > 1 ? `Teams (${groups.length})` : `Team (${inTeams})`} />
    </Tabs>
  );

  const about = (
    <>
      <Box component="dl" sx={{ m: 0, pt: 2, pb: 1, display: "grid", gridTemplateColumns: "96px 1fr", rowGap: 0.75, fontSize: 14, "& dt": { color: "text.secondary" }, "& dd": { m: 0, overflowWrap: "anywhere" } }}>
        <dt>Email</dt><dd>{person.email ? <Link href={`mailto:${person.email}`}>{person.email}</Link> : "Not added"}</dd>
        {person.phone && <><dt>Phone</dt><dd><Link href={`tel:${person.phone.replace(/[^+\d]/g, "")}`}>{person.phone}</Link></dd></>}
        <dt>Location</dt><dd>{person.location || "Not added"}</dd>
        <dt>Employee ID</dt><dd>{person.id}</dd>
        {person.startDate && <><dt>Started</dt><dd>{day(person.startDate)}</dd></>}
        {reports > 0 && <><dt>Reports</dt><dd>{reports} direct, {total} in total</dd></>}
      </Box>
      {person.about && <Typography variant="body2" sx={{ pb: 2, whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{person.about}</Typography>}
      <Divider />

      <Section title="Reports to">
        {manager ? <PersonRow data={data} person={manager} onClick={() => open(manager)} /> : <Typography variant="body2" color="textSecondary">Nobody. This is the top of the chart.</Typography>}
        {above.length > 0 && (
          <Typography variant="caption" color="textSecondary" component="p" sx={{ mt: 0.5 }}>
            Then {above.reverse().map((p, i) => <span key={p.id}>{i > 0 && ", "}<Link component="button" variant="caption" onClick={() => open(p)}>{p.name}</Link></span>)}
          </Typography>
        )}
      </Section>

      {person.dottedIds.length > 0 && (
        <Section title="Dotted line to">
          {person.dottedIds.flatMap((d) => data.people[d] ?? []).map((p) => <PersonRow key={p.id} data={data} person={p} onClick={() => open(p)} />)}
        </Section>
      )}

      {memberOf.length > 0 && (
        <Section title={memberOf.length > 1 ? `Member of ${memberOf.length} teams` : "Team"}>
          {memberOf.map((t) => (
            <Typography key={t.id} variant="body2" sx={{ py: 0.25 }}>
              <Link component="button" variant="body2" onClick={() => dispatch(selectTeam(t.id))} sx={{ fontWeight: 600 }}>{t.name}</Link>
              <Box component="span" sx={{ color: "text.secondary" }}>, run by {t.managerId ? data.people[t.managerId]?.name : "nobody yet"}</Box>
            </Typography>
          ))}
        </Section>
      )}

    </>
  );

  const people = (
    <>
      {groups.map(({ team, direct, others }) => (
        <Section key={team.id} title={`${team.name} (${direct.length + others.length})`} action={<Button size="small" onClick={() => dispatch(selectTeam(team.id))}>Open team</Button>}>
          {[...direct, ...others].slice(0, LIST_LIMIT).map((p) => (
            <PersonRow key={p.id} data={data} person={p} onClick={() => open(p)}
              note={p.managerId === id ? undefined : `Reports to ${p.managerId ? data.people[p.managerId]?.name : "nobody"}`} />
          ))}
          {direct.length + others.length === 0 && <Typography variant="body2" color="textSecondary">Nobody in this team yet.</Typography>}
        </Section>
      ))}

      {rest.length > 0 && (
        <Section title={groups.length ? "Direct reports not in a team" : "Direct reports"}>
          {rest.slice(0, LIST_LIMIT).map((p) => <PersonRow key={p.id} data={data} person={p} onClick={() => open(p)} />)}
          {rest.length > LIST_LIMIT && <Typography variant="caption" color="textSecondary">And {rest.length - LIST_LIMIT} more</Typography>}
        </Section>
      )}
    </>
  );
  return <Frame header={header} tabs={tabs} scrollKey={`${id}-${current}`}>{current === "people" ? people : about}</Frame>;
}

function TeamDetails({ id }: { id: string }) {
  const { data, index, me, role, dispatch } = useOrg();
  const ask = useDialogs();
  const team = data.teams[id];
  const open = (p: { id: string }) => { dispatch(selectPerson(p.id)); dispatch(revealPerson(p.id)); };
  const manager = team.managerId ? data.people[team.managerId] : undefined;
  const members = index.members.get(id) ?? [];
  const siblings = (manager ? index.teamsOf.get(manager.id) ?? [] : []).filter((t) => t.id !== id);
  const canEdit = role === "admin" || (manager && manager.id === me?.id);
  const header = (
    <>
      <Box sx={{ pr: 5 }}>
        <Typography component="h2" tabIndex={-1} title={team.name} sx={{ fontSize: 18, fontWeight: 700, lineHeight: 1.25, ...clamp }}>{team.name}</Typography>
        <Typography variant="body2" color="textSecondary" sx={clamp}>{team.description || "Team"}</Typography>
      </Box>
      {canEdit && <Actions inline={2} actions={[
        { label: "Edit team", icon: <EditOutlined fontSize="small" />, run: () => ask({ type: "team", id }) },
        { label: "Delete", icon: <DeleteOutlined fontSize="small" />, danger: true, run: () => ask({ type: "removeTeam", id }) },
      ]} />}
    </>
  );
  return (
    <Frame header={header} scrollKey={id}>
      <Section title="Managed by">
        {manager ? <PersonRow data={data} person={manager} onClick={() => open(manager)} /> : <Typography variant="body2" color="textSecondary">Nobody yet</Typography>}
        {siblings.length > 0 && (
          <Typography variant="body2" color="textSecondary" sx={{ mt: 0.5 }}>
            Also manages {siblings.map((t, i) => <span key={t.id}>{i > 0 && ", "}<Link component="button" variant="body2" onClick={() => dispatch(selectTeam(t.id))}>{t.name}</Link></span>)}
          </Typography>
        )}
      </Section>
      <Section title={plural(members.length, "member")}>
        {members.slice(0, LIST_LIMIT).map((p) => (
          <PersonRow key={p.id} data={data} person={p} onClick={() => open(p)}
            note={p.managerId === team.managerId || p.id === team.managerId ? undefined : `${p.title || "No job title"}, reports to ${p.managerId ? data.people[p.managerId]?.name : "nobody"}`} />
        ))}
        {members.length > LIST_LIMIT && <Typography variant="caption" color="textSecondary">And {members.length - LIST_LIMIT} more</Typography>}
        {members.length === 0 && <Typography variant="body2" color="textSecondary">Nobody in this team yet.</Typography>}
      </Section>
    </Frame>
  );
}

export function DetailsPanel() {
  const { data, dispatch } = useOrg();
  const personId = useAppSelector((s) => s.organization.selectedId);
  const teamId = useAppSelector((s) => s.organization.selectedTeamId);
  // Kept while moving from person to person, so comparing teams doesn't mean reopening the tab each time.
  const [tab, setTab] = useState<PersonTab>("about");
  const wide = useMediaQuery(useTheme().breakpoints.up("md"));
  const close = () => { dispatch(selectPerson(null)); };
  const shown = (personId && data.people[personId]) || (teamId && data.teams[teamId]);
  const key = shown ? `${personId ? "p" : "t"}${shown.id}` : null;
  const box = useRef<HTMLDivElement>(null);
  const cameFrom = useRef<HTMLElement | null>(null);
  // From the keyboard, opening someone goes to their details and closing goes back to where it was opened.
  useEffect(() => {
    const at = document.activeElement as HTMLElement | null;
    if (!key) {
      if ((!at || at === document.body) && cameFrom.current?.isConnected) cameFrom.current.focus();
      cameFrom.current = null;
      return;
    }
    const inside = box.current?.contains(at);
    if (!inside && at && at !== document.body) cameFrom.current = at;
    if (!at || at === document.body || at.matches(":focus-visible")) box.current?.querySelector("h2")?.focus({ preventScroll: true });
  }, [key]);
  useEffect(() => {
    if (!key) return;
    const onKey = (e: KeyboardEvent) => {
      const busy = (e.target as HTMLElement).closest?.("input, textarea, [role=dialog], [role=menu], [role=listbox]");
      if (e.key === "Escape" && !e.defaultPrevented && !busy) dispatch(selectPerson(null));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [key, dispatch]);
  if (!shown) return null;
  const body = (
    <Box ref={box} sx={{ position: "relative", height: "100%", display: "flex", flexDirection: "column" }}>
      <IconButton onClick={close} aria-label="Close details" sx={{ position: "absolute", top: 8, right: 8, zIndex: 2 }}><Close /></IconButton>
      {personId ? <PersonDetails id={personId} tab={tab} setTab={setTab} /> : <TeamDetails id={teamId!} />}
    </Box>
  );
  if (!wide) {
    return <Drawer anchor="bottom" open onClose={close} slotProps={{ paper: { sx: { height: "80vh", borderRadius: "12px 12px 0 0" } } }}>{body}</Drawer>;
  }
  return <Box component="aside" aria-label="Details" sx={{ width: 380, flexShrink: 0, borderLeft: 1, borderColor: "divider", bgcolor: "background.paper" }}>{body}</Box>;
}
