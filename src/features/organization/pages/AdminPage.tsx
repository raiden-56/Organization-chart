import { useState } from "react";
import { Link as RouterLink, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { Alert, Box, Button, Collapse, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Link, Paper, Tab, Tabs, TextField, Tooltip, Typography } from "@mui/material";
import { DeleteOutlined } from "@mui/icons-material";
import type { ChangeRequest } from "../types/org";
import { useOrg } from "../hooks/useOrganization";
import { lookBack, revealPerson, run, selectPerson, selectTeam, startOver, undo } from "../store/organizationSlice";
import { canUndo, describeRequest } from "../model/commands";
import { checkHealth } from "../model/view";
import { isEmail } from "../model/ops";
import { useAppSelector } from "../hooks/useRedux";
import { AccessTab } from "../components/AccessTab";
import { PlanList } from "../components/PlanList";
import { blankOrg, largeOrg, sampleOrg } from "../model/seed";
import { DEPARTMENT_PALETTE } from "../constants";
import { ImportWizard } from "../components/ImportWizard";
import { PeopleTable } from "../components/PeopleTable";
import { TeamList } from "../components/TeamList";
import { PeoplePicker } from "../components/PersonPicker";
import { Page, ScrollPaper, Tag } from "../components/bits";
import { plural } from "../utils/text";
import { when } from "../utils/time";

export default function AdminPage() {
  const { doc, role, view, server } = useOrg();
  const plans = useAppSelector((s) => s.organization.plans.length);
  const { tab = "overview" } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const only = (location.state as { ids?: string[] } | null)?.ids;
  if (role !== "admin" || view !== "live") return <Navigate to="/organization" replace />;
  const pending = doc.requests.filter((r) => r.status === "pending").length;
  const tabs: Record<string, [string, () => React.ReactNode]> = {
    overview: ["Overview", () => <Overview />],
    people: ["People", () => <PeopleTable editable onlyIds={only} onClearOnly={() => navigate("/admin/people", { replace: true, state: null })} />],
    teams: ["Teams", () => <TeamList editable />],
    import: ["Import and export", () => <ImportWizard />],
    plans: [plans ? `Plans (${plans})` : "Plans", () => <PlanList />],
    requests: [pending ? `Requests (${pending})` : "Requests", () => <Requests />],
    history: ["Change history", () => <History />],
    ...(server && { access: ["Sign-in access", () => <AccessTab />] as [string, () => React.ReactNode] }),
    settings: ["Settings", () => <Settings />],
  };
  if (!(tab in tabs)) return <Navigate to="/admin/overview" replace />;
  return (
    <Page start={tab} title="Admin" fill={!["requests", "settings"].includes(tab)} tabs={
      <Tabs value={tab} onChange={(_, t) => navigate(`/admin/${t}`)} variant="scrollable" allowScrollButtonsMobile sx={{ mt: 1, borderBottom: 1, borderColor: "divider" }}>
        {Object.entries(tabs).map(([key, [label]]) => <Tab key={key} value={key} label={label} />)}
      </Tabs>}>
      {tabs[tab][1]()}
    </Page>
  );
}

function Overview() {
  const { data, doc, index, dispatch } = useOrg();
  const navigate = useNavigate();
  const people = Object.values(data.people);
  const managers = people.filter((p) => index.reports.has(p.id) || index.teamsOf.has(p.id));
  const multi = [...index.teamsOf.values()].filter((t) => t.length > 1).length;
  const facts: [string, number][] = [
    ["People", people.filter((p) => p.status !== "open").length], ["Open positions", people.filter((p) => p.status === "open").length],
    ["Managers", managers.length], ["Teams", Object.keys(data.teams).length], ["Managers with several teams", multi],
  ];
  const findings = checkHealth(data);
  const pending = doc.requests.filter((r) => r.status === "pending").length;
  return (
    <>
      {pending > 0 && <Alert severity="info" action={<Button color="inherit" size="small" component={RouterLink} to="/admin/requests">Review</Button>}>{plural(pending, "request")} from managers waiting for you.</Alert>}
      <Paper variant="outlined" component="dl" sx={{ m: 0, display: "flex", flexWrap: "wrap" }}>
        {facts.map(([label, n]) => (
          <Box key={label} sx={{ px: 3, py: 2, minWidth: 150, display: "flex", flexDirection: "column-reverse" }}>
            <Typography component="dt" variant="body2" color="textSecondary">{label}</Typography>
            <Typography component="dd" sx={{ m: 0, fontSize: 28, fontWeight: 700, lineHeight: 1.2 }}>{n.toLocaleString("en")}</Typography>
          </Box>
        ))}
      </Paper>
      <Typography variant="h6" component="h2" sx={{ mb: -1 }}>Worth checking</Typography>
      <ScrollPaper label="Worth checking" rows={findings.length * 2}>
          {findings.length === 0 && <Typography sx={{ p: 3 }}>Nothing to fix. Everyone has a place, a manager and an email address.</Typography>}
          {findings.map((f, i) => (
            <Box key={f.key} sx={{ p: 2, display: "flex", gap: 2, alignItems: "flex-start", borderTop: i ? 1 : 0, borderColor: "divider" }}>
              <Box sx={{ width: 64, flexShrink: 0 }}><Tag tone={f.severity === "error" ? "red" : f.severity === "warning" ? "amber" : "neutral"}>{f.severity === "error" ? "Fix" : f.severity === "warning" ? "Check" : "Note"}</Tag></Box>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>{f.title}</Typography>
                <Typography variant="body2" color="textSecondary">{f.hint}</Typography>
                <Typography variant="body2" sx={{ mt: 0.5 }}>
                  {f.personIds.slice(0, 5).map((id, n) => <span key={id}>{n > 0 && ", "}<Link component="button" variant="body2" onClick={() => { dispatch(selectPerson(id)); dispatch(revealPerson(id)); }}>{data.people[id].name}</Link></span>)}
                  {f.teamIds.slice(0, 5).map((id, n) => <span key={id}>{n > 0 && ", "}<Link component="button" variant="body2" onClick={() => dispatch(selectTeam(id))}>{data.teams[id].name}</Link></span>)}
                  {f.personIds.length + f.teamIds.length > 5 && ` and ${f.personIds.length + f.teamIds.length - 5} more`}
                </Typography>
              </Box>
              <Button size="small" onClick={() => (f.personIds.length ? navigate("/admin/people", { state: { ids: f.personIds } }) : navigate("/admin/teams"))}>Show</Button>
            </Box>
          ))}
      </ScrollPaper>
    </>
  );
}

function RequestCard({ request }: { request: ChangeRequest }) {
  const { data, dispatch } = useOrg();
  const [reply, setReply] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const decide = async (status: "approved" | "declined") => {
    setBusy(true);
    const r = await dispatch(run({ type: "decide", id: request.id, status, reply: reply.trim() }));
    setBusy(false);
    setError(r.ok ? null : r.error);
  };
  return (
    <Paper variant="outlined" sx={{ p: 2.5, display: "grid", gap: 1.5 }}>
      <Box>
        <Typography sx={{ fontWeight: 700 }}>{describeRequest(data, request)}</Typography>
        <Typography variant="body2" color="textSecondary">Asked by {request.byName}, {when(request.at)}</Typography>
      </Box>
      {request.note && <Typography variant="body2">“{request.note}”</Typography>}
      {error && <Alert severity="error">{error}</Alert>}
      <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
        <TextField size="small" label="Reply (optional)" value={reply} onChange={(e) => setReply(e.target.value)} sx={{ flex: 1, minWidth: 200 }} />
        <Button variant="contained" disabled={busy} onClick={() => void decide("approved")}>Approve</Button>
        <Button color="error" disabled={busy} onClick={() => void decide("declined")}>Decline</Button>
      </Box>
    </Paper>
  );
}

function Requests() {
  const { data, doc } = useOrg();
  const pending = doc.requests.filter((r) => r.status === "pending");
  const done = doc.requests.filter((r) => r.status !== "pending");
  return (
    <Box sx={{ display: "grid", gap: 2, maxWidth: 800 }}>
      {pending.length === 0 && <Paper variant="outlined" sx={{ p: 4 }}><Typography sx={{ fontWeight: 700 }}>No requests waiting</Typography><Typography variant="body2" color="textSecondary">When a manager asks to add, move or remove someone, it shows up here for you to approve.</Typography></Paper>}
      {pending.map((r) => <RequestCard key={r.id} request={r} />)}
      {done.length > 0 && <Typography variant="h6" component="h2" sx={{ mt: 2 }}>Handled</Typography>}
      {done.slice(0, 50).map((r) => (
        <Box key={r.id} sx={{ display: "flex", gap: 2, alignItems: "baseline" }}>
          <Box sx={{ width: 84 }}><Tag tone={r.status === "approved" ? "green" : r.status === "declined" ? "red" : "neutral"}>{r.status[0].toUpperCase() + r.status.slice(1)}</Tag></Box>
          <Typography variant="body2">{describeRequest(data, r)} <Box component="span" sx={{ color: "text.secondary" }}>asked by {r.byName}</Box></Typography>
        </Box>
      ))}
    </Box>
  );
}

function History() {
  const { doc, server, dispatch } = useOrg();
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const newest = doc.history.find(canUndo)?.id;
  const undoButton = (id: string) => <Button size="small" variant="outlined" disabled={busy} onClick={() => { setBusy(true); void dispatch(undo(id)).finally(() => setBusy(false)); }}>Undo</Button>;
  if (!doc.history.length) return <Paper variant="outlined" sx={{ p: 4 }}><Typography sx={{ fontWeight: 700 }}>No changes yet</Typography><Typography variant="body2" color="textSecondary">Every edit and import is listed here with who made it. You can undo a change as long as nothing it touched has changed again.</Typography></Paper>;
  return (
    <>
    <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between" }}>
      <LookBack />
      {server && <Button href="/api/history.csv" download>Download the full history</Button>}
    </Box>
    <ScrollPaper label="Changes" rows={doc.history.length}>
      {doc.history.map((h, i) => (
        <Box key={h.id} sx={{ p: 2, borderTop: i ? 1 : 0, borderColor: "divider", color: h.undone ? "text.secondary" : undefined }}>
          <Box sx={{ display: "flex", gap: 2, alignItems: "center" }}>
            <Box sx={{ flex: 1 }}>
              <Typography variant="body2" sx={{ fontWeight: 600, textDecoration: h.undone ? "line-through" : undefined }}>{h.summary}</Typography>
              <Typography variant="caption" color="textSecondary">{h.byName}, {when(h.at)}{h.undone && ", undone"}</Typography>
            </Box>
            {(h.detail.length > 0 || (canUndo(h) && h.id !== newest)) && <Button size="small" aria-expanded={open === h.id} onClick={() => setOpen(open === h.id ? null : h.id)}>{open === h.id ? "Hide details" : "Details"}</Button>}
            {h.id === newest && undoButton(h.id)}
          </Box>
          <Collapse in={open === h.id} unmountOnExit>
            {h.detail.length > 0 && <Box component="ul" sx={{ m: 0, mt: 1, pl: 2.5 }}>{h.detail.map((d, n) => <li key={n}><Typography variant="body2">{d}</Typography></li>)}</Box>}
            {canUndo(h) && h.id !== newest && <Box sx={{ mt: 1.5 }}>{undoButton(h.id)}</Box>}
          </Collapse>
        </Box>
      ))}
    </ScrollPaper>
    </>
  );
}

/** The chart at the end of a chosen day. */
function LookBack() {
  const { dispatch } = useOrg();
  const navigate = useNavigate();
  const since = useAppSelector((s) => s.organization.since);
  const local = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const [date, setDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const today = local(new Date());
  // The day before the first change is still known: nothing had changed yet.
  const first = since ? local(new Date(Date.parse(since) - 86_400_000)) : today;
  const go = async () => {
    if (date < first || date > today) { setError(`Choose a day from ${first} to today.`); return; }
    const end = new Date(`${date}T23:59:59.999`);
    const r = await dispatch(lookBack(new Date(Math.min(end.getTime(), Date.now())).toISOString()));
    if (r.ok) navigate("/organization"); else setError(r.error);
  };
  return (
    <Box component="form" noValidate onSubmit={(e) => { e.preventDefault(); if (date) void go(); }} sx={{ display: "flex", gap: 1, alignItems: "flex-start" }}>
      <TextField size="small" type="date" label="See the chart on" value={date} onChange={(e) => { setDate(e.target.value); setError(null); }} error={Boolean(error)} helperText={error ?? "As it was at the end of that day"} slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: first, max: today } }} sx={{ width: 260 }} />
      <Button type="submit" variant="outlined" disabled={!date} sx={{ height: 40 }}>Show</Button>
    </Box>
  );
}

