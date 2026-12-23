import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import {
  Alert, Autocomplete, Box, Button, Collapse, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel,
  MenuItem, Radio, RadioGroup, TextField, Typography,
} from "@mui/material";
import type { PersonStatus, Result } from "../types/org";
import { addPerson, isBelow, movePeople, newId, removePerson, removeTeam, saveTeam, updatePerson } from "../model/ops";
import { describeChange } from "../model/sheet";
import { useOrg } from "../hooks/useOrganization";
import { change, revealPerson, submitRequest } from "../store/organizationSlice";
import { PeoplePicker, PersonPicker } from "./PersonPicker";
import type { DialogRequest } from "./dialogContext";
import { plural } from "../utils/text";

function Shell({ title, submit, danger, disabled, onClose, onSubmit, children }: {
  title: string; submit: string; danger?: boolean; disabled?: boolean; onClose: () => void; onSubmit: () => Result; children: ReactNode;
}) {
  const [error, setError] = useState<string | null>(null);
  const handle = (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const result = onSubmit();
    if (result.ok) onClose();
    else setError(result.error);
  };
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="dialog-title">
      <form onSubmit={handle} noValidate>
        <DialogTitle id="dialog-title" sx={{ fontWeight: 700 }}>{title}</DialogTitle>
        <DialogContent sx={{ display: "grid", gap: 2, pt: "8px !important" }}>
          {children}
          {error && <Alert severity="error">{error}</Alert>}
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="contained" color={danger ? "error" : "primary"} disabled={disabled}>{submit}</Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}

function NoteField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <TextField label="Note for the admin" value={value} onChange={(e) => onChange(e.target.value)} multiline minRows={2}
      helperText="An admin checks this before anything changes in the chart." />
  );
}

/** Teams of one manager. This is where a manager with several teams is dealt with when placing people. */
function TeamSelect({ managerId, value, onChange }: { managerId: string | null; value: string | null; onChange: (id: string | null) => void }) {
  const { data, index } = useOrg();
  const teams = managerId ? (index.teamsOf.get(managerId) ?? []) : [];
  if (!teams.length) return null;
  const name = data.people[managerId!].name;
  return (
    <TextField select label="Team" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}
      helperText={teams.length > 1 ? `${name} runs ${teams.length} teams. Pick the one this is for.` : undefined}
      slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}>
      <MenuItem value="">No team</MenuItem>
      {teams.map((t) => <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>)}
    </TextField>
  );
}

