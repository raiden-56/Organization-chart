import { useState } from "react";
import { Navigate } from "react-router-dom";
import { Box, Button, IconButton, ListSubheader, Menu, MenuItem, Paper, Typography } from "@mui/material";
import { Add, EditOutlined, MoreVert } from "@mui/icons-material";
import type { Person } from "../types/org";
import { useOrg } from "../hooks/useOrganization";
import { change, decideRequest, describeRequest, revealPerson, selectPerson, selectTeam } from "../store/organizationSlice";
import { groupReports } from "../model/view";
import { isBelow, switchTeam } from "../model/ops";
import { useDialogs } from "../components/dialogContext";
import { Page, PersonRow, Tag } from "../components/bits";
import { plural } from "../utils/text";

const TONE = { pending: "amber", approved: "green", declined: "red", withdrawn: "neutral" } as const;
const STATE = { pending: "Waiting", approved: "Approved", declined: "Declined", withdrawn: "Withdrawn" };

export function MyTeamsPage() {
  const { data, doc, index, me, role, dispatch } = useOrg();
  const ask = useDialogs();
  const [menu, setMenu] = useState<{ at: HTMLElement; person: Person; from: string | null } | null>(null);
  if (!me || (role === "employee")) return <Navigate to="/organization" replace />;

  const { groups, rest } = groupReports(data, me.id);
  const requests = doc.requests.filter((r) => r.byId === me.id);
  const total = index.headcount.get(me.id) ?? 0;
  const admin = role === "admin";
  const columns = [
    ...groups.map((g) => ({ id: g.team.id as string | null, name: g.team.name, note: g.team.description, people: [...g.direct, ...g.others] })),
    ...(rest.length || !groups.length ? [{ id: null, name: groups.length ? "Not in a team" : "Direct reports", note: groups.length ? "They report to you but are in none of your teams" : "", people: rest }] : []),
  ];
  const open = (p: Person) => { dispatch(selectPerson(p.id)); dispatch(revealPerson(p.id)); };
  const move = (toId: string | null) => {
    if (!menu) return;
    const { person, from } = menu;
    setMenu(null);
    dispatch(change((d) => switchTeam(d, person.id, from, toId), `${person.name} is now in ${toId ? data.teams[toId].name : "no team"}`, {
      managerMay: (d, id) => (isBelow(d.people, person.id, id) || (from !== null && d.teams[from]?.managerId === id)) && [from, toId].every((t) => t === null || d.teams[t]?.managerId === id),
    }));
  };

  return (
    <Page
      title={groups.length > 1 ? `Your ${groups.length} teams` : "Your team"}
      intro={`${plural(total, "person", "people")} below you in total. ${admin ? "" : "Moving people between your own teams happens right away. Other changes go to an admin first."}`}
      actions={<>
        <Button variant="outlined" startIcon={<Add />} onClick={() => ask({ type: "team", managerId: me.id })}>Create team</Button>
        <Button variant="contained" startIcon={<Add />} onClick={() => ask({ type: "person", managerId: me.id })}>{admin ? "Add person" : "Ask to add someone"}</Button>
      </>}
    >
      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", alignItems: "start" }}>
        {columns.map((c) => (
          <Paper key={c.id ?? "none"} variant="outlined" sx={{ p: 2 }}>
            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", mb: 1 }}>
              <Box>
                <Typography component="h2" sx={{ fontWeight: 700 }}>{c.name}</Typography>
                <Typography variant="body2" color="textSecondary">{c.note || plural(c.people.length, "person", "people")}</Typography>
              </Box>
              {c.id && <IconButton size="small" aria-label={`Edit ${c.name}`} onClick={() => ask({ type: "team", id: c.id! })}><EditOutlined fontSize="small" /></IconButton>}
            </Box>
            {c.people.map((p) => (
              <PersonRow key={p.id} data={data} person={p} onClick={() => open(p)} note={p.managerId === me.id ? undefined : `Reports to ${p.managerId ? data.people[p.managerId]?.name : "nobody"}`}
                action={<IconButton size="small" aria-label={`Options for ${p.name}`} onClick={(e) => setMenu({ at: e.currentTarget, person: p, from: c.id })}><MoreVert fontSize="small" /></IconButton>} />
            ))}
            {c.people.length === 0 && <Typography variant="body2" color="textSecondary" sx={{ py: 1 }}>Nobody here yet.</Typography>}
            {c.id && <Button size="small" sx={{ mt: 1 }} onClick={() => dispatch(selectTeam(c.id))}>Open team</Button>}
          </Paper>
        ))}
      </Box>

      <Menu anchorEl={menu?.at} open={Boolean(menu)} onClose={() => setMenu(null)}>
        {groups.length > 0 && <ListSubheader sx={{ lineHeight: 2.5 }}>Put in</ListSubheader>}
        {groups.filter((g) => g.team.id !== menu?.from).map((g) => <MenuItem key={g.team.id} onClick={() => move(g.team.id)}>{g.team.name}</MenuItem>)}
        {menu?.from && <MenuItem onClick={() => move(null)}>No team</MenuItem>}
        {menu && isBelow(data.people, menu.person.id, me.id) && [
          <ListSubheader key="h" sx={{ lineHeight: 2.5 }}>{admin ? "Change" : "Ask an admin"}</ListSubheader>,
          <MenuItem key="m" onClick={() => { ask({ type: "move", ids: [menu.person.id] }); setMenu(null); }}>Move to another manager</MenuItem>,
          <MenuItem key="r" onClick={() => { ask({ type: "remove", id: menu.person.id }); setMenu(null); }}>Remove from the chart</MenuItem>,
        ]}
      </Menu>

      {requests.length > 0 && (
        <Box sx={{ mt: 4 }}>
          <Typography variant="h6" component="h2" sx={{ mb: 1 }}>Your requests</Typography>
          <Paper variant="outlined">
            {requests.map((r, i) => (
              <Box key={r.id} sx={{ p: 2, display: "flex", gap: 2, alignItems: "center", borderTop: i ? 1 : 0, borderColor: "divider" }}>
                <Box sx={{ flex: 1 }}>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>{describeRequest(data, r)}</Typography>
                  <Typography variant="caption" color="textSecondary">
                    {new Date(r.at).toLocaleDateString()}{r.decidedBy && r.status !== "withdrawn" && `, ${r.status} by ${r.decidedBy}`}{r.reply && `: ${r.reply}`}
                  </Typography>
                </Box>
                <Tag tone={TONE[r.status]}>{STATE[r.status]}</Tag>
                {r.status === "pending" && <Button size="small" onClick={() => dispatch(decideRequest(r.id, "withdrawn"))}>Withdraw</Button>}
              </Box>
            ))}
          </Paper>
        </Box>
      )}
    </Page>
  );
}
