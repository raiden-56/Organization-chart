import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Alert, Box, Button, ButtonBase, Paper, Typography } from "@mui/material";
import { Add, ChevronRight } from "@mui/icons-material";
import { useOrg } from "../hooks/useOrganization";
import { useAppSelector } from "../hooks/useRedux";
import { openPlan, startPlan } from "../store/organizationSlice";
import { PlanForm } from "../pages/ChangesPage";
import { ScrollPaper } from "./bits";
import { plural } from "../utils/text";
import { when } from "../utils/time";

export function PlanList() {
  const { dispatch } = useOrg();
  const plans = useAppSelector((s) => s.organization.plans);
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = async (id: string) => {
    const r = await dispatch(openPlan(id));
    if (r.ok) navigate("/organization"); else setError(r.error);
  };
  return (
    <>
      <Box sx={{ display: "flex", gap: 2, justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap" }}>
        <Typography color="textSecondary" sx={{ flex: 1, minWidth: 260 }}>Try out a reorganization on a private copy of the chart. Move people, open positions and compare the result, then publish it all at once or throw it away.</Typography>
        <Button variant="contained" startIcon={<Add />} onClick={() => setAdding(true)}>Start a plan</Button>
      </Box>
      {error && <Alert severity="error">{error}</Alert>}
      {plans.length === 0 ? (
        <Paper variant="outlined" sx={{ p: 4 }}><Typography sx={{ fontWeight: 700 }}>No plans yet</Typography><Typography variant="body2" color="textSecondary">Only admins can see plans. Everyone else keeps seeing the live chart.</Typography></Paper>
      ) : (
        <ScrollPaper label="Plans" rows={plans.length}>
          {plans.map((p, i) => (
            <ButtonBase key={p.id} onClick={() => void open(p.id)} sx={{ width: "100%", textAlign: "left", p: 2, gap: 2, justifyContent: "space-between", borderTop: i ? 1 : 0, borderColor: "divider", "&:hover": { bgcolor: "action.hover" } }}>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontWeight: 700 }}>{p.name}</Typography>
                {p.note && <Typography variant="body2" noWrap>{p.note}</Typography>}
                <Typography variant="body2" color="textSecondary">Started by {p.byName}. Last changed {when(p.updatedAt)}.</Typography>
              </Box>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexShrink: 0 }}><Typography variant="body2">{plural(p.changes, "change")}</Typography><ChevronRight color="action" /></Box>
            </ButtonBase>
          ))}
        </ScrollPaper>
      )}
      {adding && <PlanForm title="Start a plan" submit="Start planning" onClose={() => setAdding(false)} onSubmit={async (name, note) => {
        const r = await dispatch(startPlan(name, note));
        if (r.ok) navigate("/organization");
        return r;
      }} />}
    </>
  );
}