function PersonDialog({ request, onClose }: { request: Extract<DialogRequest, { type: "person" }>; onClose: () => void }) {
  const { data, index, role, dispatch } = useOrg();
  const before = request.id ? data.people[request.id] : undefined;
  const asRequest = role !== "admin";
  const onlyTeam = (id: string | null) => {
    const teams = id ? (index.teamsOf.get(id) ?? []) : [];
    return teams.length === 1 ? teams[0].id : null;
  };
  const startManager = before ? before.managerId : (request.managerId ?? null);
  const [form, setForm] = useState({
    id: before?.id ?? "", name: before?.name ?? "", email: before?.email ?? "", title: before?.title ?? "",
    department: before?.department ?? (startManager ? data.people[startManager]?.department : "") ?? "",
    location: before?.location ?? "", status: (before?.status ?? "active") as PersonStatus, dottedIds: before?.dottedIds ?? [],
  });
  const [managerId, setManagerId] = useState(startManager);
  const [teamId, setTeamId] = useState<string | null>(request.teamId ?? (before ? null : onlyTeam(startManager)));
  const [teamIds, setTeamIds] = useState(before?.teamIds ?? []);
  const [more, setMore] = useState(Boolean(before));
  const [note, setNote] = useState("");
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  const onSubmit = (): Result => {
    const person = { ...form, department: form.department.trim(), title: form.title.trim(), location: form.location.trim(), managerId };
    if (before) {
      const edited = { ...person, teamIds };
      const fields = describeChange(data, data, before, { ...before, ...edited });
      return dispatch(change((d) => (fields.length ? updatePerson(d, before.id, edited) : d), `Edited ${before.name}`, {
        detail: fields.map((f) => `${f.label}: ${f.from} → ${f.to}`),
      }));
    }
    const name = form.name.trim() || (form.status === "open" ? `Open: ${form.title || "position"}` : "");
    const added = { ...person, name, teamIds: teamId ? [teamId] : [] };
    if (!asRequest) {
      const id = form.id.trim() || newId("E", data.people);
      const result = dispatch(change((d) => addPerson(d, { ...added, id }), `Added ${name}`, { detail: managerId ? [`Reports to ${data.people[managerId].name}`] : [] }));
      if (result.ok) dispatch(revealPerson(id));
      return result;
    }
    try {
      addPerson(data, added); // Same checks an admin's own edit gets, before it is sent.
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
    return dispatch(submitRequest({ kind: "add", personName: name, managerId, teamId, person, note }));
  };

  return (
    <Shell title={before ? `Edit ${before.name}` : asRequest ? "Ask to add someone" : "Add a person"} submit={before ? "Save" : asRequest ? "Send request" : "Add person"} onClose={onClose} onSubmit={onSubmit}>
      <TextField label="Full name" value={form.name} onChange={set("name")} required={form.status !== "open"} autoFocus
        helperText={form.status === "open" ? "Leave empty to name it after the job title" : undefined} />
      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { sm: "1fr 1fr" } }}>
        <TextField label="Job title" value={form.title} onChange={set("title")} />
        <TextField label="Email" type="email" value={form.email} onChange={set("email")} />
        <Autocomplete freeSolo options={Object.keys(data.departments)} inputValue={form.department}
          onInputChange={(_, department) => setForm((f) => ({ ...f, department }))}
          renderInput={(params) => <TextField {...params} label="Department" helperText={form.department.trim() && !(form.department.trim() in data.departments) ? "This will create a new department" : undefined} />} />
        <TextField label="Location" value={form.location} onChange={set("location")} />
      </Box>
      <PersonPicker data={data} label="Reports to" value={managerId} onChange={(id) => { setManagerId(id); setTeamId(onlyTeam(id)); }}
        hide={(p) => Boolean(before && (p.id === before.id || isBelow(data.people, p.id, before.id)))}
        helperText={managerId ? undefined : "Nobody chosen: they will be at the top of the chart."} />
      {!before && <TeamSelect managerId={managerId} value={teamId} onChange={setTeamId} />}
      {before && (
        <Autocomplete multiple options={Object.values(data.teams)} value={teamIds.flatMap((t) => data.teams[t] ?? [])}
          getOptionLabel={(t) => t.name} getOptionKey={(t) => t.id} onChange={(_, list) => setTeamIds(list.map((t) => t.id))}
          renderInput={(params) => <TextField {...params} label="Teams" helperText="Someone can be in several teams. The first is their main one." />} />
      )}
      {!more && <Button onClick={() => setMore(true)} sx={{ justifySelf: "start" }}>More options</Button>}
      <Collapse in={more} unmountOnExit>
        <Box sx={{ display: "grid", gap: 2, pt: 1 }}>
          <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { sm: "1fr 1fr" } }}>
            <TextField select label="Status" value={form.status} onChange={set("status")}>
              <MenuItem value="active">Active</MenuItem>
              <MenuItem value="leave">On leave</MenuItem>
              <MenuItem value="open">Open position</MenuItem>
            </TextField>
            <TextField label="Employee ID" value={form.id} onChange={set("id")} disabled={Boolean(before)} helperText={before ? "IDs can't be changed" : "Created for you if left empty"} />
          </Box>
          <PeoplePicker data={data} label="Dotted-line managers" value={form.dottedIds} onChange={(dottedIds) => setForm({ ...form, dottedIds })}
            hide={(p) => p.id === before?.id || p.id === managerId} helperText="Second managers in a matrix organization. The chart still follows Reports to." />
        </Box>
      </Collapse>
      {asRequest && <NoteField value={note} onChange={setNote} />}
    </Shell>
  );
}

