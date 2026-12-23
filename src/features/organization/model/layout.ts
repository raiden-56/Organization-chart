import type { OrgData, Person, Team } from "../types/org";
import { groupReports, indexOrg } from "./view";

export const CARD_W = 260;
export const CARD_H = 108;
export const TEAM_H = 76;
const H_GAP = 48;
const V_GAP = 60;
const STACK_GAP = 16;
/** From this many reports without teams of their own, stack them instead of one very wide row. */
const STACK_FROM = 3;

export const teamKey = (id: string) => `team:${id}`;

export interface LayoutNode {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  person?: Person;
  team?: Team;
  /** For a team card: members reporting to this manager, and members reporting to someone else. */
  direct?: number;
  others?: number;
  parentId: string | null;
  /** Drawn in a column with its line coming in from the left. */
  stacked: boolean;
  canExpand: boolean;
  expanded: boolean;
}

interface Options {
  rootId?: string | null;
  expanded: Record<string, true>;
  byTeam: boolean;
}

interface Box {
  node: Omit<LayoutNode, "x" | "y">;
  width: number;
  branches: Box[];
  columns: Box[][];
}

/** Managers of two or more teams get a card per team; for one team the extra level would only add noise. */
export function showsTeams(data: OrgData, managerId: string, byTeam: boolean): boolean {
  return byTeam && (indexOrg(data).teamsOf.get(managerId)?.length ?? 0) > 1;
}

export function layoutOrg(data: OrgData, { rootId, expanded, byTeam }: Options): LayoutNode[] {
  const { roots, reports } = indexOrg(data);

  function personBox(p: Person, parentId: string | null): Box {
    const grouped = showsTeams(data, p.id, byTeam);
    const kids = reports.get(p.id) ?? [];
    const canExpand = kids.length > 0 || grouped;
    const open = canExpand && p.id in expanded;
    let children: Box[] = [];
    if (open && grouped) {
      const { groups, rest } = groupReports(data, p.id);
      children = [...groups.map((g) => teamBox(g.team, g.direct, g.others.length, p.id)), ...rest.map((r) => personBox(r, p.id))];
    } else if (open) children = kids.map((r) => personBox(r, p.id));
    return measure({ id: p.id, w: CARD_W, h: CARD_H, person: p, parentId, stacked: false, canExpand, expanded: open }, children);
  }

  function teamBox(team: Team, direct: Person[], others: number, parentId: string): Box {
    const id = teamKey(team.id);
    const open = direct.length > 0 && id in expanded;
    return measure(
      { id, w: CARD_W, h: TEAM_H, team, direct: direct.length, others, parentId, stacked: false, canExpand: direct.length > 0, expanded: open },
      open ? direct.map((r) => personBox(r, id)) : [],
    );
  }

  function measure(node: Box["node"], children: Box[]): Box {
    const leaves = children.filter((c) => c.node.person && !c.node.canExpand);
    const stack = leaves.length >= STACK_FROM;
    const branches = stack ? children.filter((c) => !leaves.includes(c)) : children;
    const columns: Box[][] = [];
    if (stack) {
      const perColumn = Math.max(4, Math.ceil(Math.sqrt(leaves.length * 2.4)));
      for (let i = 0; i < leaves.length; i += perColumn) columns.push(leaves.slice(i, i + perColumn));
      columns.flat().forEach((c) => { c.node.stacked = true; });
    }
    const widths = [...branches.map((b) => b.width), ...columns.map(() => CARD_W)];
    const width = widths.reduce((sum, w) => sum + w, 0) + Math.max(0, widths.length - 1) * H_GAP;
    return { node, width: Math.max(node.w, width), branches, columns };
  }

  const out: LayoutNode[] = [];
  function place(box: Box, x: number, y: number) {
    out.push({ ...box.node, x: x + box.width / 2 - box.node.w / 2, y });
    const inner = [...box.branches.map((b) => b.width), ...box.columns.map(() => CARD_W)];
    const used = inner.reduce((sum, w) => sum + w, 0) + Math.max(0, inner.length - 1) * H_GAP;
    let left = x + (box.width - used) / 2;
    const top = y + box.node.h + V_GAP;
    for (const b of box.branches) {
      place(b, left, top);
      left += b.width + H_GAP;
    }
    for (const column of box.columns) {
      column.forEach((leaf, i) => out.push({ ...leaf.node, x: left, y: top + i * (CARD_H + STACK_GAP) }));
      left += CARD_W + H_GAP;
    }
  }

  const start = rootId && data.people[rootId] ? [data.people[rootId]] : roots;
  let left = 0;
  for (const p of start) {
    const box = personBox(p, null);
    place(box, left, 0);
    left += box.width + H_GAP * 2;
  }
  return out;
}

/** One line from parent to child, shared by the screen and the image export. */
export function linePath(sx: number, sy: number, tx: number, ty: number, stacked: boolean): string {
  const midY = sy + V_GAP / 2;
  if (stacked) return `M${sx},${sy} V${midY} H${tx - 20} V${ty} H${tx}`;
  return Math.abs(sx - tx) < 1 ? `M${sx},${sy} V${ty}` : `M${sx},${sy} V${midY} H${tx} V${ty}`;
}