function DepartmentRow({ name, color, count }: { name: string; color: string; count: number }) {
  const { dispatch } = useOrg();
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const save = async (to: string, c: string) => {
    if (to.trim() === name && c === color) return;
    const r = await dispatch(run({ type: "saveDepartment", from: name, to: to.trim(), color: c }));
    setError(r.ok ? null : r.error);
  };
  return (
    <Box sx={{ display: "flex", gap: 1.5, alignItems: "center", py: 0.5 }}>
      <Box component="input" type="color" key={color} defaultValue={color} aria-label={`Colour of ${name}`} onBlur={(e: React.FocusEvent<HTMLInputElement>) => void save(name, e.target.value)} sx={{ width: 32, height: 32, p: 0, border: 0, bgcolor: "transparent", cursor: "pointer" }} />
      <TextField size="small" value={value} onChange={(e) => setValue(e.target.value)} onBlur={() => void save(value, color)} error={Boolean(error)} helperText={error} slotProps={{ htmlInput: { "aria-label": "Department name" } }} sx={{ flex: 1 }} />
      <Typography variant="body2" color="textSecondary" sx={{ width: 90, textAlign: "right" }}>{plural(count, "person", "people")}</Typography>
      <Tooltip title={count ? "Move its people first" : "Delete department"}><span><IconButton disabled={count > 0} aria-label={`Delete ${name}`} onClick={() => void dispatch(run({ type: "removeDepartment", name }, { tellErrors: true }))}><DeleteOutlined fontSize="small" /></IconButton></span></Tooltip>
    </Box>
  );
}

