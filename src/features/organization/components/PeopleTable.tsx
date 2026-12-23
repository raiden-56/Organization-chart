import { useMemo, useState } from "react";
import { Alert, Autocomplete, Box, Button, Checkbox, Link, MenuItem, Paper, Table, TableBody, TableCell, TableContainer, TableHead, TablePagination, TableRow, TableSortLabel, TextField, Typography } from "@mui/material";
import { PersonAddOutlined } from "@mui/icons-material";
import type { Person } from "../types/org";
import { useOrg } from "../hooks/useOrganization";
import { change, revealPerson, selectPerson, selectTeam } from "../store/organizationSlice";
import { searchPeople } from "../model/view";
import { updatePerson } from "../model/ops";
import { useDialogs } from "./dialogContext";
import { PersonAvatar, Tag } from "./bits";
import { plural } from "../utils/text";

type SortKey = "name" | "title" | "department" | "manager" | "reports";

/** The searchable list of everyone. With `editable`, admins can also select and change several people at once. */
export function PeopleTable({ editable, onlyIds, onClearOnly }: { editable?: boolean; onlyIds?: string[]; onClearOnly?: () => void }) {
  const { data, index, dispatch } = useOrg();
  const ask = useDialogs();
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("");
  const [kind, setKind] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; down: boolean }>({ key: "name", down: false });
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(25);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulkDept, setBulkDept] = useState("");

  const rows = useMemo(() => {
    const only = onlyIds && new Set(onlyIds);
    const value = (p: Person): string | number => {
      if (sort.key === "reports") return index.reports.get(p.id)?.length ?? 0;
      if (sort.key === "manager") return p.managerId ? (data.people[p.managerId]?.name ?? "") : "";
      return p[sort.key];
    };
    const list = (query.trim() ? searchPeople(data, query) : Object.values(data.people)).filter((p) =>
      (!only || only.has(p.id)) && (!department || p.department === department)
      && (!kind
        || (kind === "managers" && (index.reports.has(p.id) || index.teamsOf.has(p.id)))
        || (kind === "multi" && (index.teamsOf.get(p.id)?.length ?? 0) > 1)
        || (kind === "several" && p.teamIds.length > 1)
        || (kind === "noteam" && p.teamIds.length === 0)
        || p.status === kind));
    return list.sort((a, b) => {
      const x = value(a), y = value(b);
      const order = typeof x === "number" ? x - (y as number) : x.localeCompare(y as string);
      return sort.down ? -order : order;
    });
  }, [data, index, query, department, kind, sort, onlyIds]);

  const at = Math.min(page, Math.max(0, Math.ceil(rows.length / size) - 1));
  const shown = rows.slice(at * size, (at + 1) * size);
  const selected = [...picked].filter((id) => data.people[id]);
  const filtered = Boolean(query || department || kind);
  const reset = (run: () => void) => { run(); setPage(0); };
  const toggle = (ids: string[], on: boolean) => setPicked((old) => {
    const next = new Set(old);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    return next;
  });
  const head = (key: SortKey, label: string) => (
    <TableSortLabel active={sort.key === key} direction={sort.key === key && sort.down ? "desc" : "asc"} onClick={() => setSort({ key, down: sort.key === key ? !sort.down : key === "reports" })}>{label}</TableSortLabel>
  );

  return (
    <Box>
      {onlyIds && <Alert severity="info" sx={{ mb: 2 }} onClose={onClearOnly}>Showing {plural(onlyIds.length, "person", "people")} from the overview. Close this to see everyone.</Alert>}
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5, mb: 2, alignItems: "center" }}>
        <TextField size="small" label="Filter" placeholder="Name, title, team…" value={query} onChange={(e) => reset(() => setQuery(e.target.value))} sx={{ width: 240 }} />
        <TextField size="small" select label="Department" value={department} onChange={(e) => reset(() => setDepartment(e.target.value))} sx={{ width: 190 }}>
          <MenuItem value="">All departments</MenuItem>
          {Object.keys(data.departments).sort().map((d) => <MenuItem key={d} value={d}>{d}</MenuItem>)}
        </TextField>
        <TextField size="small" select label="Show" value={kind} onChange={(e) => reset(() => setKind(e.target.value))} sx={{ width: 220 }}>
          <MenuItem value="">Everyone</MenuItem>
          <MenuItem value="managers">Managers</MenuItem>
          <MenuItem value="multi">Managers of several teams</MenuItem>
          <MenuItem value="several">People in several teams</MenuItem>
          <MenuItem value="noteam">People in no team</MenuItem>
          <MenuItem value="open">Open positions</MenuItem>
          <MenuItem value="leave">On leave</MenuItem>
        </TextField>
        {filtered && <Button onClick={() => reset(() => { setQuery(""); setDepartment(""); setKind(""); })}>Clear</Button>}
        <Box sx={{ flex: 1 }} />
        {editable && <Button variant="contained" startIcon={<PersonAddOutlined />} onClick={() => ask({ type: "person", managerId: null })}>Add person</Button>}
      </Box>

      {editable && selected.length > 0 && (
        <Paper variant="outlined" sx={{ p: 1.5, mb: 2, display: "flex", flexWrap: "wrap", gap: 1.5, alignItems: "center", bgcolor: "#eef4fc" }}>
          <Typography variant="body2" sx={{ fontWeight: 700 }}>{selected.length} selected</Typography>
          <Button size="small" variant="outlined" onClick={() => ask({ type: "move", ids: selected })}>Change manager</Button>
          <Autocomplete size="small" freeSolo options={Object.keys(data.departments)} inputValue={bulkDept} onInputChange={(_, v) => setBulkDept(v)} sx={{ width: 200, bgcolor: "background.paper" }} renderInput={(p) => <TextField {...p} label="New department" />} />
          <Button size="small" variant="outlined" disabled={!bulkDept.trim()} onClick={() => {
            const name = bulkDept.trim();
            dispatch(change((d) => selected.reduce((acc, id) => updatePerson(acc, id, { department: name }), d), `Moved ${plural(selected.length, "person", "people")} to ${name}`));
            setBulkDept("");
          }}>Set department</Button>
          <Button size="small" onClick={() => setPicked(new Set())}>Clear selection</Button>
        </Paper>
      )}

      <Paper variant="outlined">
        <TableContainer>
          <Table size="small" sx={{ "& td, & th": { py: 1 }, "& th": { fontWeight: 700, whiteSpace: "nowrap" } }}>
            <TableHead>
              <TableRow>
                {editable && (
                  <TableCell padding="checkbox">
                    <Checkbox slotProps={{ input: { "aria-label": "Select everyone on this page" } }} checked={shown.length > 0 && shown.every((p) => picked.has(p.id))} indeterminate={shown.some((p) => picked.has(p.id)) && !shown.every((p) => picked.has(p.id))} onChange={(e) => toggle(shown.map((p) => p.id), e.target.checked)} />
                  </TableCell>
                )}
                <TableCell>{head("name", "Name")}</TableCell>
                <TableCell sx={{ display: { xs: "none", sm: "table-cell" } }}>{head("department", "Department")}</TableCell>
                <TableCell sx={{ display: { xs: "none", sm: "table-cell" } }}>{head("manager", "Reports to")}</TableCell>
                <TableCell sx={{ display: { xs: "none", lg: "table-cell" } }}>Teams</TableCell>
                <TableCell align="right" sx={{ display: { xs: "none", md: "table-cell" } }}>{head("reports", "Direct reports")}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {shown.map((p) => {
                const manages = index.teamsOf.get(p.id)?.length ?? 0;
                return (
                  <TableRow key={p.id} hover selected={picked.has(p.id)}>
                    {editable && <TableCell padding="checkbox"><Checkbox slotProps={{ input: { "aria-label": `Select ${p.name}` } }} checked={picked.has(p.id)} onChange={(e) => toggle([p.id], e.target.checked)} /></TableCell>}
                    <TableCell>
                      <Box sx={{ display: "flex", gap: 1.25, alignItems: "center" }}>
                        <PersonAvatar data={data} person={p} size={32} />
                        <Box sx={{ minWidth: 0 }}>
                          <Box sx={{ display: "flex", gap: 0.75, alignItems: "center", flexWrap: "wrap" }}>
                            <Link component="button" variant="body2" sx={{ fontWeight: 600, textAlign: "left" }} onClick={() => { dispatch(selectPerson(p.id)); dispatch(revealPerson(p.id)); }}>{p.name}</Link>
                            {manages > 1 && <Tag tone="blue">Manages {manages} teams</Tag>}
                            {p.status === "leave" && <Tag tone="amber">On leave</Tag>}
                            {p.status === "open" && <Tag tone="amber">Open</Tag>}
                          </Box>
                          <Typography variant="caption" color="textSecondary">{p.title || "No job title"}</Typography>
                        </Box>
                      </Box>
                    </TableCell>
                    <TableCell sx={{ display: { xs: "none", sm: "table-cell" } }}>{p.department}</TableCell>
                    <TableCell sx={{ display: { xs: "none", sm: "table-cell" } }}>{p.managerId ? data.people[p.managerId]?.name : ""}</TableCell>
                    <TableCell sx={{ display: { xs: "none", lg: "table-cell" } }}>
                      {p.teamIds.flatMap((t) => data.teams[t] ?? []).map((t, i) => <span key={t.id}>{i > 0 && ", "}<Link component="button" variant="body2" color="inherit" onClick={() => dispatch(selectTeam(t.id))}>{t.name}</Link></span>)}
                    </TableCell>
                    <TableCell align="right" sx={{ display: { xs: "none", md: "table-cell" }, fontVariantNumeric: "tabular-nums" }}>{index.reports.get(p.id)?.length ?? ""}</TableCell>
                  </TableRow>
                );
              })}
              {shown.length === 0 && <TableRow><TableCell colSpan={6} sx={{ py: "48px !important", textAlign: "center" }}><Typography color="textSecondary">Nobody matches these filters.</Typography></TableCell></TableRow>}
            </TableBody>
          </Table>
        </TableContainer>
        <TablePagination component="div" count={rows.length} page={at} rowsPerPage={size} rowsPerPageOptions={[25, 50, 100]} labelRowsPerPage="Per page" onPageChange={(_, n) => setPage(n)} onRowsPerPageChange={(e) => reset(() => setSize(Number(e.target.value)))} />
      </Paper>
    </Box>
  );
}
