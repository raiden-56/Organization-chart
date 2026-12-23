import { Children, useState } from "react";
import type { ReactNode } from "react";
import { Box, Button, Link, Paper, Typography } from "@mui/material";
import type { OrgData } from "../types/org";
import { useAppDispatch } from "../hooks/useRedux";
import { selectPerson } from "../store/organizationSlice";
import { compareOrgs, orgStats } from "../model/plan";
import { OnlyRead, ScrollPaper, Tag } from "./bits";

const FEW = 25;
/** Says which group the rows below belong to for as long as they are in sight. */
const heading = { position: "sticky", top: 0, zIndex: 1, px: 2, py: 1, fontWeight: 700, bgcolor: "chart.tint", borderBottom: 1, borderColor: "divider" };

function Group({ title, tag, tone, rows }: { title: string; tag: string; tone: "green" | "amber" | "red" | "blue"; rows: { key: string; name: ReactNode; text: ReactNode }[] }) {
  const [all, setAll] = useState(false);
  if (!rows.length) return null;
  return (
    <Box component="section">
      <Typography component="h2" variant="body2" sx={{ ...heading }}>{title} ({rows.length})</Typography>
        {(all ? rows : rows.slice(0, FEW)).map((r, i) => (
          <Box key={r.key} sx={{ px: 2, py: 1.25, display: "flex", gap: 2, alignItems: "baseline", borderTop: i ? 1 : 0, borderColor: "divider" }}>
            <Box sx={{ width: 64, flexShrink: 0 }}><Tag tone={tone}>{tag}</Tag></Box>
            <Box sx={{ width: { sm: 220 }, flexShrink: 0, maxWidth: "40%" }}>{r.name}</Box>
            <Box sx={{ minWidth: 0, flex: 1, fontSize: 14, overflowWrap: "anywhere" }}>{r.text}</Box>
          </Box>
        ))}
      {!all && rows.length > FEW && <Button size="small" onClick={() => setAll(true)} sx={{ m: 1 }}>Show all {rows.length}</Button>}
    </Box>
  );
}

const Fields = ({ fields }: { fields: { label: string; from: string; to: string }[] }) => fields.map((f) => (
  <div key={f.label}><Box component="span" sx={{ color: "text.secondary" }}>{f.label}: {f.from} → </Box>{f.to}</div>
));

/** Everything that differs between two versions of the organization. `shown` says which of them the names should open, `children` come first in the list. */
export function ChangeList({ before, after, shown, labels, children }: { before: OrgData; after: OrgData; shown: OrgData; labels: [string, string]; children?: ReactNode }) {
  const dispatch = useAppDispatch();
  const d = compareOrgs(before, after);
  const name = (p: { id: string; name: string }) => (shown.people[p.id]
    ? <Link component="button" variant="body2" sx={{ fontWeight: 600, textAlign: "left" }} onClick={() => dispatch(selectPerson(p.id))}>{p.name}</Link>
    : <Typography variant="body2" sx={{ fontWeight: 600 }}>{p.name}</Typography>);
  const boss = (o: OrgData, id: string | null) => (id ? `Reports to ${o.people[id]?.name}` : "Top of the chart");
  const [a, b] = [orgStats(before), orgStats(after)];
  const figures: [string, string, string][] = ([
    ["People", a.people, b.people], ["Open positions", a.open, b.open], ["Managers", a.managers, b.managers], ["Levels", a.layers, b.layers],
    ["Reports per manager", a.averageSpan.toFixed(1), b.averageSpan.toFixed(1)], ["Teams", Object.keys(before.teams).length, Object.keys(after.teams).length],
  ] as const).map(([l, x, y]) => [l, String(x), String(y)]);
  return (
    <>
      <Paper variant="outlined" component="dl" sx={{ m: 0, display: "grid", gridTemplateColumns: { xs: "repeat(3, 1fr)", md: "repeat(6, 1fr)" } }}>
        {figures.map(([label, x, y]) => (
          <Box key={label} sx={{ px: { xs: 1.5, sm: 2 }, py: 1.25, display: "flex", flexDirection: "column-reverse", justifyContent: "flex-end" }}>
            <Typography component="dt" variant="caption" color="textSecondary">{label}</Typography>
            <Typography component="dd" sx={{ m: 0, fontSize: 18, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
              {x !== y && <Box component="span" sx={{ color: "text.secondary", fontWeight: 400 }}><OnlyRead>{labels[0]} </OnlyRead>{x} → <OnlyRead>{labels[1]} </OnlyRead></Box>}{y}
            </Typography>
          </Box>
        ))}
      </Paper>
      <ScrollPaper label="Changes" rows={d.total + Children.toArray(children).length * 3}>
      {children}
      {d.total === 0 && <Typography color="textSecondary" sx={{ p: 4, textAlign: "center" }}>Nothing differs between the two.</Typography>}
      <Group title="New manager" tag="Moved" tone="amber" rows={d.moved.map((m) => ({ key: m.person.id, name: name(m.person), text: <><Box component="span" sx={{ color: "text.secondary" }}>{m.from} → </Box>{m.to}</> }))} />
      <Group title="Joining" tag="New" tone="green" rows={d.joined.map((p) => ({ key: p.id, name: name(p), text: `${p.title || "No job title"}. ${boss(after, p.managerId)}` }))} />
      <Group title="Leaving" tag="Gone" tone="red" rows={d.left.map((p) => ({ key: p.id, name: name(p), text: `${p.title || "No job title"}. ${boss(before, p.managerId)}` }))} />
      <Group title="Other changes to people" tag="Changed" tone="blue" rows={d.changed.map((c) => ({ key: c.person.id, name: name(c.person), text: <Fields fields={c.fields} /> }))} />
      <Group title="Teams" tag="Team" tone="blue" rows={[
        ...d.newTeams.map((t) => ({ key: t.id, name: <strong>{t.name}</strong>, text: `New team, run by ${t.managerId ? after.people[t.managerId]?.name : "nobody yet"}` })),
        ...d.changedTeams.map((t) => ({ key: t.team.id, name: <strong>{t.team.name}</strong>, text: <Fields fields={t.fields} /> })),
        ...d.removedTeams.map((t) => ({ key: t.id, name: <strong>{t.name}</strong>, text: "Deleted" })),
      ]} />
      </ScrollPaper>
    </>
  );
}
