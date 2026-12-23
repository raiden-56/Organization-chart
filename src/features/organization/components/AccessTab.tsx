import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Box, Button, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Table, TableBody, TableCell, TableHead, TablePagination, TableRow, TextField, Typography } from "@mui/material";
import { useOrg } from "../hooks/useOrganization";
import { accounts } from "../api/serverBackend";
import type { AccessOverview, InviteLink } from "../api/serverBackend";
import { download } from "../model/files";
import { toCsv } from "../model/sheet";
import { searchPeople } from "../model/view";
import { PersonAvatar, ScrollPaper, SearchField, Tag } from "./bits";
import { plural } from "../utils/text";
import { when } from "../utils/time";

const EVENTS: Record<string, string> = { setup: "Set up the organization", "signed in": "Signed in", failed: "Failed to sign in", "link created": "Was given a sign-in link", "chose a password": "Chose a password", "changed password": "Changed their password", "access removed": "Lost access" };

/** Who can sign in. Only shown when there is a server. */
export function AccessTab() {
  const { data, me } = useOrg();
  const [info, setInfo] = useState<(AccessOverview & { sso: string | null }) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(0);
  const [links, setLinks] = useState<InviteLink[] | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [activity, setActivity] = useState(false);
  const load = useCallback(() => Promise.all([accounts.overview(), accounts.session()]).then(([o, s]) => setInfo({ ...o, sso: s.sso }), (e: Error) => setError(e.message)), []);
  useEffect(() => { void load(); }, [load]);

  const rows = useMemo(() => {
    const active = new Map(info?.accounts.map((a) => [a.id, a]));
    const invited = new Map(info?.invites.map((i) => [i.id, i]));
    return (query.trim() ? searchPeople(data, query) : Object.values(data.people)).filter((p) => p.status !== "open")
      .map((p) => ({ p, account: active.get(p.id), invite: invited.get(p.id), state: active.has(p.id) ? "active" : invited.has(p.id) ? "invited" : p.email ? "none" : "noemail" }))
      .filter((r) => !kind || r.state === kind);
  }, [data, info, query, kind]);

  if (!info) return error ? <Alert severity="error">{error}</Alert> : <CircularProgress aria-label="Loading" />;
  const at = Math.min(page, Math.max(0, Math.ceil(rows.length / 25) - 1));
  const shown = rows.slice(at * 25, (at + 1) * 25);
  const chosen = rows.filter((r) => picked.has(r.p.id) && r.p.email).map((r) => r.p.id);
  const invite = async (ids: string[]) => {
    setError(null);
    try {
      setLinks((await accounts.invite(ids)).links);
      setPicked(new Set());
      await load();
    } catch (e) { setError((e as Error).message); }
  };
  const toggle = (ids: string[], on: boolean) => setPicked((old) => { const next = new Set(old); ids.forEach((id) => (on ? next.add(id) : next.delete(id))); return next; });

  return (
    <>
      <Typography color="textSecondary" sx={{ maxWidth: 760, display: { xs: "none", sm: "block" } }}>
        {info.sso
          ? `Anyone in the chart can sign in with ${info.sso}, matched by email address. Links are only needed for people who can't.`
          : "People sign in with their email address. Create a link for them, send it yourself, and they choose their own password. A new link also helps someone who forgot theirs."}
      </Typography>
      {error && <Alert severity="error" onClose={() => setError(null)}>{error}</Alert>}
      <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap", alignItems: "center" }}>
        <SearchField label="Search name, title, team or place" value={query} onChange={(v) => { setQuery(v); setPage(0); }} />
        <TextField size="small" select label="Show" value={kind} onChange={(e) => { setKind(e.target.value); setPage(0); }} sx={{ width: 200 }}>
          <MenuItem value="">Everyone</MenuItem><MenuItem value="none">Not invited yet</MenuItem><MenuItem value="invited">Has a link, not used yet</MenuItem><MenuItem value="active">Has access</MenuItem><MenuItem value="noemail">No email address</MenuItem>
        </TextField>
        <Box sx={{ flex: 1 }} />
        <Button onClick={() => setActivity(true)}>Recent sign-ins</Button>
        {rows.length > shown.length && <Button onClick={() => toggle(rows.filter((r) => r.p.email).map((r) => r.p.id), true)}>Select all {rows.length.toLocaleString("en")}</Button>}
        <Button variant="contained" disabled={!chosen.length} onClick={() => void invite(chosen)}>{chosen.length ? `Create ${plural(chosen.length, "link")}` : "Create links"}</Button>
      </Box>
      <ScrollPaper label="Who can sign in" rows={shown.length} start={`${at} ${query} ${kind}`}
        footer={<TablePagination component="div" count={rows.length} page={at} rowsPerPage={25} rowsPerPageOptions={[25]} onPageChange={(_, n) => setPage(n)} />}>
          <Table size="small">
            <TableHead><TableRow>
              <TableCell padding="checkbox"><Checkbox slotProps={{ input: { "aria-label": "Select everyone on this page" } }} checked={shown.length > 0 && shown.every((r) => picked.has(r.p.id) || !r.p.email)} onChange={(e) => toggle(shown.filter((r) => r.p.email).map((r) => r.p.id), e.target.checked)} /></TableCell>
              <TableCell>Name</TableCell><TableCell>Access</TableCell><TableCell sx={{ display: { xs: "none", md: "table-cell" } }}>Last signed in</TableCell><TableCell />
            </TableRow></TableHead>
            <TableBody>
              {shown.map(({ p, account, invite: open, state }) => (
                <TableRow key={p.id} hover>
                  <TableCell padding="checkbox"><Checkbox disabled={!p.email} checked={picked.has(p.id)} onChange={(e) => toggle([p.id], e.target.checked)} slotProps={{ input: { "aria-label": `Select ${p.name}` } }} /></TableCell>
                  <TableCell><Box sx={{ display: "flex", gap: 1.25, alignItems: "center" }}><PersonAvatar data={data} person={p} size={32} /><Box sx={{ minWidth: 0 }}><Typography variant="body2" sx={{ fontWeight: 600 }}>{p.name}</Typography><Typography variant="caption" color="textSecondary">{p.email || "No email address"}</Typography></Box></Box></TableCell>
                  <TableCell>
                    {state === "active" ? <Tag tone="green">Has access</Tag> : state === "invited" ? <Tag tone="amber">Has a link</Tag> : <Tag>{state === "none" ? "Not invited" : "Needs an email"}</Tag>}
                    {open && <Typography variant="caption" color="textSecondary" sx={{ display: "block" }}>Link works until {when(new Date(open.expires).toISOString())}</Typography>}
                  </TableCell>
                  <TableCell sx={{ display: { xs: "none", md: "table-cell" } }}>{account?.lastLogin ? when(account.lastLogin) : ""}</TableCell>
                  <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                    {p.email && <Button size="small" onClick={() => void invite([p.id])}>{state === "none" ? "Create link" : "New link"}</Button>}
                    {(state === "active" || state === "invited") && p.id !== me?.id && <Button size="small" color="error" onClick={() => setRemoving(p.id)}>Remove access</Button>}
                  </TableCell>
                </TableRow>
              ))}
              {shown.length === 0 && <TableRow><TableCell colSpan={5} sx={{ py: "40px !important", textAlign: "center" }}><Typography color="textSecondary">Nobody matches these filters.</Typography></TableCell></TableRow>}
            </TableBody>
          </Table>
      </ScrollPaper>
      {activity && (
        <Dialog open onClose={() => setActivity(false)} fullWidth maxWidth="md">
          <DialogTitle sx={{ fontWeight: 700 }}>Recent sign-ins</DialogTitle>
          <DialogContent dividers sx={{ p: 0 }} tabIndex={0} role="region" aria-label="Recent sign-ins">
          <Table size="small" stickyHeader sx={{ "& th": { fontWeight: 700, bgcolor: "background.paper" } }}><TableHead><TableRow><TableCell>When</TableCell><TableCell>Who</TableCell><TableCell>What happened</TableCell><TableCell>Address</TableCell></TableRow></TableHead><TableBody>
            {info.activity.map((a, i) => <TableRow key={i}><TableCell sx={{ whiteSpace: "nowrap" }}>{when(a.at)}</TableCell><TableCell>{a.who}</TableCell><TableCell>{EVENTS[a.event] ?? a.event}{a.byName && a.byName !== a.who && `, by ${a.byName}`}</TableCell><TableCell>{a.ip}</TableCell></TableRow>)}
          </TableBody></Table>
          </DialogContent>
          <DialogActions sx={{ px: 3, py: 2 }}><Button variant="contained" onClick={() => setActivity(false)}>Close</Button></DialogActions>
        </Dialog>
      )}
      {links && <LinksDialog links={links} onClose={() => setLinks(null)} />}
      {removing && data.people[removing] && (
        <Dialog open onClose={() => setRemoving(null)}>
          <DialogTitle sx={{ fontWeight: 700 }}>Remove access for {data.people[removing].name}?</DialogTitle>
          <DialogContent><Typography>They are signed out everywhere straight away. They stay in the chart{info.sso ? `, and can still sign in with ${info.sso}. To stop that, disable their work account or remove them from the chart` : ", and you can create a new link later"}.</Typography></DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}><Button onClick={() => setRemoving(null)}>Cancel</Button><Button color="error" variant="contained" onClick={() => { const id = removing; setRemoving(null); accounts.remove(id).then(load, (e: Error) => setError(e.message)); }}>Remove access</Button></DialogActions>
        </Dialog>
      )}
    </>
  );
}

