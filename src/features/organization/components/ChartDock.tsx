import { useState } from "react";
import type { ReactNode } from "react";
import { Box, Button, ButtonBase, Collapse, ListItemIcon, ListItemText, Menu, MenuItem, Paper, Tooltip, Typography } from "@mui/material";
import { Add, FileDownloadOutlined, FitScreenOutlined, ImageOutlined, OpenWith, PolylineOutlined, PrintOutlined, Remove } from "@mui/icons-material";
import { useReactFlow, useStore } from "@xyflow/react";
import type { OrgData, Person } from "../types/org";
import { PersonAvatar } from "./bits";

/** Pinching replaces the zoom buttons on a phone, and dragging cards needs more room than it has. */
const noPhone = { display: { xs: "none", sm: "inline-flex" } };
/** Measured on the chart itself, because the details panel can take a third of the window. */
const ROOMY = "@container chart (min-width: 990px)";
const NARROW = "@container chart (max-width: 480px)";
const MOST_BARS = 8;

const button = {
  height: 40, minWidth: 40, px: 1.25, gap: 1, borderRadius: "10px", color: "text.primary", fontSize: 14, fontWeight: 600, whiteSpace: "nowrap",
  transition: "background-color .15s, color .15s",
  "&:hover": { bgcolor: "action.hover" },
  "&.Mui-focusVisible": { outline: "2px solid", outlineColor: "primary.main", outlineOffset: "-2px" },
  "&.Mui-disabled": { color: "text.disabled", opacity: 0.6 },
  '&[aria-pressed="true"]': { bgcolor: "chart.tagBlue", color: "chart.tagBlueText" },
  "& svg": { fontSize: 20 },
};

function Tool({ icon, label, tip, onClick, pressed, sx, menu }: {
  icon: ReactNode; label: string; tip: string; onClick: (at: HTMLElement) => void; pressed?: boolean; sx?: object; menu?: boolean;
}) {
  return (
    <Tooltip title={tip} describeChild>
      <ButtonBase aria-pressed={pressed} aria-haspopup={menu ? "menu" : undefined} onClick={(e) => onClick(e.currentTarget)} sx={{ ...button, ...sx }}>
        {icon}
        {/* Always there for screen readers, in sight when there is room. */}
        <Box component="span" sx={{ position: "absolute", clipPath: "inset(50%)", [ROOMY]: { position: "static", clipPath: "none" } }}>{label}</Box>
      </ButtonBase>
    </Tooltip>
  );
}

const Group = ({ label, children }: { label: string; children: ReactNode }) => (
  <Box role="group" aria-label={label} sx={{ display: "flex", alignItems: "center", gap: 0.25, "& + &": { ml: 0.75, pl: 0.75, borderLeft: 1, borderColor: "divider" } }}>{children}</Box>
);

/** On its own, so moving the chart redraws this number and not the whole chart. */
function Zoom({ onFit }: { onFit: () => void }) {
  const flow = useReactFlow();
  const zoom = useStore((s) => s.transform[2]);
  const [least, most] = [useStore((s) => s.minZoom), useStore((s) => s.maxZoom)];
  return (
    <Group label="Zoom">
      <Tooltip title="Zoom out"><Box component="span" sx={noPhone}><ButtonBase aria-label="Zoom out" disabled={zoom <= least} onClick={() => void flow.zoomOut({ duration: 200 })} sx={{ ...button, px: 0 }}><Remove /></ButtonBase></Box></Tooltip>
      <Tooltip title="Back to normal size"><ButtonBase aria-label={`Zoom ${Math.round(zoom * 100)}%, back to normal size`} onClick={() => void flow.zoomTo(1, { duration: 250 })} sx={{ ...button, ...noPhone, px: 0, width: 48, fontSize: 13, fontVariantNumeric: "tabular-nums" }}>{Math.round(zoom * 100)}%</ButtonBase></Tooltip>
      <Tooltip title="Zoom in"><Box component="span" sx={noPhone}><ButtonBase aria-label="Zoom in" disabled={zoom >= most} onClick={() => void flow.zoomIn({ duration: 200 })} sx={{ ...button, px: 0 }}><Add /></ButtonBase></Box></Tooltip>
      <Tooltip title="Fit to screen"><ButtonBase aria-label="Fit to screen" onClick={onFit} sx={{ ...button, px: 0 }}><FitScreenOutlined /></ButtonBase></Tooltip>
    </Group>
  );
}

/**
 * One bar for each level of the organization. Click a bar to open the chart that far.
 * Solid bars are open everywhere, pale ones only in places, outlined ones are still closed.
 */
