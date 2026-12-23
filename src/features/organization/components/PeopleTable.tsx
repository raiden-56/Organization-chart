import { useMemo, useState } from "react";
import type { KeyboardEvent, MouseEvent } from "react";
import { Alert, Autocomplete, Badge, Box, Button, Checkbox, Drawer, Link, MenuItem, Table, TableBody, TableCell, TableHead, TablePagination, TableRow, TableSortLabel, TextField, Typography, useMediaQuery, useTheme } from "@mui/material";
import { PersonAddOutlined, TuneOutlined } from "@mui/icons-material";
import type { Person, Team } from "../types/org";
import { useOrg } from "../hooks/useOrganization";
import { useAppSelector } from "../hooks/useRedux";
import { useUrlState } from "../hooks/useUrlState";
import { revealPerson, run, selectPerson, selectTeam } from "../store/organizationSlice";
import { closestPeople, colorOf, searchPeople } from "../model/view";
import { useDialogs } from "./dialogContext";
import { PersonAvatar, ScrollPaper, SearchField, Tag } from "./bits";
import { Shell } from "./Shell";
import { plural } from "../utils/text";

const SORTS = { name: "Name", department: "Department", location: "Location", manager: "Reports to", reports: "Direct reports" } as const;
type SortKey = keyof typeof SORTS;

const KINDS = [
  ["managers", "Managers"], ["multi", "Managers of several teams"], ["several", "People in several teams"],
  ["noteam", "People in no team"], ["open", "Open positions"], ["leave", "On leave"],
] as const;

/** The table follows the room it has, not the window: the details panel takes a third of it. */
const WIDE = "@container list (min-width: 940px)";
const MIDDLE = "@container list (min-width: 600px)";
const fromMiddle = { display: "none", [MIDDLE]: { display: "table-cell" } };
const onlyWide = { display: "none", [WIDE]: { display: "table-cell" } };

