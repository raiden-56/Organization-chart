import { useMemo, useRef, useState } from "react";
import type { DragEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Alert, Box, Button, Checkbox, CircularProgress, FormControlLabel, MenuItem, Paper, Radio, RadioGroup, Step, StepLabel, Stepper, Tab, Table, TableBody, TableCell, TableHead, TableRow, Tabs, TextField, Typography } from "@mui/material";
import { UploadFileOutlined } from "@mui/icons-material";
import { useOrg } from "../hooks/useOrganization";
import { focusOn, notify, run as edit, setExpanded } from "../store/organizationSlice";
import { FIELDS, findHeader, guessMapping, isTeamsTab, parseText, planImport } from "../model/sheet";
import type { Field, ImportMode, ImportPlan, Mapping, SheetTab } from "../model/sheet";
import { download, exportCsv, exportExcel, exportTemplate, readFile } from "../model/files";
import { expandTo } from "../model/layout";
import { diff } from "../model/ops";
import { PersonPicker } from "./PersonPicker";
import { ScrollPaper, Tag } from "./bits";
import { plural } from "../utils/text";

const PREVIEW = 200;

interface Loaded { name: string; tabs: SheetTab[]; tab: number; header: number; mapping: Mapping }

function load(name: string, tabs: SheetTab[], tab?: number): Loaded {
  const best = tab ?? tabs.reduce((at, t, i) => {
    const hits = (x: SheetTab) => (isTeamsTab(x) ? 0 : Object.keys(guessMapping(x.rows[findHeader(x.rows)] ?? [])).length);
    return hits(t) > hits(tabs[at]) ? i : at;
  }, 0);
  const header = findHeader(tabs[best].rows);
  return { name, tabs, tab: best, header, mapping: guessMapping(tabs[best].rows[header] ?? []) };
}

export function ImportWizard() {
  const { data, doc, dispatch } = useOrg();
  const navigate = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState(0);
  const [file, setFile] = useState<Loaded | null>(null);
  const [mode, setMode] = useState<ImportMode>("update");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [paste, setPaste] = useState("");

  const run = async (job: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await job(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const take = (tabs: SheetTab[], name: string) => {
    if (!tabs.some((t) => t.rows.some((r) => r.some(Boolean)))) throw new Error("There is nothing in this file.");
    setFile(load(name, tabs));
    setStep(1);
  };
  const upload = (f?: File) => { if (f) void run(async () => take(await readFile(f), f.name)); };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files[0]); };

  return (
    <>
      <Stepper activeStep={step} sx={{ mb: 0.5, width: "100%", maxWidth: 640 }}>
        {["Choose a file", "Match columns", "Review and save"].map((l) => <Step key={l}><StepLabel>{l}</StepLabel></Step>)}
      </Stepper>
      {error && <Alert severity="error">{error}</Alert>}

      {step === 0 && (
        <Box sx={{ display: "grid", gap: 3, gridTemplateColumns: { md: "3fr 2fr" }, alignItems: "start" }}>
          <Box sx={{ display: "grid", gap: 2 }}>
            <Paper variant="outlined" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={onDrop}
              sx={{ p: 5, textAlign: "center", borderStyle: "dashed", borderColor: over ? "primary.main" : "chart.line", bgcolor: over ? "chart.tint" : undefined }}>
              {busy ? <CircularProgress size={32} aria-label="Reading file" /> : <UploadFileOutlined color="action" sx={{ fontSize: 40 }} />}
              <Typography sx={{ fontWeight: 700, mt: 1 }}>Drop an Excel or CSV file here</Typography>
              <Typography variant="body2" color="textSecondary" sx={{ mb: 2 }}>From this app, your HR system or your own spreadsheet</Typography>
              <Button variant="contained" onClick={() => input.current?.click()} disabled={busy}>Choose file</Button>
              <input ref={input} type="file" hidden accept=".xlsx,.xlsm,.xls,.csv,.tsv,.txt" data-testid="import-file" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ""; }} />
            </Paper>
            <Box>
              <TextField fullWidth multiline minRows={3} maxRows={8} label="Or paste cells from Excel or Google Sheets" placeholder="Include the header row" value={paste} onChange={(e) => setPaste(e.target.value)} />
              <Button sx={{ mt: 1 }} variant="outlined" disabled={!paste.trim()} onClick={() => void run(async () => take([{ name: "Pasted cells", rows: parseText(paste) }], "Pasted cells"))}>Use pasted cells</Button>
            </Box>
          </Box>
          <Box sx={{ display: "grid", gap: 2 }}>
            <Paper variant="outlined" sx={{ p: 2.5 }}>
              <Typography sx={{ fontWeight: 700 }}>Edit the current chart in Excel</Typography>
              <Typography variant="body2" color="textSecondary" sx={{ mb: 1.5 }}>Includes a People sheet and a Teams sheet. Change what you need and bring it back here.</Typography>
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                <Button variant="outlined" onClick={() => void run(() => exportExcel(data))}>Download Excel</Button>
                <Button onClick={() => exportCsv(data)}>Download CSV</Button>
              </Box>
            </Paper>
            <Paper variant="outlined" sx={{ p: 2.5 }}>
              <Typography sx={{ fontWeight: 700 }}>Start from an empty template</Typography>
              <Typography variant="body2" color="textSecondary" sx={{ mb: 1.5 }}>Has the right columns and a sheet that explains each one.</Typography>
              <Button variant="outlined" onClick={() => void run(exportTemplate)}>Download template</Button>
            </Paper>
          </Box>
        </Box>
      )}

      {step === 1 && file && <MatchStep file={file} setFile={setFile} mode={mode} setMode={setMode} onBack={() => setStep(0)} onNext={() => setStep(2)} />}
      {step === 2 && file && (
        <ReviewStep file={file} mode={mode} onBack={() => setStep(1)} onApply={async (plan, adminId) => {
          const next = adminId ? { ...plan.next, adminIds: [adminId] } : plan.next;
          // Read the other way round, "what to put back" is what the file changes.
          const result = await dispatch(edit({ type: "import", rev: doc.rev, after: diff(next, data), file: file.name.slice(0, 200) }));
          if (!result.ok) { dispatch(notify({ text: result.error, tone: "error" })); return; }
          dispatch(focusOn(null));
          dispatch(setExpanded(expandTo(plan.next, null, 1)));
          navigate("/organization");
        }} />
      )}
    </>
  );
}

