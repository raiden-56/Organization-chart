import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Box, Button, ButtonBase, Divider, Popover, TextField, ToggleButton, ToggleButtonGroup, Typography, useColorScheme } from "@mui/material";
import { ExpandMore } from "@mui/icons-material";
import { useOrg } from "../hooks/useOrganization";
import { notify, signedOut, viewAs } from "../store/organizationSlice";
import { accounts } from "../api/serverBackend";
import { roleOf } from "../model/view";
import { useDialogs } from "./dialogContext";
import { Shell } from "./Shell";
import { OnlyRead, PersonAvatar, PersonRow, Tag } from "./bits";
import { PersonPicker } from "./PersonPicker";

const ROLE = { admin: "Admin", manager: "Manager", employee: "Employee" };

function Appearance() {
  const { mode, setMode } = useColorScheme();
  return (
    <Box>
      <Typography id="appearance" variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>Appearance</Typography>
      <ToggleButtonGroup size="small" exclusive fullWidth value={mode ?? "system"} onChange={(_, m) => m && setMode(m)} aria-labelledby="appearance">
        {(["light", "dark", "system"] as const).map((m) => <ToggleButton key={m} value={m} sx={{ textTransform: "none", py: 0.5 }}>{{ light: "Light", dark: "Dark", system: "Same as device" }[m]}</ToggleButton>)}
      </ToggleButtonGroup>
    </Box>
  );
}

/** Without a server there is no sign-in, so this lets one person see the app the way others would. */
function ViewAs({ close }: { close: () => void }) {
  const { live, dispatch, userId } = useOrg();
  const data = live.data;
  const navigate = useNavigate();
  const people = Object.values(data.people);
  const teams = new Map<string, number>();
  Object.values(data.teams).forEach((t) => t.managerId && teams.set(t.managerId, (teams.get(t.managerId) ?? 0) + 1));
  const busiest = [...teams].sort((a, b) => b[1] - a[1]).map(([id]) => data.people[id]).find((p) => p && roleOf(data, p.id) === "manager");
  const quick = [data.people[data.adminIds[0]], busiest, people.find((p) => p.status !== "open" && roleOf(data, p.id) === "employee")].flatMap((p) => (p && p.id !== userId ? [p] : []));
  const choose = (id: string | null) => {
    if (!id) return;
    close();
    dispatch(viewAs(id));
    navigate("/organization");
  };
  return (
    <>
      <Box>
        <Typography sx={{ fontWeight: 700 }}>View as</Typography>
        <Typography variant="body2" color="textSecondary">See the app the way someone else does. This copy has no sign-in, so anyone using this browser can switch.</Typography>
      </Box>
      <Box>{quick.map((p) => <PersonRow key={p.id} data={data} person={p} onClick={() => choose(p.id)} action={<Tag>{ROLE[roleOf(data, p.id)]}</Tag>} />)}</Box>
      <PersonPicker data={data} label="Someone else" value={null} onChange={choose} hide={(p) => p.status === "open"} />
    </>
  );
}

function PasswordDialog({ first, onClose }: { first: boolean; onClose: () => void }) {
  const { dispatch } = useOrg();
  const [form, setForm] = useState({ current: "", next: "", again: "" });
  const field = (key: keyof typeof form, label: string, more: object = {}) => <TextField label={label} type="password" autoComplete={key === "current" ? "current-password" : "new-password"} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...more} />;
  return (
    <Shell title={first ? "Choose a password" : "Change password"} submit="Save password" onClose={onClose} onSubmit={async () => {
      if (form.next !== form.again) return { ok: false, error: "The two new passwords aren't the same." };
      try {
        await accounts.changePassword(form.current, form.next);
      } catch (e) { return { ok: false, error: (e as Error).message }; }
      dispatch(notify({ text: "Password saved. Other devices were signed out.", tone: "success" }));
      return { ok: true };
    }}>
      {!first && field("current", "Current password", { autoFocus: true })}
      {field("next", "New password", { helperText: "At least 10 characters. A few words together work well." })}
      {field("again", "Same password again")}
    </Shell>
  );
}

export function AccountMenu() {
  const { live, userId, liveRole, view, server, dispatch } = useOrg();
  const ask = useDialogs();
  const [at, setAt] = useState<HTMLElement | null>(null);
  const [hasPassword, setHasPassword] = useState<boolean | null>(null);
  const [password, setPassword] = useState(false);
  useEffect(() => { if (server && at) accounts.session().then((s) => setHasPassword(s.hasPassword), () => {}); }, [server, at]);
  const me = userId ? live.data.people[userId] : undefined;
  if (!me) return null;
  const close = () => setAt(null);
  return (
    <>
      <ButtonBase onClick={(e) => setAt(e.currentTarget)} aria-haspopup="dialog" sx={{ gap: 1, px: 1, py: 0.5, borderRadius: 1, "&:hover": { bgcolor: "action.hover" } }}>
        <OnlyRead>{server ? "Your account:" : "Viewing as"} {me.name}, {ROLE[liveRole]}</OnlyRead>
        <PersonAvatar data={live.data} person={me} size={32} />
        <Box aria-hidden sx={{ textAlign: "left", display: { xs: "none", lg: "block" } }}>
          <Typography variant="body2" noWrap sx={{ fontWeight: 600, lineHeight: 1.2, maxWidth: 140 }}>{me.name}</Typography>
          <Typography variant="caption" color="textSecondary" sx={{ lineHeight: 1.2 }}>{ROLE[liveRole]}</Typography>
        </Box>
        <ExpandMore fontSize="small" />
      </ButtonBase>
      <Popover open={Boolean(at)} anchorEl={at} onClose={close} anchorOrigin={{ vertical: "bottom", horizontal: "right" }} transformOrigin={{ vertical: "top", horizontal: "right" }} slotProps={{ paper: { role: "dialog", "aria-label": server ? "Your account" : "View as" } }}>
        <Box sx={{ width: 340, maxWidth: "100%", p: 2, display: "grid", gap: 1.5 }}>
          {server ? (
            <Box>
              <Typography sx={{ fontWeight: 700 }}>{me.name}</Typography>
              <Typography variant="body2" color="textSecondary">{me.email}</Typography>
            </Box>
          ) : <ViewAs close={close} />}
          <Divider />
          <Appearance />
          <Divider />
          <Box sx={{ display: "grid", justifyItems: "start", mx: -0.75 }}>
            {view === "live" && <Button onClick={() => { close(); ask({ type: "profile" }); }}>Edit your profile</Button>}
            {server && hasPassword !== null && <Button onClick={() => { close(); setPassword(true); }}>{hasPassword ? "Change password" : "Choose a password"}</Button>}
            {server && <Button onClick={() => accounts.signOut().then(() => dispatch(signedOut()), (e: Error) => dispatch(notify({ text: e.message, tone: "error" })))}>Sign out</Button>}
          </Box>
        </Box>
      </Popover>
      {password && <PasswordDialog first={!hasPassword} onClose={() => setPassword(false)} />}
    </>
  );
}