/** The searchable list of everyone. With `editable`, admins can also select and change several people at once. */
export function PeopleTable({ editable, onlyIds, onlyFrom = "the overview", onClearOnly }: { editable?: boolean; onlyIds?: string[]; onlyFrom?: string; onClearOnly?: () => void }) {
  const { data, index, dispatch } = useOrg();
  const ask = useDialogs();
  const openId = useAppSelector((s) => s.organization.selectedId);
  const phone = useMediaQuery(useTheme().breakpoints.down("sm"));
  const [view, setView] = useUrlState({ q: "", department: "", location: "", show: "", sort: "name", order: "up", page: "1", size: "25" });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [naming, setNaming] = useState(false);
  const { q, department, location, show } = view;
  const sort: SortKey = view.sort in SORTS ? (view.sort as SortKey) : "name";
  const down = view.order === "down";
  const size = [25, 50, 100].includes(Number(view.size)) ? Number(view.size) : 25;
  const change = (patch: Partial<typeof view>) => setView({ page: "1", ...patch });

  const rows = useMemo(() => {
    const only = onlyIds && new Set(onlyIds);
    const value = (p: Person): string | number => {
      if (sort === "reports") return index.reports.get(p.id)?.length ?? 0;
      if (sort === "manager") return p.managerId ? (data.people[p.managerId]?.name ?? "") : "";
      return p[sort];
    };
    const list = (q.trim() ? searchPeople(data, q) : Object.values(data.people)).filter((p) =>
      (!only || only.has(p.id)) && (!department || p.department === department) && (!location || p.location === location)
      && (!show
        || (show === "managers" && (index.reports.has(p.id) || index.teamsOf.has(p.id)))
        || (show === "multi" && (index.teamsOf.get(p.id)?.length ?? 0) > 1)
        || (show === "several" && p.teamIds.length > 1)
        || (show === "noteam" && p.teamIds.length === 0)
        || p.status === show));
    return list.sort((a, b) => {
      const x = value(a), y = value(b);
      const order = typeof x === "number" ? x - (y as number) : x.localeCompare(y as string);
      return (down ? -order : order) || a.name.localeCompare(b.name);
    });
  }, [data, index, q, department, location, show, sort, down, onlyIds]);
  const locations = useMemo(() => [...new Set(Object.values(data.people).map((p) => p.location).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [data]);
  const near = useMemo(() => (rows.length || !q.trim() ? [] : closestPeople(data, q)), [data, q, rows]);

  const at = Math.min(Math.max(0, (Number(view.page) || 1) - 1), Math.max(0, Math.ceil(rows.length / size) - 1));
  const shown = rows.slice(at * size, (at + 1) * size);
  const selected = [...picked].filter((id) => data.people[id]);
  const inView = useMemo(() => new Set(rows.map((p) => p.id)), [rows]);
  const outside = selected.filter((id) => !inView.has(id)).length;
  const active = [department, location, show].filter(Boolean).length;
  const clear = () => change({ q: "", department: "", location: "", show: "" });
  const toggle = (ids: string[], on: boolean) => setPicked((old) => {
    const next = new Set(old);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    return next;
  });
  const open = (id: string) => { dispatch(selectPerson(id)); dispatch(revealPerson(id)); };

  const head = (key: SortKey, sx?: object, align?: "right") => (
    <TableCell align={align} sx={sx} sortDirection={sort === key ? (down ? "desc" : "asc") : false}>
      <TableSortLabel active={sort === key} direction={sort === key && down ? "desc" : "asc"} onClick={() => change({ sort: key, order: (sort === key ? !down : key === "reports") ? "down" : "up" })}>{SORTS[key]}</TableSortLabel>
    </TableCell>
  );
  /** Up and down go from name to name, like in any list. */
  const onArrow = (e: KeyboardEvent<HTMLElement>) => {
    if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || !(e.target as HTMLElement).matches("[data-name-button]")) return;
    e.preventDefault();
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-name-button]")];
    all[all.indexOf(e.target as HTMLElement) + (e.key === "ArrowDown" ? 1 : -1)]?.focus();
  };
  const onRow = (e: MouseEvent, id: string) => {
    if ((e.target as HTMLElement).closest("button, a, input, label") || getSelection()?.toString()) return;
    open(id);
  };

  const teamLinks = (person: Person, teams: Team[]) => (
    <>
      {teams.slice(0, 2).map((t, i) => <span key={t.id}>{i > 0 && ", "}<Link component="button" variant="body2" color="inherit" onClick={() => dispatch(selectTeam(t.id))} sx={{ verticalAlign: "baseline", textAlign: "left" }}>{t.name}</Link></span>)}
      {teams.length > 2 && <> <Link component="button" variant="body2" aria-label={`${teams.length - 2} more teams of ${person.name}`} onClick={() => open(person.id)} sx={{ verticalAlign: "baseline" }}>+{teams.length - 2}</Link></>}
    </>
  );
  /** The teams someone runs come first: that is what people look a manager up for. */
  const teamsCell = (p: Person) => {
    const runs = index.teamsOf.get(p.id) ?? [];
    const member = p.teamIds.flatMap((t) => data.teams[t] ?? []).filter((t) => t.managerId !== p.id);
    return (
      <>
        {runs.length > 0 && <Box><Box component="span" sx={{ color: "text.secondary" }}>Runs </Box>{teamLinks(p, runs)}</Box>}
        {member.length > 0 && <Box>{runs.length > 0 && <Box component="span" sx={{ color: "text.secondary" }}>In </Box>}{teamLinks(p, member)}</Box>}
      </>
    );
  };

  const selects = (wide: boolean) => {
    const sx = wide ? { flex: "1 1 120px", maxWidth: 170 } : {};
    return (
      <>
        <Autocomplete size="small" options={Object.keys(data.departments).sort()} value={department || null} onChange={(_, v) => change({ department: v ?? "" })} sx={sx} renderInput={(p) => <TextField {...p} label="Department" />} />
        <Autocomplete size="small" options={locations} value={location || null} onChange={(_, v) => change({ location: v ?? "" })} sx={sx} renderInput={(p) => <TextField {...p} label="Location" />} />
        <TextField size="small" select label="Show" value={KINDS.some(([k]) => k === show) ? show : ""} onChange={(e) => change({ show: e.target.value })} sx={sx} slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}>
          <MenuItem value="">Everyone</MenuItem>
          {KINDS.map(([k, label]) => <MenuItem key={k} value={k}>{label}</MenuItem>)}
        </TextField>
      </>
    );
  };

  return (
    <>
      {onlyIds && <Alert severity="info" onClose={onClearOnly}>Showing {plural(onlyIds.length, "person", "people")} from {onlyFrom}. Close this to see everyone.</Alert>}
      <Box sx={{ display: "flex", flexWrap: { xs: "nowrap", sm: "wrap" }, gap: { xs: 1, sm: 1.5 }, alignItems: "center" }}>
        <SearchField label="Search name, title, team or place" value={q} onChange={(v) => change({ q: v })} />
        {phone ? (
          <Badge badgeContent={active} color="primary" sx={{ "& .MuiBadge-badge": { top: 4, right: 4 } }}><Button variant="outlined" startIcon={<TuneOutlined />} onClick={() => setFiltersOpen(true)} sx={{ height: 40 }}>Filters</Button></Badge>
        ) : selects(true)}
        {!phone && (q || active > 0) && <Button onClick={clear} sx={{ minWidth: 0 }}>Clear</Button>}
        {editable && !phone && <Button variant="contained" startIcon={<PersonAddOutlined />} onClick={() => ask({ type: "person", managerId: null })} sx={{ ml: "auto", height: 40 }}>Add person</Button>}
        {editable && phone && <Button variant="contained" aria-label="Add person" onClick={() => ask({ type: "person", managerId: null })} sx={{ height: 40, minWidth: 44, px: 0 }}><PersonAddOutlined /></Button>}
      </Box>
      {phone && (
        <Drawer anchor="bottom" open={filtersOpen} onClose={() => setFiltersOpen(false)} slotProps={{ paper: { role: "dialog", "aria-label": "Filters", sx: { borderRadius: "12px 12px 0 0" } } }}>
          <Box sx={{ p: 2, display: "grid", gap: 2 }}>
            <Typography component="h2" sx={{ fontWeight: 700 }}>Filters</Typography>
            {selects(false)}
            <TextField size="small" select label="Sort by" value={sort} onChange={(e) => change({ sort: e.target.value, order: e.target.value === "reports" ? "down" : "up" })}>
              {Object.entries(SORTS).map(([k, label]) => <MenuItem key={k} value={k}>{label}</MenuItem>)}
            </TextField>
            <Box sx={{ display: "flex", gap: 1, justifyContent: "flex-end" }}>
              <Button disabled={!active} onClick={() => change({ department: "", location: "", show: "" })}>Clear filters</Button>
              <Button variant="contained" onClick={() => setFiltersOpen(false)}>Show {plural(rows.length, "person", "people")}</Button>
            </Box>
          </Box>
        </Drawer>
      )}

      <ScrollPaper label="People" rows={shown.length} start={[at, size, q, department, location, show, sort, down].join()}
        top={editable && selected.length > 0 && (
          <Box role="region" aria-label="Selected people" sx={{ flexShrink: 0, px: 1.5, py: 1, display: "flex", flexWrap: "wrap", gap: 1, alignItems: "center", bgcolor: "chart.tint", borderBottom: 1, borderColor: "divider" }}>
            <Typography variant="body2" role="status"><strong>{selected.length.toLocaleString("en")} selected</strong>{outside > 0 && `, ${outside.toLocaleString("en")} not in this view`}</Typography>
            {rows.length > shown.length && shown.every((p) => picked.has(p.id)) && !rows.every((p) => picked.has(p.id)) && <Button size="small" onClick={() => toggle(rows.map((p) => p.id), true)}>Select all {rows.length.toLocaleString("en")}</Button>}
            <Box sx={{ flex: 1 }} />
            <Button size="small" variant="outlined" onClick={() => ask({ type: "move", ids: selected })}>Change manager</Button>
            <Button size="small" variant="outlined" onClick={() => setNaming(true)}>Change department</Button>
            <Button size="small" onClick={() => setPicked(new Set())}>Clear selection</Button>
          </Box>
        )}
        footer={<TablePagination component="div" count={rows.length} page={at} rowsPerPage={size} rowsPerPageOptions={phone ? [] : [25, 50, 100]} labelRowsPerPage="Per page" showFirstButton showLastButton
          onPageChange={(_, n) => setView({ page: String(n + 1) })} onRowsPerPageChange={(e) => change({ size: e.target.value })} />}>
        <Table size="small" onKeyDown={onArrow} sx={{
          tableLayout: "fixed", "& td, & th": { py: 1, overflow: "hidden" }, "& td": { textOverflow: "ellipsis" }, "& tbody tr": { cursor: "pointer" },
          "& tr[aria-current] > td": { bgcolor: "chart.tint" }, "& tr[aria-current] > td:first-of-type": { boxShadow: "inset 3px 0 0 var(--mui-palette-primary-main)" },
        }}>
          <TableHead>
            <TableRow>
              {editable && (
                <TableCell sx={{ width: 52, pl: 0.5, pr: 0 }}>
                  <Checkbox slotProps={{ input: { "aria-label": "Select everyone on this page" } }} checked={shown.length > 0 && shown.every((p) => picked.has(p.id))} indeterminate={shown.some((p) => picked.has(p.id)) && !shown.every((p) => picked.has(p.id))} onChange={(e) => toggle(shown.map((p) => p.id), e.target.checked)} />
                </TableCell>
              )}
              {head("name")}
              {head("department", { ...fromMiddle, width: "19%", [WIDE]: { width: "16%" } })}
              {head("location", { ...onlyWide, width: "12%" })}
              {head("manager", { ...fromMiddle, width: "19%", [WIDE]: { width: "14%" } })}
              <TableCell sx={{ ...fromMiddle, width: "26%", [WIDE]: { width: "22%" } }}>Teams</TableCell>
              {head("reports", { ...onlyWide, width: 142 }, "right")}
            </TableRow>
          </TableHead>
          <TableBody>
            {shown.map((p) => {
              const manager = p.managerId ? data.people[p.managerId] : undefined;
              const dot = <Box component="span" sx={{ display: "inline-block", width: 8, height: 8, mr: 1, borderRadius: "50%", bgcolor: colorOf(data, p.department), verticalAlign: "1px" }} />;
              return (
                <TableRow key={p.id} hover selected={picked.has(p.id)} aria-current={openId === p.id || undefined} onClick={(e) => onRow(e, p.id)}>
                  {editable && <TableCell sx={{ pl: 0.5, pr: 0 }}><Checkbox slotProps={{ input: { "aria-label": `Select ${p.name}` } }} checked={picked.has(p.id)} onChange={(e) => toggle([p.id], e.target.checked)} /></TableCell>}
                  <TableCell>
                    <Box sx={{ display: "flex", gap: 1.25, alignItems: "center" }}>
                      <PersonAvatar data={data} person={p} size={34} />
                      <Box sx={{ minWidth: 0 }}>
                        <Box sx={{ display: "flex", gap: 0.75, alignItems: "center", flexWrap: "wrap" }}>
                          <Link component="button" variant="body2" color="textPrimary" data-name-button onClick={() => open(p.id)} sx={{ fontWeight: 600, textAlign: "left" }}>{p.name}</Link>
                          {p.status === "leave" && <Tag tone="amber">On leave</Tag>}
                          {p.status === "open" && <Tag tone="amber">Open</Tag>}
                        </Box>
                        <Typography variant="body2" color="textSecondary" noWrap title={p.title} sx={{ fontSize: 13 }}>{p.title || "No job title"}</Typography>
                        <Box sx={{ fontSize: 13, color: "text.secondary", "& button": { fontSize: 13 }, [MIDDLE]: { display: "none" } }}>
                          {dot}{[p.department, p.location].filter(Boolean).join(", ")}
                          {manager && <Box>Reports to {manager.name}</Box>}
                          {index.teamsOf.has(p.id) && <Box>Runs {teamLinks(p, index.teamsOf.get(p.id)!)}</Box>}
                        </Box>
                      </Box>
                    </Box>
                  </TableCell>
                  <TableCell sx={fromMiddle}>
                    <Typography variant="body2" noWrap title={p.department}>{p.department && dot}{p.department}</Typography>
                    <Typography variant="body2" color="textSecondary" noWrap sx={{ fontSize: 13, pl: 2, [WIDE]: { display: "none" } }}>{p.location}</Typography>
                  </TableCell>
                  <TableCell sx={onlyWide}>{p.location}</TableCell>
                  <TableCell sx={fromMiddle}>{manager && <Link component="button" variant="body2" color="inherit" onClick={() => open(manager.id)} sx={{ textAlign: "left" }}>{manager.name}</Link>}</TableCell>
                  <TableCell sx={fromMiddle}>{teamsCell(p)}</TableCell>
                  <TableCell align="right" sx={{ ...onlyWide, fontVariantNumeric: "tabular-nums" }}>{index.reports.get(p.id)?.length ?? ""}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        {shown.length === 0 && (
          <Box sx={{ p: 5, textAlign: "center" }}>
            <Typography sx={{ fontWeight: 700 }}>Nobody matches</Typography>
            {near.length > 0 && <Typography variant="body2" sx={{ mt: 1 }}>Did you mean {near.map((p, i) => <span key={p.id}>{i > 0 && (i === near.length - 1 ? " or " : ", ")}<Link component="button" variant="body2" onClick={() => open(p.id)} sx={{ fontWeight: 600, verticalAlign: "baseline" }}>{p.name}</Link></span>)}?</Typography>}
            {(q || active > 0) && <Button onClick={clear} sx={{ mt: 1.5 }}>Clear search and filters</Button>}
          </Box>
        )}
      </ScrollPaper>
      {naming && <DepartmentDialog ids={selected} onClose={() => setNaming(false)} />}
    </>
  );
}

/** A department is chosen from the list. A new one is possible, but never by a slip of the keyboard. */
function DepartmentDialog({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const { data, dispatch } = useOrg();
  const [department, setDepartment] = useState<string | null>(null);
  const names = Object.keys(data.departments).sort();
  return (
    <Shell title={`Change department of ${plural(ids.length, "person", "people")}`} submit="Change department" disabled={!department} onClose={onClose}
      onSubmit={() => dispatch(run({ type: "setDepartment", ids, department: department! }))}>
      <Autocomplete options={names} value={department} onChange={(_, v) => setDepartment(v)}
        getOptionLabel={(d) => d} isOptionEqualToValue={(a, b) => a === b}
        filterOptions={(all, { inputValue }) => {
          const typed = inputValue.trim();
          const found = all.filter((d) => d.toLowerCase().includes(typed.toLowerCase()));
          return typed && !all.some((d) => d.toLowerCase() === typed.toLowerCase()) ? [...found, typed] : found;
        }}
        renderOption={({ key, ...props }, d) => <li key={key} {...props}>{names.includes(d) ? d : `Create new department "${d}"`}</li>}
        renderInput={(p) => <TextField {...p} autoFocus label="Department" helperText={department && !names.includes(department) ? "This will create a new department" : undefined} />} />
    </Shell>
  );
}
