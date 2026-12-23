import { useState } from "react";
import type { ReactNode } from "react";
import { Box, Button, Link, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from "@mui/material";
import type { OrgData } from "../types/org";
import { useAppDispatch } from "../hooks/useRedux";
import { selectPerson } from "../store/organizationSlice";
import { compareOrgs, orgStats } from "../model/plan";
import { Tag } from "./bits";

const FEW = 25;

function Group({ title, tag, tone, rows }: { title: string; tag: string; tone: "green" | "amber" | "red" | "blue"; rows: { key: string; name: ReactNode; text: ReactNode }[] }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  return (
    <Box component="section">
      <Typography component="h3" sx={{ fontWeight: 700, mb: 1 }}>{title} ({rows.length})</Typography>
      <Paper variant="outlined">
        {(all ? rows : rows.slice(0, FEW)).map((r, i) => (
          <Box key={r.key} sx={{ px: 2, py: 1.25, display: "flex", gap: 2, alignItems: "baseline", borderTop: i ? 1 : 0, borderColor: "divider" }}>
            <Box sx={{ width: 64, flexShrink: 0 }}><Tag tone={tone}>{tag}</Tag></Box>
            <Box sx={{ width: { sm: 220 }, flexShrink: 0, maxWidth: "40%" }}>{r.name}</Box>
            <Box sx={{ minWidth: 0, flex: 1, fontSize: 14, overflowWrap: "anywhere" }}>{r.text}</Box>
          </Box>
        ))}
      </Paper>
      {!all && rows.length > FEW && <Button size="small" onClick={() => setAll(true)} sx={{ mt: 1 }}>Show all {rows.length}</Button>}
    </Box>
  );
}

const Fields = ({ fields }: { fields: { label: string; from: string; to: string }[] }) => fields.map((f) => (
  <div key={f.label}><Box component="span" sx={{ color: "text.secondary" }}>{f.label}: {f.from} → </Box>{f.to}</div>
));

/** Everything that differs between two versions of the organization. `shown` says which of them the names should open. */
export function ChangeList({ before, after, shown, labels }: { before: OrgData; after: OrgData; shown: OrgData; labels: [string, string] }) {
  const dispatch = useAppDispatch();
  const d = compareOrgs(before, after);
  const name = (p: { id: string; name: string }) => (shown.people[p.id]
    ? <Link component="button" variant="body2" sx={{ fontWeight: 600, textAlign: "left" }} onClick={() => dispatch(selectPerson(p.id))}>{p.name}</Link>
    : <Typography variant="body2" sx={{ fontWeight: 600 }}>{p.name}</Typography>);
  const boss = (o: OrgData, id: string | null) => (id ? `Reports to ${o.people[id]?.name}` : "Top of the chart");
  const [a, b] = [orgStats(before), orgStats(after)];
  const figures: [string, string, string][] = ([
    ["People", a.people, b.people], ["Open positions", a.open, b.open], ["Managers", a.managers, b.managers], ["Levels", a.layers, b.layers],
    ["Average direct reports per manager", a.averageSpan.toFixed(1), b.averageSpan.toFixed(1)], ["Teams", Object.keys(before.teams).length, Object.keys(after.teams).length],
  ] as const).map(([l, x, y]) => [l, String(x), String(y)]);
  return (
    <Box sx={{ display: "grid", gap: 3 }}>
      <TableContainer component={Paper} variant="outlined" sx={{ maxWidth: 640 }}>
        <Table size="small" sx={{ "& th": { fontWeight: 700 }, "& td": { fontVariantNumeric: "tabular-nums" } }}>
          <TableHead><TableRow><TableCell>At a glance</TableCell><TableCell align="right">{labels[0]}</TableCell><TableCell align="right">{labels[1]}</TableCell></TableRow></TableHead>
          <TableBody>{figures.map(([label, x, y]) => <TableRow key={label}><TableCell>{label}</TableCell><TableCell align="right">{x}</TableCell><TableCell align="right" sx={{ fontWeight: x === y ? 400 : 700 }}>{y}</TableCell></TableRow>)}</TableBody>
        </Table>
      </TableContainer>
      {d.total === 0 && <Typography color="textSecondary">Nothing differs between the two.</Typography>}
      <Group title="New manager" tag="Moved" tone="amber" rows={d.moved.map((m) => ({ key: m.person.id, name: name(m.person), text: <><Box component="span" sx={{ color: "text.secondary" }}>{m.from} → </Box>{m.to}</> }))} />
      <Group title="Joining" tag="New" tone="green" rows={d.joined.map((p) => ({ key: p.id, name: name(p), text: `${p.title || "No job title"}. ${boss(after, p.managerId)}` }))} />
      <Group title="Leaving" tag="Gone" tone="red" rows={d.left.map((p) => ({ key: p.id, name: name(p), text: `${p.title || "No job title"}. ${boss(before, p.managerId)}` }))} />
      <Group title="Other changes to people" tag="Changed" tone="blue" rows={d.changed.map((c) => ({ key: c.person.id, name: name(c.person), text: <Fields fields={c.fields} /> }))} />
      <Group title="Teams" tag="Team" tone="blue" rows={[
        ...d.newTeams.map((t) => ({ key: t.id, name: <strong>{t.name}</strong>, text: `New team, run by ${t.managerId ? after.people[t.managerId]?.name : "nobody yet"}` })),
        ...d.changedTeams.map((t) => ({ key: t.team.id, name: <strong>{t.team.name}</strong>, text: <Fields fields={t.fields} /> })),
        ...d.removedTeams.map((t) => ({ key: t.id, name: <strong>{t.name}</strong>, text: "Deleted" })),
      ]} />
    </Box>
  );
}