function MatchStep({ file, setFile, mode, setMode, onBack, onNext }: {
  file: Loaded; setFile: (f: Loaded) => void; mode: ImportMode; setMode: (m: ImportMode) => void; onBack: () => void; onNext: () => void;
}) {
  const rows = file.tabs[file.tab].rows;
  const header = rows[file.header] ?? [];
  const sample = (at?: number) => (at === undefined ? "" : rows.slice(file.header + 1).map((r) => r[at]).filter(Boolean).slice(0, 3).join(", "));
  const set = (field: Field, value: string) => {
    const mapping = { ...file.mapping };
    if (value === "") delete mapping[field];
    else mapping[field] = Number(value);
    setFile({ ...file, mapping });
  };
  return (
    <>
      <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap" }}>
        {file.tabs.length > 1 && (
          <TextField select size="small" label="Sheet with people" value={file.tab} onChange={(e) => setFile(load(file.name, file.tabs, Number(e.target.value)))} sx={{ minWidth: 200 }}>
            {file.tabs.map((t, i) => <MenuItem key={i} value={i}>{t.name}</MenuItem>)}
          </TextField>
        )}
        <TextField select size="small" label="Header row" value={file.header} sx={{ minWidth: 260 }}
          onChange={(e) => { const h = Number(e.target.value); setFile({ ...file, header: h, mapping: guessMapping(rows[h]) }); }}>
          {rows.slice(0, 15).map((r, i) => <MenuItem key={i} value={i}>Row {i + 1}: {r.filter(Boolean).slice(0, 3).join(", ").slice(0, 50) || "empty"}</MenuItem>)}
        </TextField>
      </Box>
      <ScrollPaper label="Columns to match" rows={FIELDS.length}>
        <Table size="small">
          <TableHead><TableRow><TableCell>In the chart</TableCell><TableCell>Column in your file</TableCell><TableCell>First values</TableCell></TableRow></TableHead>
          <TableBody>
            {FIELDS.map((f) => (
              <TableRow key={f.key}>
                <TableCell><Typography variant="body2" sx={{ fontWeight: 600 }}>{f.label}{f.key === "name" && " (required)"}</Typography><Typography variant="caption" color="textSecondary">{f.hint}</Typography></TableCell>
                <TableCell>
                  <TextField select size="small" value={file.mapping[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} sx={{ width: { xs: 160, sm: 240 } }} slotProps={{ select: { displayEmpty: true }, htmlInput: { "aria-label": `Column for ${f.label}` } }}>
                    <MenuItem value=""><Box component="span" sx={{ color: "text.secondary" }}>Not in my file</Box></MenuItem>
                    {header.map((h, i) => <MenuItem key={i} value={i}>{h || `Column ${i + 1}`}</MenuItem>)}
                  </TextField>
                </TableCell>
                <TableCell><Typography variant="body2" color="textSecondary" noWrap sx={{ maxWidth: 320 }}>{sample(file.mapping[f.key])}</Typography></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </ScrollPaper>
      {file.tabs.some((t, i) => i !== file.tab && isTeamsTab(t)) && <Alert severity="info">The Teams sheet in this file will be used for team names and team managers.</Alert>}
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, justifyContent: "space-between", alignItems: "flex-end" }}>
      <Box>
        <Typography id="import-mode" sx={{ fontWeight: 700 }}>What is in this file?</Typography>
        <RadioGroup aria-labelledby="import-mode" value={mode} onChange={(e) => setMode(e.target.value as ImportMode)}>
          <FormControlLabel value="update" control={<Radio size="small" />} label="Additions and changes. People who aren't in the file stay as they are." />
          <FormControlLabel value="replace" control={<Radio size="small" />} label="The whole organization. People who aren't in the file are removed." />
        </RadioGroup>
      </Box>
      <Box sx={{ display: "flex", gap: 1 }}>
        <Button onClick={onBack}>Back</Button>
        <Button variant="contained" onClick={onNext} disabled={file.mapping.name === undefined}>Review changes</Button>
      </Box>
      </Box>
    </>
  );
}

function ReviewStep({ file, mode, onBack, onApply }: { file: Loaded; mode: ImportMode; onBack: () => void; onApply: (plan: ImportPlan, adminId: string | null) => Promise<void> }) {
  const { data } = useOrg();
  const [skip, setSkip] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [adminId, setAdminId] = useState<string | null>(null);
  const plan = useMemo(() => planImport(data, file.tabs[file.tab].rows, file.header, file.mapping, file.tabs.find((t, i) => i !== file.tab && isTeamsTab(t))?.rows ?? null, { mode }), [data, file, mode]);
  const errors = plan.issues.filter((i) => i.level === "error").sort((a, b) => (a.row ?? 0) - (b.row ?? 0));
  const warnings = plan.issues.filter((i) => i.level === "warning");
  const fatal = errors.some((i) => i.row === null);
  const people = Object.keys(data.people).length;
  const manyRemoved = plan.removed.length >= 5 && plan.removed.length > people * 0.1;
  const teamChanges = plan.newTeams.length + plan.removedTeams.length + Object.values(plan.next.teams).filter((t) => {
    const b = data.teams[t.id];
    return b && (b.name !== t.name || b.managerId !== t.managerId || b.description !== t.description || b.department !== t.department);
  }).length;
  const nothing = plan.added.length + plan.changed.length + plan.removed.length + teamChanges === 0;
  const [tab, setTab] = useState(errors.length ? "issues" : plan.changed.length ? "changed" : plan.added.length ? "added" : "issues");
  const ready = !fatal && !nothing && (!errors.length || skip) && (!manyRemoved || sure) && (!plan.needsAdmin || adminId);

  const tabs = [
    ["issues", `Problems (${plan.issues.length})`], ["added", `Added (${plan.added.length})`], ["changed", `Changed (${plan.changed.length})`],
    ["removed", `Removed (${plan.removed.length})`], ["teams", `Teams (${teamChanges})`],
  ];
  const saveIssues = () => download(new Blob([`\ufeffRow,Type,Problem\r\n${plan.issues.map((i) => `${i.row ?? ""},${i.level},"${i.message.replace(/"/g, '""')}"`).join("\r\n")}`], { type: "text/csv" }), "import-problems.csv");

  return (
    <>
      <Typography>
        {plural(plan.rows, "row")} read from {file.name}. {nothing && !errors.length ? "Everything already matches the chart, so there is nothing to save." : `${plural(plan.unchanged, "person stays", "people stay")} the same.`}
        {plan.newDepartments.length > 0 && ` New departments: ${plan.newDepartments.join(", ")}.`}
      </Typography>
      {errors.length > 0 && (
        <Alert severity="error" action={<Button color="inherit" size="small" onClick={saveIssues}>Save list</Button>}>
          {plural(errors.length, "problem")} to fix. Correct your file and choose it again{fatal ? "." : ", or continue without the affected values."}
        </Alert>
      )}
      <ScrollPaper label="What would change" start={tab} rows={{ issues: plan.issues.length, added: plan.added.length, changed: plan.changed.length, removed: plan.removed.length, teams: teamChanges }[tab]!}
        top={<Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" sx={{ flexShrink: 0, borderBottom: 1, borderColor: "divider" }}>{tabs.map(([v, l]) => <Tab key={v} value={v} label={l} />)}</Tabs>}>
          <Table size="small">
            <TableBody>
              {tab === "issues" && [...errors, ...warnings].slice(0, PREVIEW).map((i, n) => (
                <TableRow key={n}><TableCell sx={{ width: 90 }}>{i.row ? `Row ${i.row}` : "File"}</TableCell><TableCell sx={{ width: 90 }}><Tag tone={i.level === "error" ? "red" : "amber"}>{i.level === "error" ? "Fix" : "Check"}</Tag></TableCell><TableCell>{i.message}</TableCell></TableRow>
              ))}
              {tab === "added" && plan.added.slice(0, PREVIEW).map((p) => (
                <TableRow key={p.id}><TableCell sx={{ fontWeight: 600 }}>{p.name}</TableCell><TableCell>{p.title}</TableCell><TableCell>{p.department}</TableCell><TableCell>{p.managerId ? `Reports to ${plan.next.people[p.managerId].name}` : "Top of the chart"}</TableCell></TableRow>
              ))}
              {tab === "changed" && plan.changed.slice(0, PREVIEW).map((c) => (
                <TableRow key={c.person.id}><TableCell sx={{ fontWeight: 600, verticalAlign: "top" }}>{c.person.name}</TableCell><TableCell>{c.fields.map((f) => <div key={f.label}><Box component="span" sx={{ color: "text.secondary" }}>{f.label}: {f.from} → </Box>{f.to}</div>)}</TableCell></TableRow>
              ))}
              {tab === "removed" && plan.removed.slice(0, PREVIEW).map((p) => <TableRow key={p.id}><TableCell sx={{ fontWeight: 600 }}>{p.name}</TableCell><TableCell>{p.title}</TableCell><TableCell>{p.department}</TableCell></TableRow>)}
              {tab === "teams" && [
                ...plan.newTeams.map((t) => <TableRow key={t.id}><TableCell sx={{ width: 90 }}><Tag tone="green">New</Tag></TableCell><TableCell sx={{ fontWeight: 600 }}>{t.name}</TableCell><TableCell>{plan.next.teams[t.id].managerId ? `Managed by ${plan.next.people[plan.next.teams[t.id].managerId!].name}` : "No manager"}</TableCell></TableRow>),
                ...plan.removedTeams.map((t) => <TableRow key={t.id}><TableCell><Tag tone="red">Removed</Tag></TableCell><TableCell sx={{ fontWeight: 600 }}>{t.name}</TableCell><TableCell /></TableRow>),
              ]}
            </TableBody>
          </Table>
          {{ issues: plan.issues.length, added: plan.added.length, changed: plan.changed.length, removed: plan.removed.length, teams: plan.newTeams.length + plan.removedTeams.length }[tab]! === 0 && <Typography color="textSecondary" sx={{ p: 4, textAlign: "center" }}>{tab === "issues" ? "No problems found." : "None."}</Typography>}
          {({ issues: plan.issues.length, added: plan.added.length, changed: plan.changed.length, removed: plan.removed.length }[tab] ?? 0) > PREVIEW && <Typography variant="body2" color="textSecondary" sx={{ p: 2 }}>Showing the first {PREVIEW}.</Typography>}
      </ScrollPaper>
      {plan.needsAdmin && !fatal && (
        <Alert severity="warning" sx={{ "& .MuiAlert-message": { width: "100%", maxWidth: 420 } }}>
          <Typography variant="body2" sx={{ mb: 1.5 }}>None of the current admins are in this file. Choose who will manage the chart from now on.</Typography>
          <PersonPicker data={plan.next} label="New admin" value={adminId} onChange={setAdminId} hide={(p) => p.status === "open"} />
        </Alert>
      )}
      <Box>
        {errors.length > 0 && !fatal && <FormControlLabel control={<Checkbox checked={skip} onChange={(e) => setSkip(e.target.checked)} />} label="Continue anyway. Rows with problems are left out. People whose manager is unknown keep their current manager, or go to the top if they are new." />}
        {manyRemoved && <FormControlLabel control={<Checkbox checked={sure} onChange={(e) => setSure(e.target.checked)} />} label={`Yes, remove ${plan.removed.length.toLocaleString("en")} of ${people.toLocaleString("en")} people`} />}
      </Box>
      <Box sx={{ display: "flex", gap: 1, justifyContent: "flex-end" }}>
        <Button onClick={onBack}>Back</Button>
        <Button variant="contained" disabled={!ready || busy} onClick={() => { setBusy(true); void onApply(plan, plan.needsAdmin ? adminId : null).finally(() => setBusy(false)); }}>Save to chart</Button>
      </Box>
    </>
  );
}