function MoveDialog({ request, onClose }: { request: Extract<DialogRequest, { type: "move" }>; onClose: () => void }) {
  const { data, index, role, dispatch } = useOrg();
  const people = request.ids.flatMap((id) => data.people[id] ?? []);
  const asRequest = role !== "admin";
  const pick = (id: string | null) => {
    const teams = id ? (index.teamsOf.get(id) ?? []) : [];
    return teams.length === 1 ? teams[0].id : null;
  };
  const [managerId, setManagerId] = useState(request.managerId ?? null);
  const [teamId, setTeamId] = useState(request.teamId ?? pick(request.managerId ?? null));
  const [note, setNote] = useState("");
  const below = people.reduce((n, p) => n + (index.headcount.get(p.id) ?? 0), 0);
  const who = people.length === 1 ? people[0].name : plural(people.length, "person", "people");
  const to = managerId ? data.people[managerId]?.name : "the top of the chart";
  const lost = managerId === null ? [] : [...new Set(people.filter((p) => p.managerId && p.managerId !== managerId)
    .flatMap((p) => p.teamIds.filter((t) => t !== teamId && data.teams[t]?.managerId === p.managerId)))].map((t) => data.teams[t].name);

  return (
    <Shell title={asRequest ? `Ask to move ${who}` : `Move ${who}`} submit={asRequest ? "Send request" : "Move"} onClose={onClose}
      disabled={managerId === null && (asRequest || people.every((p) => p.managerId === null))}
      onSubmit={() => {
        if (!asRequest) {
          const result = dispatch(change((d) => movePeople(d, request.ids, managerId, teamId), `Moved ${who} to ${to}`, { detail: people.length > 1 ? people.slice(0, 50).map((p) => p.name) : [] }));
          if (result.ok) dispatch(revealPerson(people[0].id));
          return result;
        }
        return dispatch(submitRequest({ kind: "move", personId: people[0].id, personName: people[0].name, managerId, teamId, note }));
      }}>
      <PersonPicker data={data} label="New manager" value={managerId} autoFocus={!request.managerId}
        onChange={(id) => { setManagerId(id); setTeamId(pick(id)); }}
        hide={(p) => people.some((m) => p.id === m.id || isBelow(data.people, p.id, m.id))}
        helperText={managerId ? undefined : asRequest ? undefined : "Leave empty to put them at the top of the chart."} />
      <TeamSelect managerId={managerId} value={teamId} onChange={setTeamId} />
      {below > 0 && <Alert severity="info">{plural(below, "person", "people")} below {people.length === 1 ? people[0].name : "them"} will move too.</Alert>}
      {lost.length > 0 && <Alert severity="info">They will leave {lost.join(", ")}, which {lost.length === 1 ? "belongs" : "belong"} to the previous manager.</Alert>}
      {asRequest && <NoteField value={note} onChange={setNote} />}
    </Shell>
  );
}

function RemoveDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, index, role, dispatch } = useOrg();
  const person = data.people[id];
  const reports = index.reports.get(id)?.length ?? 0;
  const teams = index.teamsOf.get(id)?.length ?? 0;
  const asRequest = role !== "admin";
  const [mode, setMode] = useState<"open" | "reassign">("reassign");
  const [toId, setToId] = useState(person.managerId);
  const [note, setNote] = useState("");
  const holds = [reports && plural(reports, "direct report"), teams && plural(teams, "team")].filter(Boolean).join(" and ");
  return (
    <Shell title={asRequest ? `Ask to remove ${person.name}` : `Remove ${person.name}`} submit={asRequest ? "Send request" : mode === "open" ? "Keep as open position" : "Remove"} danger={!asRequest && mode === "reassign"} onClose={onClose}
      onSubmit={() => asRequest
        ? dispatch(submitRequest({ kind: "remove", personId: id, personName: person.name, note }))
        : dispatch(change((d) => removePerson(d, id, mode === "open" ? { mode } : { mode, toId }), mode === "open" ? `${person.name} left, position kept open` : `Removed ${person.name}`,
          { detail: holds && mode === "reassign" ? [`${holds} passed to ${toId ? data.people[toId].name : "nobody"}`] : [] }))}>
      {asRequest ? <NoteField value={note} onChange={setNote} /> : (
        <>
          <RadioGroup value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
            <FormControlLabel value="reassign" control={<Radio />} label="Remove them from the chart" />
            <FormControlLabel value="open" control={<Radio />} label="They left, but the position will be filled again" />
          </RadioGroup>
          {holds ? (mode === "reassign" ? (
            <PersonPicker data={data} label={`Who takes over ${holds}?`} value={toId} onChange={setToId} hide={(p) => p.id === id}
              helperText={toId ? undefined : "Nobody chosen: their reports go to the top of the chart and their teams have no manager."} />
          ) : <Typography color="textSecondary">Their {holds} stay in place under the open position.</Typography>) : null}
        </>
      )}
    </Shell>
  );
}

