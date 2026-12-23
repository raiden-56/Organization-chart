import { useMemo, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Radio, RadioGroup, TextField, Typography } from "@mui/material";
import { useOrg } from "../hooks/useOrganization";
import { deletePlan, publishPlan, refreshPlan, renamePlan } from "../store/organizationSlice";
import { compareOrgs, mergePlan, publishable } from "../model/plan";
import type { Side } from "../model/plan";
import { ChangeList } from "../components/ChangeList";
import { Shell } from "../components/Shell";
import { Page } from "../components/bits";
import { plural } from "../utils/text";
import { when } from "../utils/time";
import type { Result } from "../types/org";
import type { OpenPlan } from "../api/backend";

/** What a plan would change, or what has changed since a moment in the past. */
export default function ChangesPage() {
  const { plan, past, live } = useOrg();
  if (past) return <Page fill title="What changed since then" intro={`From ${when(past.at)} until today.`}><ChangeList before={past.data} after={live.data} shown={past.data} labels={["Then", "Today"]} /></Page>;
  return plan ? <PlanReview plan={plan} key={plan.summary.id} /> : <Navigate to="/organization" replace />;
}

function PlanReview({ plan }: { plan: OpenPlan }) {
  const { live, dispatch } = useOrg();
  const navigate = useNavigate();
  const [choices, setChoices] = useState<Record<string, Side>>({});
  const [dialog, setDialog] = useState<"publish" | "rename" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { base, doc, summary } = plan;

  const { merge, problem } = useMemo(() => {
    try { return { merge: publishable(base, doc.data, live.data, choices), problem: null }; } catch (e) { return { merge: mergePlan(base, doc.data, live.data, choices), problem: (e as Error).message }; }
  }, [base, doc.data, live.data, choices]);
  const since = compareOrgs(base, live.data).total;
  const total = compareOrgs(live.data, merge.next).total;
  const act = async (work: Promise<Result>) => { setBusy(true); const r = await work; setBusy(false); setError(r.ok ? null : r.error); };

  return (
    <Page fill title={summary.name} intro={summary.note || `Started by ${summary.byName} on ${when(summary.at)}.`}
      actions={<>
        <Button onClick={() => setDialog("rename")}>Rename</Button>
        <Button color="error" onClick={() => setDialog("delete")}>Delete plan</Button>
        <Button variant="contained" disabled={!total || Boolean(problem) || busy} onClick={() => setDialog("publish")}>Publish</Button>
      </>}>
        {error && <Alert severity="error">{error}</Alert>}
        {problem && <Alert severity="error">This plan can't be published yet. {problem}</Alert>}
        {since > 0 && (
          <Alert severity="info" action={<Button color="inherit" size="small" disabled={Boolean(problem) || busy} onClick={() => void act(dispatch(refreshPlan(summary.id, choices))).then(() => setChoices({}))}>Bring them in</Button>}>
            The live chart has had {plural(since, "change")} since this plan was started. Publishing keeps them. Bring them in now to see them in the plan.
          </Alert>
        )}
        <ChangeList before={base} after={doc.data} shown={doc.data} labels={["Before", "Planned"]}>
        {merge.dropped.map((d) => <Alert key={d} severity="warning" sx={{ borderRadius: 0 }}>{d}</Alert>)}
        {merge.conflicts.length > 0 && (
          <Box component="section">
            <Box sx={{ p: 2, borderBottom: 1, borderColor: "divider" }}>
            <Typography component="h2" sx={{ fontWeight: 700 }}>Changed in both places</Typography>
            <Typography variant="body2" color="textSecondary">The plan and the live chart changed the same thing differently. Choose which one to keep.</Typography>
            </Box>
              {merge.conflicts.map((c, i) => (
                <Box key={c.key} sx={{ p: 2, borderTop: i ? 1 : 0, borderColor: "divider" }}>
                  <Typography id={`conflict-${i}`} variant="body2" sx={{ fontWeight: 700 }}>{c.name}: {c.field.toLowerCase()}</Typography>
                  <RadioGroup aria-labelledby={`conflict-${i}`} value={choices[c.key] ?? "plan"} onChange={(e) => setChoices({ ...choices, [c.key]: e.target.value as Side })}>
                    <FormControlLabel value="plan" control={<Radio size="small" />} label={`Plan: ${c.plan}`} />
                    <FormControlLabel value="live" control={<Radio size="small" />} label={`Live chart: ${c.live}`} />
                  </RadioGroup>
                </Box>
              ))}
          </Box>
        )}
        </ChangeList>

      {dialog === "publish" && (
        <Shell title={`Publish ${summary.name}?`} submit="Publish" onClose={() => setDialog(null)} onSubmit={async () => {
          const r = await dispatch(publishPlan(summary.id, choices));
          if (r.ok) navigate("/organization");
          return r;
        }}>
          <Typography>Everyone will see {plural(total, "change")} in the live chart straight away. You can undo them together afterwards.</Typography>
        </Shell>
      )}
      {dialog === "rename" && <PlanForm title="Rename plan" submit="Save" name={summary.name} note={summary.note} onClose={() => setDialog(null)} onSubmit={(name, note) => dispatch(renamePlan(summary.id, name, note))} />}
      {dialog === "delete" && (
        <Dialog open onClose={() => setDialog(null)}>
          <DialogTitle sx={{ fontWeight: 700 }}>Delete {summary.name}?</DialogTitle>
          <DialogContent><Typography>The plan and its {plural(compareOrgs(base, doc.data).total, "change")} are deleted for good. The live chart isn't affected.</Typography></DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}><Button onClick={() => setDialog(null)}>Cancel</Button><Button variant="contained" color="error" onClick={() => { setDialog(null); void act(dispatch(deletePlan(summary.id))).then(() => navigate("/admin/plans")); }}>Delete plan</Button></DialogActions>
        </Dialog>
      )}
    </Page>
  );
}

export function PlanForm({ title, submit, name: was = "", note: wasNote = "", onClose, onSubmit }: { title: string; submit: string; name?: string; note?: string; onClose: () => void; onSubmit: (name: string, note: string) => Promise<Result> }) {
  const [name, setName] = useState(was);
  const [note, setNote] = useState(wasNote);
  return (
    <Shell title={title} submit={submit} onClose={onClose} onSubmit={() => onSubmit(name, note)}>
      <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus placeholder="Spring reorganization" slotProps={{ htmlInput: { maxLength: 100 } }} />
      <TextField label="Note" value={note} onChange={(e) => setNote(e.target.value)} multiline minRows={2} helperText="What it is for. Other admins see this." />
    </Shell>
  );
}
