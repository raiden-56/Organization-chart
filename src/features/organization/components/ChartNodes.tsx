import { memo } from "react";
import { BaseEdge, Handle, Position } from "@xyflow/react";
import type { EdgeProps, NodeProps } from "@xyflow/react";
import { Box, ButtonBase, Typography } from "@mui/material";
import { ExpandLess, ExpandMore, GroupsOutlined } from "@mui/icons-material";
import type { OrgData } from "../types/org";
import { linePath } from "../model/layout";
import type { LayoutNode } from "../model/layout";
import { colorOf } from "../model/view";
import { PersonAvatar, Tag } from "./bits";
import { plural } from "../utils/text";

export interface CardData extends Record<string, unknown> {
  node: LayoutNode;
  org: OrgData;
  selected: boolean;
  isMe: boolean;
  /** Direct reports, everyone below, and teams managed. */
  reports: number;
  total: number;
  teams: number;
  onToggle: (id: string) => void;
  onOpen: (node: LayoutNode) => void;
}

const hidden = { opacity: 0, pointerEvents: "none" as const, width: 1, height: 1, minWidth: 1, minHeight: 1, border: 0 };

function Card({ data }: NodeProps) {
  const { node, org, selected, isMe, reports, total, teams, onToggle, onOpen } = data as CardData;
  const { person, team } = node;
  const count = team ? node.direct! : reports;
  const label = team
    ? `${team.name} team, ${plural(node.direct! + node.others!, "person", "people")}`
    : `${person!.name}, ${person!.title || "no job title"}${reports ? `, ${plural(reports, "direct report")}` : ""}`;
  return (
    <Box
      role="button" tabIndex={0} aria-label={label} aria-expanded={node.canExpand ? node.expanded : undefined}
      onClick={() => onOpen(node)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpen(node); }
        if (node.canExpand && ((e.key === "ArrowRight" && !node.expanded) || (e.key === "ArrowLeft" && node.expanded))) { e.stopPropagation(); onToggle(node.id); }
      }}
      sx={{
        width: node.w, height: node.h, position: "relative", borderRadius: 1, border: "1px solid",
        borderStyle: person?.status === "open" ? "dashed" : "solid",
        borderColor: selected ? "primary.main" : "#c9d1da", bgcolor: team ? "#eaf0f7" : "background.paper",
        boxShadow: selected ? "0 0 0 2px #1565c0" : "0 1px 2px rgba(20,35,55,.08)",
        "&:hover": { borderColor: "primary.main" }, "&:focus-visible": { outline: "3px solid #1565c0", outlineOffset: 2 },
      }}
    >
      <Handle type="target" position={Position.Top} style={hidden} isConnectable={false} />
      <Handle type="target" id="left" position={Position.Left} style={hidden} isConnectable={false} />
      <Handle type="source" position={Position.Bottom} style={hidden} isConnectable={false} />
      {team ? (
        <Box sx={{ px: 2, py: 1.5, display: "flex", gap: 1.25, alignItems: "center" }}>
          <GroupsOutlined sx={{ color: "primary.dark" }} />
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" noWrap sx={{ fontWeight: 700 }}>{team.name}</Typography>
            <Typography variant="caption" color="textSecondary" noWrap sx={{ display: "block" }}>
              {plural(node.direct! + node.others!, "person", "people")}{node.others! > 0 && `, ${node.others} under other managers`}
            </Typography>
          </Box>
        </Box>
      ) : (
        <>
          <Box sx={{ px: 1.75, pt: 1.5, display: "flex", gap: 1.25, alignItems: "center" }}>
            <PersonAvatar data={org} person={person!} size={40} />
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography variant="body2" noWrap title={person!.name} sx={{ fontWeight: 700 }}>{person!.name}{isMe && " (you)"}</Typography>
              <Typography variant="caption" color="textSecondary" noWrap title={person!.title} sx={{ display: "block" }}>{person!.title || "No job title"}</Typography>
            </Box>
          </Box>
          <Box sx={{ px: 1.75, pt: 1, display: "flex", gap: 1, alignItems: "center", justifyContent: "space-between" }}>
            <Typography variant="caption" noWrap sx={{ color: colorOf(org, person!.department), fontWeight: 600 }}>{person!.department || "No department"}</Typography>
            {teams > 1 ? <Tag tone="blue">{teams} teams</Tag> : person!.status === "leave" ? <Tag tone="amber">On leave</Tag> : person!.status === "open" ? <Tag tone="amber">Open</Tag> : null}
          </Box>
        </>
      )}
      {node.canExpand && (
        <ButtonBase
          onClick={(e) => { e.stopPropagation(); onToggle(node.id); }} tabIndex={-1}
          aria-label={`${node.expanded ? "Hide" : "Show"} ${label.split(",")[0]}'s reports`}
          title={team ? undefined : `${plural(reports, "direct report")}, ${total} in total`}
          sx={{
            position: "absolute", left: "50%", bottom: -13, transform: "translateX(-50%)", height: 26, px: 1, borderRadius: 13,
            bgcolor: "background.paper", border: "1px solid #b4bfcb", fontSize: 13, fontWeight: 600, color: "text.primary",
            "&:hover": { bgcolor: "#e2edfa", borderColor: "primary.main" },
          }}
        >
          {count || ""}{node.expanded ? <ExpandLess sx={{ fontSize: 18 }} /> : <ExpandMore sx={{ fontSize: 18 }} />}
        </ButtonBase>
      )}
    </Box>
  );
}

export const ChartCard = memo(Card);

export function OrgEdge({ id, sourceX, sourceY, targetX, targetY, data }: EdgeProps) {
  if (data?.dotted) {
    const mid = Math.max(60, Math.abs(targetY - sourceY) / 2);
    return <BaseEdge id={id} path={`M${sourceX},${sourceY} C${sourceX},${sourceY + mid} ${targetX},${targetY - mid} ${targetX},${targetY}`} style={{ stroke: "#1565c0", strokeWidth: 2, strokeDasharray: "6 6" }} />;
  }
  return <BaseEdge id={id} path={linePath(sourceX, sourceY, targetX, targetY, Boolean(data?.stacked))} style={{ stroke: "#a3afbc", strokeWidth: 1.5, strokeLinejoin: "round" }} />;
}
