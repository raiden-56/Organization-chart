import { useMemo, useState } from "react";
import { Box, Button, ButtonBase, FormControlLabel, IconButton, Link, Switch, Tooltip, Typography } from "@mui/material";
import { Add, EditOutlined } from "@mui/icons-material";
import { useOrg } from "../hooks/useOrganization";
import { useUrlState } from "../hooks/useUrlState";
import { revealPerson, selectPerson, selectTeam } from "../store/organizationSlice";
import type { Team } from "../types/org";
import { useDialogs } from "./dialogContext";
import { PersonAvatar, ScrollPaper, SearchField, Tag } from "./bits";
import { plural } from "../utils/text";

const PAGE = 40;

/** Teams grouped under the person who runs them, so a manager with several teams reads as one block. */
export function TeamList({ editable }: { editable?: boolean }) {
  const { data, index, dispatch } = useOrg();
  const ask = useDialogs();
  const [view, setView] = useUrlState({ q: "", several: "" });
  const query = view.q, severalOnly = view.several === "yes";
  const [limit, setLimit] = useState(PAGE);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const map = new Map<string, Team[]>();
    for (const t of Object.values(data.teams)) {
      const boss = t.managerId && data.people[t.managerId] ? t.managerId : "";
      map.set(boss, [...(map.get(boss) ?? []), t]);
    }
    return [...map].map(([id, teams]) => ({ manager: id ? data.people[id] : null, teams }))
      .filter((g) => !severalOnly || (g.manager && g.teams.length > 1))
      .map((g) => (!q || g.manager?.name.toLowerCase().includes(q) ? g : { ...g, teams: g.teams.filter((t) => `${t.name} ${t.department} ${t.description}`.toLowerCase().includes(q)) }))
      .filter((g) => g.teams.length)
      .sort((a, b) => (a.manager ? 1 : 0) - (b.manager ? 1 : 0) || b.teams.length - a.teams.length || a.manager!.name.localeCompare(b.manager!.name));
  }, [data, query, severalOnly]);

  return (
    <>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: { xs: 1, sm: 2 }, alignItems: "center" }}>
        <SearchField label="Search teams or managers" value={query} onChange={(q) => setView({ q })} />
        <FormControlLabel control={<Switch checked={severalOnly} onChange={(e) => setView({ several: e.target.checked ? "yes" : "" })} />} label="Only managers with several teams" />
        <Box sx={{ flex: 1 }} />
        {editable && <Button variant="contained" startIcon={<Add />} onClick={() => ask({ type: "team" })}>Create team</Button>}
      </Box>
      <ScrollPaper label="Teams by manager" rows={groups.reduce((n, g) => n + g.teams.length, 0) * 2} start={`${query} ${severalOnly}`}>
        {groups.slice(0, limit).map(({ manager, teams }, at) => (
          <Box key={manager?.id ?? "none"} sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", md: "280px 1fr" }, borderTop: at ? 1 : 0, borderColor: "divider" }}>
            {/* Stays in sight while the teams beside it scroll past. */}
            <Box sx={{ p: 2, display: "flex", gap: 1.5, alignItems: "flex-start", alignSelf: "start", position: { md: "sticky" }, top: 0 }}>
              {manager ? (
                <>
                  <PersonAvatar data={data} person={manager} size={40} />
                  <Box sx={{ minWidth: 0 }}>
                    <Link component="button" sx={{ fontWeight: 700, textAlign: "left" }} onClick={() => { dispatch(selectPerson(manager.id)); dispatch(revealPerson(manager.id)); }}>{manager.name}</Link>
                    <Typography variant="body2" color="textSecondary" gutterBottom>{manager.title}</Typography>
                    {teams.length > 1 && <Tag tone="blue">Manages {index.teamsOf.get(manager.id)!.length} teams</Tag>}
                  </Box>
                </>
              ) : <Box><Typography sx={{ fontWeight: 700 }}>No manager yet</Typography><Typography variant="body2" color="textSecondary">Edit a team to choose who runs it.</Typography></Box>}
            </Box>
            <Box sx={{ borderLeft: { md: 1 }, borderTop: { xs: 1, md: 0 }, borderColor: { xs: "divider", md: "divider" } }}>
              {teams.map((t, i) => {
                const members = index.members.get(t.id) ?? [];
                const elsewhere = members.filter((m) => m.managerId !== t.managerId && m.id !== t.managerId).length;
                return (
                  <Box key={t.id} sx={{ display: "flex", alignItems: "center", borderTop: i ? 1 : 0, borderColor: "divider" }}>
                    <ButtonBase onClick={() => dispatch(selectTeam(t.id))} sx={{ flex: 1, minWidth: 0, justifyContent: "space-between", textAlign: "left", px: 2, py: 1.5, gap: 2, "&:hover": { bgcolor: "action.hover" } }}>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" sx={{ fontWeight: 700 }}>{t.name}</Typography>
                        <Typography variant="body2" color="textSecondary">{t.description || t.department || "No description"}</Typography>
                      </Box>
                      <Typography variant="body2" sx={{ flexShrink: 0, textAlign: "right" }}>
                        {plural(members.length, "member")}
                        {elsewhere > 0 && <Typography component="span" variant="caption" color="textSecondary" sx={{ display: "block" }}>{elsewhere} under other managers</Typography>}
                      </Typography>
                    </ButtonBase>
                    {editable && <Tooltip title="Edit team"><IconButton aria-label={`Edit ${t.name}`} onClick={() => ask({ type: "team", id: t.id })} sx={{ mr: 1 }}><EditOutlined fontSize="small" /></IconButton></Tooltip>}
                  </Box>
                );
              })}
            </Box>
          </Box>
        ))}
        {groups.length === 0 && <Typography color="textSecondary" sx={{ p: 6, textAlign: "center" }}>{Object.keys(data.teams).length ? "No team matches." : "There are no teams yet."}</Typography>}
        {groups.length > limit && <Box sx={{ p: 1, textAlign: "center", borderTop: 1, borderColor: "divider" }}><Button onClick={() => setLimit(limit + PAGE)}>Show more</Button></Box>}
      </ScrollPaper>
    </>
  );
}
