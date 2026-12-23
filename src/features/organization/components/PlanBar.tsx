import { useNavigate } from "react-router-dom";
import { Box, Button, Typography } from "@mui/material";
import { HistoryOutlined, WifiOff } from "@mui/icons-material";
import { useOrg } from "../hooks/useOrganization";
import { useAppSelector } from "../hooks/useRedux";
import { leavePlan, lookBack } from "../store/organizationSlice";
import { compareOrgs } from "../model/plan";
import { plural } from "../utils/text";
import { when } from "../utils/time";

/** Always visible while something other than the live chart is on screen, so nobody mistakes a draft for the real thing. */
export function PlanBar() {
  const { plan, past, data, dispatch } = useOrg();
  const online = useAppSelector((s) => s.organization.online);
  const navigate = useNavigate();
  const bar = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1.5, px: { xs: 1.5, md: 2.5 }, py: 0.75, bgcolor: "chart.tagAmber", color: "chart.tagAmberText", borderBottom: 1, borderColor: "divider", flexShrink: 0 };
  return (
    <>
      {!online && (
        <Box role="status" sx={{ ...bar, bgcolor: "chart.tagRed", color: "chart.tagRedText" }}>
          <WifiOff fontSize="small" />
          <Typography variant="body2">No connection to the server. You can look around, but changes can't be saved until it is back.</Typography>
        </Box>
      )}
      {past ? (
        <Box role="region" aria-label="Looking back" sx={bar}>
          <HistoryOutlined fontSize="small" />
          <Typography variant="body2" sx={{ flex: 1, minWidth: 200 }}><strong>The chart on {when(past.at)}.</strong> You can look around but not edit.</Typography>
          <Button size="small" color="inherit" onClick={() => navigate("/changes")}>Compare with today</Button>
          <Button size="small" color="inherit" variant="outlined" onClick={() => { void dispatch(lookBack(null)); navigate("/organization"); }}>Back to today</Button>
        </Box>
      ) : plan && (
        <Box role="region" aria-label="Plan" sx={bar}>
          <Typography variant="body2" sx={{ flex: 1, minWidth: 200 }}><strong>Planning: {plan.summary.name}.</strong> Only admins can see this. The live chart stays as it is until you publish.</Typography>
          <Button size="small" color="inherit" variant="outlined" onClick={() => navigate("/changes")}>Review {plural(compareOrgs(plan.base, data).total, "change")}</Button>
          <Button size="small" color="inherit" onClick={() => { dispatch(leavePlan()); navigate("/admin/plans"); }}>Leave plan</Button>
        </Box>
      )}
    </>
  );
}