type Reset = "blank" | "sample" | "large";

function Settings() {
  const { data, me, server, dispatch } = useOrg();
  const [company, setCompany] = useState(data.company);
  const [newDept, setNewDept] = useState("");
  const [adminError, setAdminError] = useState<string | null>(null);
  const [deptError, setDeptError] = useState<string | null>(null);
  const [reset, setReset] = useState<Reset | null>(null);
  const counts = new Map<string, number>();
  Object.values(data.people).forEach((p) => counts.set(p.department, (counts.get(p.department) ?? 0) + 1));
  return (
    <Box sx={{ display: "grid", gap: 4, maxWidth: 680 }}>
      <Box>
        <Typography variant="h6" component="h2" sx={{ mb: 1.5 }}>Organization name</Typography>
        <Box sx={{ display: "flex", gap: 1 }}>
          <TextField size="small" value={company} onChange={(e) => setCompany(e.target.value)} slotProps={{ htmlInput: { "aria-label": "Organization name", maxLength: 60 } }} sx={{ flex: 1 }} />
          <Button variant="outlined" disabled={!company.trim() || company.trim() === data.company} onClick={() => void dispatch(run({ type: "renameOrg", company: company.trim() }, { tellErrors: true }))}>Save</Button>
        </Box>
      </Box>
      <Box>
        <Typography variant="h6" component="h2">Admins</Typography>
        <Typography variant="body2" color="textSecondary" sx={{ mb: 1.5 }}>Admins can edit everything. Managers don't need to be added: anyone with reports or a team is treated as one.</Typography>
        <PeoplePicker data={data} label="Admins" value={data.adminIds} hide={(p) => p.status === "open"} onChange={async (ids) => {
          if (me && data.adminIds.includes(me.id) && !ids.includes(me.id)) { setAdminError("You can't remove yourself. Ask another admin to do it."); return; }
          const r = await dispatch(run({ type: "setAdmins", add: ids.filter((id) => !data.adminIds.includes(id)), remove: data.adminIds.filter((id) => !ids.includes(id)) }));
          setAdminError(r.ok ? null : r.error);
        }} />
        {adminError && <Alert severity="error" sx={{ mt: 1 }}>{adminError}</Alert>}
      </Box>
      <Box>
        <Typography variant="h6" component="h2" sx={{ mb: 1 }}>Departments</Typography>
        {Object.entries(data.departments).map(([name, color]) => <DepartmentRow key={name} name={name} color={color} count={counts.get(name) ?? 0} />)}
        <Box sx={{ display: "flex", gap: 1, mt: 1.5 }}>
          <TextField size="small" label="New department" value={newDept} onChange={(e) => setNewDept(e.target.value)} error={Boolean(deptError)} helperText={deptError} sx={{ flex: 1 }} />
          <Button variant="outlined" disabled={!newDept.trim()} sx={{ alignSelf: "flex-start", height: 40 }} onClick={async () => {
            const r = await dispatch(run({ type: "saveDepartment", from: "", to: newDept.trim(), color: DEPARTMENT_PALETTE[Object.keys(data.departments).length % DEPARTMENT_PALETTE.length] }));
            setDeptError(r.ok ? null : r.error);
            if (r.ok) setNewDept("");
          }}>Add</Button>
        </Box>
      </Box>
      <Box>
        <Typography variant="h6" component="h2">Where this is saved</Typography>
        <Typography variant="body2" color="textSecondary">{server
          ? "On your organization's server. Everyone who signs in sees changes as soon as they are made. A backup is kept for each of the last 14 days."
          : "In this browser, on this computer. Other people don't see your changes. To share one chart with everyone, run the server that comes with the app. Until then, pass the chart on as an Excel file."}</Typography>
      </Box>
      {!server && <Box>
        <Typography variant="h6" component="h2">Start over</Typography>
        <Typography variant="body2" color="textSecondary" sx={{ mb: 1.5 }}>These replace everything in this browser, including requests and history. Download an Excel copy first if you need one.</Typography>
        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
          <Button variant="outlined" onClick={() => setReset("blank")}>Set up a new organization</Button>
          <Button variant="outlined" onClick={() => setReset("sample")}>Load the sample</Button>
          <Button variant="outlined" onClick={() => setReset("large")}>Load a 5,000-person sample</Button>
        </Box>
      </Box>}
      {reset && <ResetDialog kind={reset} onClose={() => setReset(null)} />}
    </Box>
  );
}