function Levels({ total, full, deepest, large, onShow }: { total: number; full: number; deepest: number; large: boolean; onShow: (levels: number) => void }) {
  const [over, setOver] = useState<number | null>(null);
  const bars = Math.min(total, MOST_BARS);
  /** In a very deep organization the last bar stands for everything that is left. */
  const levelOf = (i: number) => (i === bars - 1 ? total : i + 1);
  return (
    <Group label={`Levels: ${deepest} of ${total} open`}>
      <Typography component="span" sx={{ display: "none", fontSize: 14, fontWeight: 600, pl: 1, pr: 0.5, [ROOMY]: { display: "inline" } }}>Levels</Typography>
      <Box sx={{ display: "flex" }} onMouseLeave={() => setOver(null)}>
        {Array.from({ length: bars }, (_, i) => {
          const level = levelOf(i);
          const all = level === total;
          const name = all ? "Open all levels" : level === 1 ? "Show only the top" : `Open ${level} levels`;
          const look = over !== null ? (i <= over ? "solid" : "none") : level <= full ? "solid" : level <= deepest || (all && deepest > bars - 1) ? "pale" : "none";
          return (
            <Tooltip key={i} title={all && large ? `${name}. This is a large chart. Tip: open a person, then choose Show only their group in the ⋮ menu.` : name}>
              <ButtonBase aria-label={name} aria-pressed={full === level && deepest === level} onMouseEnter={() => setOver(i)} onClick={() => { setOver(null); onShow(level); }}
                sx={{ width: 24, height: 40, pb: "12px", alignItems: "flex-end", borderRadius: "6px", "&.Mui-focusVisible": button["&.Mui-focusVisible"] }}>
                <Box component="span" sx={{
                  width: 12, height: 6 + (i * 14) / Math.max(1, bars - 1), borderRadius: "3px", border: "1.5px solid",
                  borderColor: look === "none" ? "chart.line" : "primary.main", bgcolor: look === "solid" ? "primary.main" : look === "pale" ? "chart.tagBlue" : "transparent",
                  transition: "background-color .15s, border-color .15s",
                }} />
              </ButtonBase>
            </Tooltip>
          );
        })}
      </Box>
      <Typography component="span" aria-hidden sx={{ fontSize: 13, color: "text.secondary", minWidth: 44, px: 0.5, fontVariantNumeric: "tabular-nums", [NARROW]: { display: "none" } }}>
        {over === null ? deepest : levelOf(over)} of {total}
      </Typography>
    </Group>
  );
}

/** A small picture of what the setting does: a manager above two teams, or straight above the people. */
function TeamsPicture({ on }: { on: boolean }) {
  const ease = { transition: "all .2s" };
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.5">
      <rect x="7" y="1.5" width="6" height="4" rx="1.2" fill="currentColor" stroke="none" />
      <path d="M10 5.5v3M4.8 11.5V8.5h10.4v3" />
      {[0.9, 11.1].map((x) => (
        <g key={x}>
          <rect x={x} y="10.8" width="8" height="7.6" rx="1.8" style={{ opacity: on ? 1 : 0, ...ease }} />
          <circle cx={x + 2.6} cy="14.6" r="1.2" fill="currentColor" stroke="none" />
          <circle cx={x + 5.4} cy="14.6" r="1.2" fill="currentColor" stroke="none" />
        </g>
      ))}
    </svg>
  );
}

export type ImageKind = "png" | "svg" | "print";

export function ChartDock({ data, me, levels, large, byTeam, arranging, onFit, onLevels, onByTeam, onFindMe, onSave, onArrange }: {
  data: OrgData; me: Person | null | undefined; levels: { total: number; full: number; deepest: number }; large: boolean; byTeam: boolean;
  /** Undefined for people who can't rearrange the chart. */
  arranging: boolean | undefined;
  onFit: () => void; onLevels: (levels: number) => void; onByTeam: (on: boolean) => void; onFindMe: () => void; onSave: (kind: ImageKind) => void; onArrange: (on: boolean) => void;
}) {
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const save = (kind: ImageKind) => { setMenu(null); onSave(kind); };
  return (
    <>
      <Paper variant="outlined" sx={{ borderRadius: "14px", borderColor: "chart.border", boxShadow: "0 1px 2px rgb(0 0 0 / .08), 0 8px 24px rgb(0 0 0 / .12)", overflow: "hidden" }}>
        <Collapse in={Boolean(arranging)} unmountOnExit>
          <Box role="status" sx={{ display: "flex", alignItems: "center", gap: 1.5, pl: 2, pr: 0.75, py: 0.5, bgcolor: "chart.tagBlue", color: "chart.tagBlueText" }}>
            <Typography variant="body2" sx={{ flex: 1 }}>Drag someone onto their new manager or team. You confirm before anything changes.</Typography>
            <Button size="small" color="inherit" onClick={() => onArrange(false)}>Done</Button>
          </Box>
        </Collapse>
        <Box role="toolbar" aria-label="Chart controls" sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "center", p: 0.5 }}>
          <Zoom onFit={onFit} />
          {levels.total > 1 && <Levels {...levels} large={large} onShow={onLevels} />}
          <Group label="View">
            <Tool icon={<TeamsPicture on={byTeam} />} label="Group by team" tip="Give each team its own card when a manager runs two or more" pressed={byTeam} onClick={() => onByTeam(!byTeam)} />
            {me && <Tool icon={<PersonAvatar data={data} person={me} size={24} />} label="Find me" tip="Go to your own place in the chart" onClick={onFindMe} />}
          </Group>
          <Group label="Actions">
            {arranging !== undefined && <Tool icon={<OpenWith />} label="Rearrange" tip="Move people by dragging their cards" sx={noPhone} pressed={arranging} onClick={() => onArrange(!arranging)} />}
            <Tool icon={<FileDownloadOutlined />} label="Save image" tip="Save as a picture, or print" menu onClick={setMenu} />
          </Group>
        </Box>
      </Paper>
      <Menu anchorEl={menu} open={Boolean(menu)} onClose={() => setMenu(null)} anchorOrigin={{ vertical: "top", horizontal: "center" }} transformOrigin={{ vertical: "bottom", horizontal: "center" }} slotProps={{ paper: { sx: { mt: -1, borderRadius: "12px" } } }}>
        <MenuItem onClick={() => save("png")}><ListItemIcon><ImageOutlined /></ListItemIcon><ListItemText primary="PNG" secondary="For slides and documents" /></MenuItem>
        <MenuItem onClick={() => save("svg")}><ListItemIcon><PolylineOutlined /></ListItemIcon><ListItemText primary="SVG" secondary="Stays sharp when printed large" /></MenuItem>
        <MenuItem onClick={() => save("print")}><ListItemIcon><PrintOutlined /></ListItemIcon><ListItemText primary="Print or PDF" secondary="On one page, so fewer levels print larger" /></MenuItem>
      </Menu>
    </>
  );
}
