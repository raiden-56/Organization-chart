import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Background, BackgroundVariant, MiniMap, Panel, ReactFlow, ReactFlowProvider, useNodesState, useReactFlow } from "@xyflow/react";
import type { Edge, Node } from "@xyflow/react";
import { Alert, Box, Breadcrumbs, Button, Divider, FormControlLabel, IconButton, Link, ListItemText, Menu, MenuItem, Paper, Switch, Tooltip, Typography } from "@mui/material";
import { Add, CenterFocusStrong, FileDownloadOutlined, MyLocation, OpenWith, Remove, UnfoldMore } from "@mui/icons-material";
import { useOrg } from "../hooks/useOrganization";
import { useAppSelector } from "../hooks/useRedux";
import { focusOn, notify, revealPerson, selectPerson, selectTeam, setByTeam, setExpanded, toggleExpand } from "../store/organizationSlice";
import { CARD_H, CARD_W, expandTo, layoutOrg, toSvg } from "../model/layout";
import type { LayoutNode } from "../model/layout";
import { chainTo, colorOf } from "../model/view";
import { isBelow } from "../model/ops";
import { download, svgToPng } from "../model/files";
import { ChartCard, OrgEdge } from "./ChartNodes";
import type { CardData } from "./ChartNodes";
import { useDialogs } from "./dialogContext";

const nodeTypes = { card: ChartCard };
const edgeTypes = { org: OrgEdge };
/** Pinching replaces the zoom buttons on a phone, and dragging cards needs more room than it has. */
const noPhone = { display: { xs: "none", sm: "inline-flex" } };

function handles(n: LayoutNode) {
  const at = (type: "source" | "target", position: string, x: number, y: number, id: string | null = null) => ({ type, position, x, y, width: 1, height: 1, id });
  return [at("target", "top", n.w / 2 - 0.5, 0), at("target", "left", 0, n.h / 2 - 0.5, "left"), at("source", "bottom", n.w / 2 - 0.5, n.h - 1)] as Node["handles"];
}

