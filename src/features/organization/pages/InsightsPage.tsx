import { useMemo, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Box, Paper, Typography } from "@mui/material";
import { useOrg } from "../hooks/useOrganization";
import { orgStats } from "../model/plan";
import { peopleBelow } from "../model/view";
import { BarList } from "../components/BarList";
import { PersonPicker } from "../components/PersonPicker";
import { Page } from "../components/bits";

const SPANS: [string, number, number][] = [["1", 1, 1], ["2", 2, 2], ["3 to 5", 3, 5], ["6 to 8", 6, 8], ["9 to 12", 9, 12], ["13 or more", 13, Infinity]];

export default function InsightsPage() {
  const { data, index, me, role, view } = useOrg();
  const navigate = useNavigate();
  const [scope, setScope] = useState<string | null>(role === "manager" ? (me?.id ?? null) : null);
  const at = scope && data.people[scope] ? scope : null;
  const s = useMemo(() => orgStats(data, at), [data, at]);
  if (role === "employee") return <Navigate to="/organization" replace />;

  const group = () => (at ? [data.people[at], ...peopleBelow(data, at)] : Object.values(data.people));
  const show = (test: (id: string) => boolean) => navigate("/people", { state: { ids: group().map((p) => p.id).filter(test), from: "Insights" } });
  const span = (id: string) => index.reports.get(id)?.length ?? 0;
  const managers = SPANS.map(([label, from, to]) => ({
    label, n: [...s.spans].reduce((n, [k, v]) => n + (k >= from && k <= to ? v : 0), 0), onClick: () => show((id) => span(id) >= from && span(id) <= to),
  }));
  const facts: [string, string][] = [
    ["People", s.people.toLocaleString("en")], ["Open positions", s.open.toLocaleString("en")], ["On leave", s.onLeave.toLocaleString("en")], ["Managers", s.managers.toLocaleString("en")],
    ["Direct reports per manager", s.managers ? s.averageSpan.toFixed(1) : "None"], ["Levels", String(s.layers)],
  ];
  const known = (list: [string, number][], field: "department" | "location") => list.map(([label, n]) => ({
    label, n, onClick: () => show((id) => data.people[id].status !== "open" && (data.people[id][field] || "Not set") === label),
  }));

  return (
    <Page title="Insights" intro={view === "plan" ? "How the organization would look with this plan." : "The shape of the organization today. Choose a bar to see who it counts."}
      actions={<Box sx={{ width: 300 }}><PersonPicker data={data} label="Only one person's group" value={at} onChange={setScope} hide={(p) => !index.reports.has(p.id)} /></Box>}>
      <Paper variant="outlined" component="dl" sx={{ m: 0, mb: 3, display: "flex", flexWrap: "wrap" }}>
        {facts.map(([label, n]) => (
          <Box key={label} sx={{ px: 3, py: 2, minWidth: 140, display: "flex", flexDirection: "column-reverse", justifyContent: "flex-end" }}>
            <Typography component="dt" variant="body2" color="textSecondary">{label}</Typography>
            <Typography component="dd" sx={{ m: 0, fontSize: 28, fontWeight: 700, lineHeight: 1.2 }}>{n}</Typography>
          </Box>
        ))}
      </Paper>
      <Box sx={{ columnCount: { md: 2 }, columnGap: "20px", "& > *": { mb: 2.5 } }}>
        <BarList title="People by department" bars={known(s.departments, "department")} total={s.people} unit={["person", "people"]} />
        <BarList title="People by location" bars={known(s.locations, "location")} total={s.people} unit={["person", "people"]} />
        <BarList title="Direct reports" note="How many managers have a group of each size. Very small and very large groups are worth a look." bars={managers} total={s.managers} unit={["manager", "managers"]} />
        <BarList title="People on each level" note="Level 1 is the top of the chart. Open positions are included." bars={s.levels.map((n, i) => ({ label: `Level ${i + 1}`, n }))} total={s.levels.reduce((a, b) => a + b, 0)} unit={["person", "people"]} />
        {s.dated > 0 && <BarList title="Time with the organization" note={s.dated < s.people ? `Based on the ${s.dated} of ${s.people} people who have a start date.` : undefined} bars={s.tenure} total={s.dated} unit={["person", "people"]} />}
      </Box>
    </Page>
  );
}