function ResetDialog({ kind, onClose }: { kind: Reset; onClose: () => void }) {
  const { data, dispatch } = useOrg();
  const navigate = useNavigate();
  const [form, setForm] = useState({ company: "", name: "", title: "", email: "" });
  const [error, setError] = useState<string | null>(null);
  const field = (key: keyof typeof form, label: string, required = false) => <TextField label={label} required={required} autoFocus={key === "company"} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />;
  const badEmail = form.email.trim() !== "" && !isEmail(form.email.trim());
  const go = async () => {
    const next = kind === "sample" ? sampleOrg() : kind === "large" ? largeOrg(5000) : blankOrg(form.company.trim(), { name: form.name.trim(), title: form.title.trim(), email: form.email.trim() });
    const r = await dispatch(startOver(next, kind === "blank" ? "Your organization is ready. Import people or add them one by one." : "Sample loaded"));
    if (!r.ok) { setError(r.error); return; }
    navigate(kind === "blank" ? "/admin/import" : "/organization");
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle sx={{ fontWeight: 700 }}>{kind === "blank" ? "Set up a new organization" : "Load a sample organization"}</DialogTitle>
      <DialogContent sx={{ display: "grid", gap: 2, pt: "8px !important" }}>
        {kind === "blank" && <>{field("company", "Organization name", true)}{field("name", "Your name", true)}{field("title", "Your job title")}{field("email", "Your email")}</>}
        {badEmail && <Alert severity="error">That email address isn't valid.</Alert>}
        {error && <Alert severity="error">{error}</Alert>}
        <Alert severity="warning">This removes {data.company} and its {plural(Object.keys(data.people).length, "person", "people")} from this browser. It can't be undone.</Alert>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" color="error" disabled={(kind === "blank" && (!form.company.trim() || !form.name.trim())) || badEmail} onClick={() => void go()}>Replace everything</Button>
      </DialogActions>
    </Dialog>
  );
}