function Chart({ dialogOpen }: { dialogOpen: boolean }) {
  const { data, index, me, role, dispatch } = useOrg();
  const ask = useDialogs();
  const { expanded, focusId, byTeam, selectedId, selectedTeamId, reveal } = useAppSelector((s) => s.organization);
  const flow = useReactFlow();
  const frame = useRef<HTMLDivElement>(null);
  const [arranging, setArranging] = useState(false);
  const [menu, setMenu] = useState<{ kind: "levels" | "image"; at: HTMLElement } | null>(null);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);

  const layout = useMemo(() => layoutOrg(data, { rootId: focusId, expanded, byTeam }), [data, focusId, expanded, byTeam]);
  const placed = useMemo(() => new Map(layout.map((n) => [n.id, n])), [layout]);

  /** What to do with the view once the next layout is on screen. */
  const pending = useRef<{ type: "center" | "keep"; id: string; from?: LayoutNode } | null>(null);

  const onToggle = useCallback((id: string) => {
    const from = placed.get(id);
    pending.current = { type: from?.expanded ? "keep" : "center", id, from };
    dispatch(toggleExpand(id));
  }, [dispatch, placed]);

  const onOpen = useCallback((n: LayoutNode) => {
    dispatch(n.team ? selectTeam(n.team.id) : selectPerson(n.id));
  }, [dispatch]);

  const base = useMemo<Node[]>(() => layout.map((n) => ({
    id: n.id, type: "card", position: { x: n.x, y: n.y }, width: n.w, height: n.h, measured: { width: n.w, height: n.h }, handles: handles(n), focusable: false, style: { pointerEvents: "all" },
    draggable: arranging && Boolean(n.person), selectable: false,
    data: {
      node: n, org: data, onToggle, onOpen,
      selected: n.team ? n.team.id === selectedTeamId : n.id === selectedId,
      isMe: n.id === me?.id, reports: index.reports.get(n.id)?.length ?? 0, total: index.headcount.get(n.id) ?? 0, teams: index.teamsOf.get(n.id)?.length ?? 0,
    } satisfies CardData,
  })), [layout, data, index, onToggle, onOpen, selectedId, selectedTeamId, me?.id, arranging]);

  // Also runs when a dialog closes, which puts a card that was dropped but not moved back in its place.
  useEffect(() => { if (!dialogOpen) setNodes(base); }, [base, dialogOpen, setNodes]);

  const edges = useMemo<Edge[]>(() => {
    const lines: Edge[] = layout.flatMap((n) => (n.parentId ? [{
      id: `${n.parentId}>${n.id}`, source: n.parentId, target: n.id, type: "org", targetHandle: n.stacked ? "left" : null, data: { stacked: n.stacked }, focusable: false,
    }] : []));
    const person = selectedId ? data.people[selectedId] : undefined;
    for (const d of person?.dottedIds ?? []) {
      if (placed.has(d) && placed.has(person!.id)) lines.push({ id: `dotted ${d}>${person!.id}`, source: d, target: person!.id, type: "org", data: { dotted: true }, zIndex: 1, focusable: false });
    }
    return lines;
  }, [layout, placed, selectedId, data]);

  useEffect(() => {
    const action = pending.current;
    if (!action) return;
    const to = placed.get(action.id);
    pending.current = null;
    if (!to) return;
    if (action.type === "keep" && action.from) {
      const v = flow.getViewport();
      void flow.setViewport({ ...v, x: v.x + (action.from.x - to.x) * v.zoom, y: v.y + (action.from.y - to.y) * v.zoom });
    } else {
      void flow.setCenter(to.x + to.w / 2, to.y + to.h / 2 + 130, { zoom: flow.getZoom(), duration: 350 });
    }
  }, [placed, flow]);

  // Scroll to a person asked for by search, a breadcrumb or the details panel.
  const revealed = useRef(0);
  useEffect(() => {
    if (!reveal || reveal.n === revealed.current) return;
    const to = placed.get(reveal.id);
    if (!to) return;
    revealed.current = reveal.n;
    const timer = setTimeout(() => {
      void flow.setCenter(to.x + CARD_W / 2, to.y + CARD_H / 2 + 60, { zoom: Math.max(0.8, Math.min(1.1, flow.getZoom())), duration: 450 });
    }, 60);
    return () => clearTimeout(timer);
  }, [reveal, placed, flow]);

  const fit = useCallback(() => {
    const box = frame.current?.getBoundingClientRect();
    if (!box || !layout.length) return;
    let left = Infinity, right = -Infinity, height = 0;
    for (const n of layout) {
      left = Math.min(left, n.x);
      right = Math.max(right, n.x + n.w);
      height = Math.max(height, n.y + n.h);
    }
    // Worked out here because React Flow only measures cards it has already drawn.
    const whole = Math.min(1, (box.width - 60) / (right - left), (box.height - 190) / height);
    // A very wide chart fitted whole is unreadable, so start at the top person instead.
    const zoom = whole >= 0.4 ? whole : 0.6;
    const middle = whole >= 0.4 ? (left + right) / 2 : layout[0].x + layout[0].w / 2;
    const top = whole >= 0.4 ? Math.max(70, (box.height - 70 - height * zoom) / 2) : 80;
    void flow.setViewport({ x: box.width / 2 - middle * zoom, y: top, zoom }, { duration: 350 });
  }, [flow, layout]);
  const fitRef = useRef(fit);
  useEffect(() => { fitRef.current = fit; }, [fit]);
  useEffect(() => {
    if (pending.current) return;
    const timer = setTimeout(() => { if (!revealing.current) fitRef.current(); revealing.current = false; }, 80);
    return () => clearTimeout(timer);
  }, [focusId]);
  const revealing = useRef(Boolean(reveal) && reveal!.n > 0);

  const showLevels = (depth: number) => {
    setMenu(null);
    dispatch(setExpanded(expandTo(data, focusId, depth)));
    setTimeout(() => fitRef.current(), 60);
  };

  const saveImage = async (type: "png" | "svg") => {
    setMenu(null);
    const title = focusId ? `${data.company}: ${data.people[focusId].name}'s group` : data.company;
    const { svg, width, height } = toSvg(layout, title, (d) => colorOf(data, d));
    try {
      download(type === "svg" ? new Blob([svg], { type: "image/svg+xml" }) : await svgToPng(svg, width, height), `org-chart.${type}`);
    } catch {
      dispatch(notify({ text: "This chart is too large for a PNG. Try SVG, or show fewer levels.", tone: "error" }));
    }
  };

  const onDrop = (_: unknown, dragged: Node) => {
    const target = flow.getIntersectingNodes(dragged)
      .map((n) => ({ n: (n.data as CardData).node, d: Math.hypot(n.position.x - dragged.position.x, n.position.y - dragged.position.y) }))
      .sort((a, b) => a.d - b.d)[0]?.n;
    const back = () => setNodes(base);
    if (!target) return back();
    const managerId = target.team ? target.team.managerId : target.id;
    if (!managerId || managerId === dragged.id || isBelow(data.people, managerId, dragged.id)) {
      dispatch(notify({ text: "Someone can't be moved below themselves.", tone: "error" }));
      return back();
    }
    ask({ type: "move", ids: [dragged.id], managerId, teamId: target.team?.id });
  };

  const trail = focusId ? chainTo(data, focusId) : [];
  const total = Object.keys(data.people).length;

  return (
    <Box ref={frame} sx={{ width: "100%", height: "100%" }}>
      <ReactFlow
        nodes={nodes} edges={edges} onNodesChange={onNodesChange} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
        onNodeDragStop={onDrop} nodesConnectable={false} onlyRenderVisibleElements minZoom={0.05} maxZoom={1.75}
        panOnScroll={false} zoomOnDoubleClick={false} proOptions={{ hideAttribution: true }} aria-label="Organization chart"
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="#d5dbe2" />
        {layout.length > 40 && <MiniMap pannable zoomable position="top-right" nodeColor={(n) => { const d = (n.data as CardData).node; return d.team ? "#9db4cf" : colorOf(data, d.person!.department); }} style={{ width: 200, height: 90, border: "1px solid #c9d1da", borderRadius: 8 }} />}

        <Panel position="top-left" style={{ right: 0, pointerEvents: "none" }}>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, "& > *": { pointerEvents: "auto" } }}>
            {focusId && (
              <Paper variant="outlined" sx={{ px: 1.5, py: 0.75 }}>
                <Breadcrumbs maxItems={4} aria-label="Shown part of the organization">
                  <Link component="button" variant="body2" onClick={() => dispatch(focusOn(null))}>Everyone</Link>
                  {trail.slice(0, -1).map((p) => <Link key={p.id} component="button" variant="body2" onClick={() => dispatch(focusOn(p.id))}>{p.name}</Link>)}
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>{data.people[focusId].name}'s group</Typography>
                </Breadcrumbs>
              </Paper>
            )}
            {arranging && <Alert severity="info" variant="outlined" sx={{ bgcolor: "background.paper", py: 0 }} onClose={() => setArranging(false)}>Drag someone onto their new manager or team. You confirm before anything changes.</Alert>}
          </Box>
        </Panel>

        <Panel position="bottom-center" style={{ width: "max-content", maxWidth: "calc(100% - 24px)" }}>
          <Paper variant="outlined" role="toolbar" aria-label="Chart controls" sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", justifyContent: "center", gap: 0.5, px: 1, py: 0.5 }}>
            <Tooltip title="Zoom out"><IconButton size="small" sx={noPhone} onClick={() => flow.zoomOut({ duration: 200 })} aria-label="Zoom out"><Remove /></IconButton></Tooltip>
            <Tooltip title="Zoom in"><IconButton size="small" sx={noPhone} onClick={() => flow.zoomIn({ duration: 200 })} aria-label="Zoom in"><Add /></IconButton></Tooltip>
            <Tooltip title="Fit to screen"><IconButton size="small" onClick={fit} aria-label="Fit to screen"><CenterFocusStrong /></IconButton></Tooltip>
            <Divider orientation="vertical" flexItem sx={{ mx: 0.5 }} />
            <Button size="small" startIcon={<UnfoldMore />} onClick={(e) => setMenu({ kind: "levels", at: e.currentTarget })}>Levels</Button>
            {me && <Button size="small" startIcon={<MyLocation />} onClick={() => { dispatch(revealPerson(me.id)); dispatch(selectPerson(me.id)); }}>Find me</Button>}
            <Button size="small" startIcon={<FileDownloadOutlined />} onClick={(e) => setMenu({ kind: "image", at: e.currentTarget })}>Save image</Button>
            {role === "admin" && <Button size="small" variant={arranging ? "contained" : "text"} sx={noPhone} startIcon={<OpenWith />} aria-pressed={arranging} onClick={() => setArranging(!arranging)}>Rearrange</Button>}
            <Divider orientation="vertical" flexItem sx={{ mx: 0.5 }} />
            <Tooltip title="Give each team its own card when a manager runs two or more">
              <FormControlLabel sx={{ mx: 0.5 }} control={<Switch size="small" checked={byTeam} onChange={(e) => dispatch(setByTeam(e.target.checked))} />} label={<Typography variant="body2">Group by team</Typography>} />
            </Tooltip>
          </Paper>
        </Panel>
      </ReactFlow>

      <Menu anchorEl={menu?.at} open={menu?.kind === "levels"} onClose={() => setMenu(null)}>
        <MenuItem onClick={() => showLevels(0)}>Top only</MenuItem>
        <MenuItem onClick={() => showLevels(1)}>1 level down</MenuItem>
        <MenuItem onClick={() => showLevels(2)}>2 levels down</MenuItem>
        <MenuItem onClick={() => showLevels(3)}>3 levels down</MenuItem>
        <MenuItem onClick={() => showLevels(1000)}>
          <ListItemText primary="All levels" secondary={total > 2000 ? "Large chart. Tip: open a person, then choose Show only their group in the ⋮ menu." : undefined} />
        </MenuItem>
      </Menu>
      <Menu anchorEl={menu?.at} open={menu?.kind === "image"} onClose={() => setMenu(null)}>
        <MenuItem onClick={() => void saveImage("png")}><ListItemText primary="PNG" secondary="For slides and documents" /></MenuItem>
        <MenuItem onClick={() => void saveImage("svg")}><ListItemText primary="SVG" secondary="Stays sharp when printed large" /></MenuItem>
      </Menu>
    </Box>
  );
}

export function OrganizationChart({ dialogOpen }: { dialogOpen: boolean }) {
  return <ReactFlowProvider><Chart dialogOpen={dialogOpen} /></ReactFlowProvider>;
}
