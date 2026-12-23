import { useState } from "react";
import { Box, Button, ButtonBase, Paper, Tooltip, Typography } from "@mui/material";

const FEW = 10;

export interface Bar { label: string; n: number; onClick?: () => void }

/** One quantity per row, so length carries the value and a single colour is enough. Each value is also written out. */
export function BarList({ title, note, bars, total, unit }: { title: string; note?: string; bars: Bar[]; total: number; unit: [one: string, many: string] }) {
  const [all, setAll] = useState(false);
  const max = Math.max(1, ...bars.map((b) => b.n));
  const word = (n: number) => (n === 1 ? unit[0] : unit[1]);
  return (
    <Paper variant="outlined" component="section" sx={{ p: 2.5, breakInside: "avoid" }}>
      <Typography component="h2" sx={{ fontWeight: 700 }}>{title}</Typography>
      {note && <Typography variant="body2" color="textSecondary">{note}</Typography>}
      <Box component="ul" sx={{ listStyle: "none", m: 0, mt: 1.5, p: 0, display: "grid", gap: 0.25 }}>
        {(all ? bars : bars.slice(0, FEW)).map((b) => {
          const share = total ? Math.round((b.n / total) * 100) : 0;
          const row = (
            <Box sx={{ display: "grid", gridTemplateColumns: "minmax(90px, 34%) 1fr 48px", gap: 1.5, alignItems: "center", width: "100%", py: 0.6, px: 0.5, textAlign: "left", borderRadius: 1, "&:hover": { bgcolor: "action.hover" } }}>
              <Typography variant="body2" noWrap title={b.label}>{b.label}</Typography>
              <Box sx={{ height: 12 }}><Box sx={{ height: "100%", width: `${(b.n / max) * 100}%`, minWidth: b.n ? 3 : 0, bgcolor: "chart.bar", borderRadius: "0 4px 4px 0" }} /></Box>
              <Typography variant="body2" sx={{ textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>{b.n.toLocaleString("en")}</Typography>
            </Box>
          );
          return (
            <li key={b.label}>
              <Tooltip title={`${b.label}: ${b.n.toLocaleString("en")} ${word(b.n)}, ${share}%`} placement="top" describeChild>
                {b.onClick ? <ButtonBase onClick={b.onClick} sx={{ width: "100%", borderRadius: 1 }}>{row}</ButtonBase> : <div>{row}</div>}
              </Tooltip>
            </li>
          );
        })}
      </Box>
      {bars.length > FEW && <Button size="small" sx={{ mt: 1 }} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${bars.length}`}</Button>}
    </Paper>
  );
}