function LinksDialog({ links, onClose }: { links: InviteLink[]; onClose: () => void }) {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (id: string, text: string) => navigator.clipboard.writeText(text).then(() => setCopied(id), () => setCopied(null));
  const message = (l: InviteLink) => `Hi ${l.name},\n\nYou can now sign in to our organization chart. Choose your password here:\n${l.link}\n\nYou sign in with ${l.email}. The link works once, for 7 days.`;
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle sx={{ fontWeight: 700 }}>{links.length === 1 ? `Link for ${links[0].name}` : `${links.length.toLocaleString("en")} links created`}</DialogTitle>
      <DialogContent sx={{ display: "grid", gap: 2 }}>
        <Alert severity="info">Copy {links.length === 1 ? "it" : "them"} now: links aren't shown again. Each works once, for 7 days, and replaces any earlier link. Send each only to the person it is for.</Alert>
        {links.length <= 20 ? links.map((l) => (
          <Box key={l.id}>
            <TextField fullWidth size="small" label={links.length === 1 ? "Link" : l.name} value={l.link} slotProps={{ htmlInput: { readOnly: true } }} onFocus={(e) => (e.target as HTMLInputElement).select()} />
            <Box sx={{ display: "flex", gap: 1, mt: 0.5 }}><Button size="small" onClick={() => void copy(l.id, l.link)}>{copied === l.id ? "Copied" : "Copy link"}</Button><Button size="small" onClick={() => void copy(`${l.id}m`, message(l))}>{copied === `${l.id}m` ? "Copied" : "Copy as a message"}</Button></Box>
          </Box>
        )) : <Typography>Download the list to send them with a mail merge.</Typography>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        {links.length > 1 && <Button onClick={() => download(new Blob([toCsv(["Name", "Email", "Link"], links.map((l) => [l.name, l.email, l.link]))], { type: "text/csv" }), "sign-in-links.csv")}>Download as CSV</Button>}
        <Button variant="contained" onClick={onClose}>Done</Button>
      </DialogActions>
    </Dialog>
  );
}
