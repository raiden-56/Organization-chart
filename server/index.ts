import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { Access } from "./access";
import { createApp, newSetupCode } from "./app";
import { createSso } from "./sso";
import { Store } from "./store";

const env = process.env;
const refuse = (why: string): never => { console.error(why); process.exit(1); };
/** An empty line in .env counts as not set. */
function whole(name: string, usual: number, min: number, max: number): number {
  const n = Number(env[name] || usual);
  return Number.isInteger(n) && n >= min && n <= max ? n : refuse(`${name} must be a whole number from ${min} to ${max}, not "${env[name]}".`);
}
const port = whole("PORT", 3000, 1, 65_535);
const sessionDays = whole("SESSION_DAYS", 7, 1, 400);
const baseUrl = env.BASE_URL || `http://localhost:${port}`;
if (!/^https?:$/.test(URL.canParse(baseUrl) ? new URL(baseUrl).protocol : "")) refuse(`BASE_URL must be an address such as https://org.example.com, not "${baseUrl}".`);
const local = ["localhost", "127.0.0.1", "[::1]"].includes(new URL(baseUrl).hostname);
if (!local && !baseUrl.startsWith("https:") && env.ALLOW_HTTP !== "true") {
  refuse("BASE_URL must start with https:// because people type passwords into this app.\nOn a private test network you can set ALLOW_HTTP=true.");
}
const given = ["OIDC_ISSUER", "OIDC_CLIENT_ID", "OIDC_CLIENT_SECRET"].filter((k) => env[k]);
if (given.length && given.length < 3) refuse("Signing in with work accounts needs OIDC_ISSUER, OIDC_CLIENT_ID and OIDC_CLIENT_SECRET, all three.");

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const store = new Store(resolve(env.DATA_DIR || join(root, "data"), "org.db"));

// Works next to a running server: a link is only a row in the database, which both read.
if (process.argv[2] === "admin-link") {
  adminLink(process.argv[3]);
  store.close();
  process.exit(process.exitCode ?? 0);
}
function adminLink(email?: string) {
  if (!store.ready) { console.error("This organization hasn't been set up yet. Start the server and use the setup code."); process.exitCode = 1; return; }
  const { data } = store.doc;
  const admins = data.adminIds.map((id) => data.people[id]).filter((p) => p?.email && p.status !== "open");
  const chosen = email ? admins.find((p) => p.email.toLowerCase() === email.toLowerCase()) : admins.length === 1 ? admins[0] : undefined;
  if (!chosen) {
    console.error(`${email ? `${email} isn't an admin.` : "Say which admin the link is for."} The admins are:\n${admins.map((p) => `  ${p.email}  ${p.name}`).join("\n")}`);
    process.exitCode = 1;
    return;
  }
  const access = new Access(store);
  const link = `${new URL(baseUrl).origin}/#invite=${access.invite(chosen)}`;
  access.log("link created", chosen.name, "The server's command line", "");
  console.log(`${chosen.name} can choose a new password here. The link works once, for 7 days:\n\n  ${link}\n`);
}

const setupCode = env.SETUP_CODE || newSetupCode();
const sso = given.length
  ? createSso({ issuer: env.OIDC_ISSUER!, clientId: env.OIDC_CLIENT_ID!, clientSecret: env.OIDC_CLIENT_SECRET!, baseUrl, label: env.OIDC_LABEL || "your work account" })
  : null;

const backup = () => { try { store.backup(); } catch (e) { console.error("The daily backup failed:", e); } };
const { app } = createApp({
  store, baseUrl, setupCode, sso, trustProxy: env.TRUST_PROXY === "true", sessionDays, onSetup: backup,
  dist: join(root, "dist"),
});
backup();
const daily = setInterval(backup, 3_600_000);

// Reachable from this computer only, unless the server was given an address for others or HOST says otherwise.
const server = serve({ fetch: app.fetch, port, hostname: env.HOST || (local ? "127.0.0.1" : "0.0.0.0") }, () => {
  console.log(`Organization chart is running at ${baseUrl}`);
  if (!store.ready) console.log(`\n  First time here? Open that address and enter this setup code: ${setupCode}\n`);
});
server.on("error", (e: NodeJS.ErrnoException) => {
  console.error(e.code === "EADDRINUSE" ? `Port ${port} is already in use. Choose another with PORT.` : e);
  process.exit(1);
});

function stop() {
  clearInterval(daily);
  server.close(() => { store.close(); process.exit(0); });
  // Open tabs hold their connection for live updates and would keep the server waiting.
  if ("closeAllConnections" in server) server.closeAllConnections();
}
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