function TeamDialog({ request, onClose }: { request: Extract<DialogRequest, { type: "team" }>; onClose: () => void }) {
  const { data, index, me, role, dispatch } = useOrg();
  const before = request.id ? data.teams[request.id] : undefined;
  const startManager = before ? before.managerId : (request.managerId ?? null);
  const [name, setName] = useState(before?.name ?? "");
  const [description, setDescription] = useState(before?.description ?? "");
  const [managerId, setManagerId] = useState(startManager);
  const [members, setMembers] = useState(before ? (index.members.get(before.id) ?? []).map((p) => p.id) : []);
  const admin = role === "admin";
  const suggestions = managerId ? (index.reports.get(managerId) ?? []).filter((p) => !members.includes(p.id)) : [];
  const original = new Set(before ? index.members.get(before.id)?.map((p) => p.id) : []);
  return (
    <Shell title={before ? `Edit ${before.name}` : "Create a team"} submit={before ? "Save" : "Create team"} onClose={onClose}
      onSubmit={() => dispatch(change(
        (d) => saveTeam(d, { id: before?.id, name, description: description.trim(), managerId, department: before?.department || (managerId ? data.people[managerId]?.department : "") || "" }, members),
        before ? `Edited team ${name.trim()}` : `Created team ${name.trim()}`,
        {
          detail: [`${plural(members.length, "member")}, managed by ${managerId ? data.people[managerId]?.name : "nobody"}`],
          managerMay: (d, id) => managerId === id && (!before || d.teams[before.id]?.managerId === id) && members.every((m) => original.has(m) || isBelow(d.people, m, id)),
        },
      ))}>
      <TextField label="Team name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
      <TextField label="What the team does" value={description} onChange={(e) => setDescription(e.target.value)} />
      {admin && <PersonPicker data={data} label="Team manager" value={managerId} onChange={setManagerId} helperText="One person can manage as many teams as needed." />}
      <PeoplePicker data={data} label="Members" value={members} onChange={setMembers}
        hide={(p) => !admin && !original.has(p.id) && !isBelow(data.people, p.id, me?.id ?? "")}
        helperText={admin ? "Members can report to someone other than the team manager." : "You can add anyone below you."} />
      {suggestions.length > 0 && (
        <Button onClick={() => setMembers([...members, ...suggestions.map((p) => p.id)])} sx={{ justifySelf: "start" }}>
          Add {data.people[managerId!].name}'s other {plural(suggestions.length, "direct report")}
        </Button>
      )}
    </Shell>
  );
}

function RemoveTeamDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, dispatch } = useOrg();
  const team = data.teams[id];
  return (
    <Shell title={`Delete ${team.name}?`} submit="Delete team" danger onClose={onClose}
      onSubmit={() => dispatch(change((d) => removeTeam(d, id), `Deleted team ${team.name}`, { managerMay: (d, me) => d.teams[id]?.managerId === me }))}>
      <Typography>Its members stay in the chart and keep the same manager.</Typography>
    </Shell>
  );
}

export function DialogHost({ request, onClose }: { request: DialogRequest | null; onClose: () => void }) {
  const { data } = useOrg();
  if (!request) return null;
  // The person or team may have been removed in another tab while this was open.
  if ((request.type === "person" || request.type === "remove") && request.id && !data.people[request.id]) return null;
  if ((request.type === "team" || request.type === "removeTeam") && request.id && !data.teams[request.id]) return null;
  if (request.type === "move" && !request.ids.some((id) => data.people[id])) return null;
  switch (request.type) {
    case "person": return <PersonDialog request={request} onClose={onClose} />;
    case "move": return <MoveDialog request={request} onClose={onClose} />;
    case "remove": return <RemoveDialog id={request.id} onClose={onClose} />;
    case "team": return <TeamDialog request={request} onClose={onClose} />;
    case "removeTeam": return <RemoveTeamDialog id={request.id} onClose={onClose} />;
  }
}
