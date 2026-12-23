import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Alert, Box, Button, Checkbox, CircularProgress, Divider, FormControlLabel, Paper, TextField, Typography } from "@mui/material";
import type { Entry } from "../api/backend";
import { accounts } from "../api/serverBackend";
import { useAppDispatch } from "../hooks/useRedux";
import { start } from "../store/organizationSlice";

function Card({ title, intro, children }: { title: string; intro?: ReactNode; children?: ReactNode }) {
  return (
    <Box component="main" sx={{ minHeight: "100dvh", height: "100dvh", overflow: "auto", display: "grid", placeItems: "center", p: 2, bgcolor: "background.default" }}>
      <Paper variant="outlined" sx={{ width: "100%", maxWidth: 440, p: { xs: 3, sm: 4 }, display: "grid", gap: 2.5 }}>
        <Box>
          <Typography component="h1" variant="h5" sx={{ fontWeight: 700 }}>{title}</Typography>
          {intro && <Typography color="textSecondary" sx={{ mt: 0.5 }}>{intro}</Typography>}
        </Box>
        {children}
      </Paper>
    </Box>
  );
}

function Form({ submit, onSubmit, children }: { submit: string; onSubmit: () => Promise<unknown>; children: ReactNode }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const handle = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try { await onSubmit(); } catch (x) { setError((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <Box component="form" onSubmit={(e) => void handle(e)} noValidate sx={{ display: "grid", gap: 2 }}>
      {children}
      {error && <Alert severity="error">{error}</Alert>}
      <Button type="submit" variant="contained" size="large" disabled={busy}>{submit}</Button>
    </Box>
  );
}

/** Leaves the invitation or error out of the address, so neither ends up in a bookmark. */
const clean = () => history.replaceState(null, "", location.pathname.startsWith("/api") ? "/" : `${location.pathname}${new URLSearchParams(location.search).has("problem") ? "" : location.search}`);

const PROBLEMS: Record<string, string> = {
  sso: "That sign-in didn't finish. Try again, and ask your admin if it keeps happening.",
  unknown: "Your work account isn't in this organization chart yet. Ask your admin to add your email address.",
};

function SignIn({ sso }: { sso: string | null }) {
  const dispatch = useAppDispatch();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [problem] = useState(() => new URLSearchParams(location.search).get("problem"));
  return (
    <Card title="Sign in" intro="To see your organization chart.">
      {problem && <Alert severity="error">{PROBLEMS[problem] ?? PROBLEMS.sso}</Alert>}
      {sso && <><Button variant="contained" size="large" href="/api/sso/start">Sign in with {sso}</Button><Divider><Typography variant="body2" color="textSecondary">or with a password</Typography></Divider></>}
      <Form submit="Sign in" onSubmit={async () => { await accounts.signIn(email, password); clean(); await dispatch(start()); }}>
        <TextField label="Email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus={!sso} />
        <TextField label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Form>
      <Typography variant="body2" color="textSecondary">First time, or forgot your password? Ask an admin in your organization for a sign-in link.</Typography>
    </Card>
  );
}

function Invite({ token }: { token: string }) {
  const dispatch = useAppDispatch();
  const [who, setWho] = useState<{ name: string; email: string; company: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  useEffect(() => { accounts.lookAtInvite(token).then(setWho, (e: Error) => setError(e.message)); }, [token]);
  if (error) return <Card title="This link doesn't work" intro={error}><Button variant="outlined" onClick={() => { clean(); void dispatch(start()); }}>Go to sign in</Button></Card>;
  if (!who) return <Card title="One moment"><CircularProgress aria-label="Checking your link" /></Card>;
  return (
    <Card title={`Welcome, ${who.name}`} intro={`Choose a password for the ${who.company} organization chart. You will sign in with ${who.email}.`}>
      <Form submit="Save and sign in" onSubmit={async () => {
        if (password !== again) throw new Error("The two passwords aren't the same.");
        await accounts.acceptInvite(token, password);
        clean();
        await dispatch(start());
      }}>
        <input type="email" autoComplete="username" value={who.email} readOnly hidden />
        <TextField label="New password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} helperText="At least 10 characters. A few words together work well." autoFocus />
        <TextField label="Same password again" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
      </Form>
    </Card>
  );
}

function Setup() {
  const dispatch = useAppDispatch();
  const [form, setForm] = useState({ code: "", company: "", name: "", title: "", email: "", password: "", sample: false });
  const field = (key: "code" | "company" | "name" | "title" | "email" | "password", label: string, more: object = {}) => <TextField label={label} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...more} />;
  return (
    <Card title="Set up your organization chart" intro="You become its first admin. Next you can import everyone from Excel.">
      <Form submit="Create organization" onSubmit={async () => { await accounts.setup(form); await dispatch(start()); }}>
        {field("code", "Setup code", { autoFocus: true, autoComplete: "off", helperText: "Printed where the server was started" })}
        {field("company", "Organization name", { autoComplete: "organization" })}
        {field("name", "Your name", { autoComplete: "name" })}
        {field("title", "Your job title", { autoComplete: "organization-title" })}
        {field("email", "Your work email", { type: "email", autoComplete: "username" })}
        {field("password", "Choose a password", { type: "password", autoComplete: "new-password", helperText: "At least 10 characters" })}
        <FormControlLabel control={<Checkbox checked={form.sample} onChange={(e) => setForm({ ...form, sample: e.target.checked })} />} label="Fill it with a sample company, to try things out" />
      </Form>
    </Card>
  );
}

export default function EntryPages({ entry }: { entry: Entry }) {
  if (entry.state === "setup") return <Setup />;
  if (entry.state === "invite") return <Invite token={entry.token} />;
  return <SignIn sso={entry.state === "signIn" ? entry.sso : null} />;
}