/** Everything that has to be open to show `depth` levels below the starting point. */
export function expandTo(data: OrgData, rootId: string | null, depth: number): Record<string, true> {
  const { roots, reports, teamsOf } = indexOrg(data);
  const out: Record<string, true> = {};
  let level = rootId && data.people[rootId] ? [data.people[rootId]] : roots;
  for (let d = 0; d < depth && level.length; d++) {
    const below: Person[] = [];
    for (const p of level) {
      const kids = reports.get(p.id) ?? [];
      if (!kids.length && !teamsOf.has(p.id)) continue;
      out[p.id] = true;
      teamsOf.get(p.id)?.forEach((t) => { out[teamKey(t.id)] = true; });
      for (const k of kids) below.push(k);
    }
    level = below;
  }
  return out;
}

/** How many levels the chart has below its starting point, including the first. */
export function countLevels(data: OrgData, rootId: string | null): number {
  const { roots, reports } = indexOrg(data);
  let level = rootId && data.people[rootId] ? [data.people[rootId]] : roots;
  let n = 0;
  for (; level.length; n++) level = level.flatMap((p) => reports.get(p.id) ?? []);
  return n;
}

/** How far the chart is open: `deepest` is the lowest level in sight, `full` the lowest one with nobody left out. */
export function openLevels(nodes: LayoutNode[]): { full: number; deepest: number } {
  const at = new Map<string, number>();
  const byId = new Map(nodes.map((n) => [n.id, n]));
  // A team card sits between a manager and their people, and isn't a level of its own.
  const levelOf = (n: LayoutNode): number => {
    const known = at.get(n.id);
    if (known !== undefined) return known;
    const parent = n.parentId ? byId.get(n.parentId) : undefined;
    const level = (parent ? levelOf(parent) : 0) + (n.person ? 1 : 0);
    at.set(n.id, level);
    return level;
  };
  let deepest = 0, full = Infinity;
  for (const n of nodes) {
    deepest = Math.max(deepest, levelOf(n));
    if (n.canExpand && !n.expanded) full = Math.min(full, levelOf(n));
  }
  return { full: Math.min(full, deepest), deepest };
}

const escapeXml = (s: string) => s.replace(/\p{Cc}/gu, " ").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const clip = (s: string, n: number) => (Array.from(s).length > n ? `${Array.from(s).slice(0, n - 1).join("")}…` : s);

/** A standalone picture of the chart as it is currently expanded, for slides and documents. */
export function toSvg(nodes: LayoutNode[], title: string, color: (department: string) => string): { svg: string; width: number; height: number } {
  const pad = 40;
  const minX = Math.min(...nodes.map((n) => n.x)) - pad;
  const width = Math.max(...nodes.map((n) => n.x + n.w)) + pad - minX;
  const height = Math.max(...nodes.map((n) => n.y + n.h)) + pad * 2 + 30;
  const at = new Map(nodes.map((n) => [n.id, n]));
  const text = (x: number, y: number, size: number, weight: number, fill: string, value: string) =>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}">${escapeXml(value)}</text>`;
  const lines = nodes.flatMap((n) => {
    const p = n.parentId ? at.get(n.parentId) : undefined;
    if (!p) return [];
    const path = linePath(p.x + p.w / 2, p.y + p.h, n.stacked ? n.x : n.x + n.w / 2, n.stacked ? n.y + n.h / 2 : n.y, n.stacked);
    return [`<path d="${path}" fill="none" stroke="#a9b4c0" stroke-width="1.5"/>`];
  });
  const cards = nodes.map((n) => {
    const c = color(n.person?.department ?? n.team?.department ?? "");
    const rect = `<rect x="${n.x}" y="${n.y}" width="${n.w}" height="${n.h}" rx="8" fill="${n.team ? "#eef2f7" : "#fff"}" stroke="#ccd4dd"/>`;
    if (n.team) return rect + text(n.x + 16, n.y + 32, 14, 700, "#1b2733", clip(n.team.name, 28)) + text(n.x + 16, n.y + 54, 12, 400, "#55616e", `Team, ${(n.direct ?? 0) + (n.others ?? 0)} people`);
    const p = n.person!;
    return rect + `<rect x="${n.x}" y="${n.y + 12}" width="4" height="${n.h - 24}" rx="2" fill="${c}"/>`
      + text(n.x + 18, n.y + 34, 14, 700, "#1b2733", clip(p.name, 28)) + text(n.x + 18, n.y + 56, 12, 400, "#55616e", clip(p.title, 36))
      + text(n.x + 18, n.y + 82, 11, 600, c, clip(p.department, 34));
  });
  return {
    width, height,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${minX} ${-pad - 30} ${width} ${height}" font-family="Segoe UI, Arial, sans-serif"><rect x="${minX}" y="${-pad - 30}" width="${width}" height="${height}" fill="#fff"/>${text(minX + pad, -30, 18, 700, "#1b2733", title)}${lines.join("")}${cards.join("")}</svg>`,
  };
}
