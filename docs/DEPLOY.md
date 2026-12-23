# Running it for your organization

One process serves the app and keeps the data in one SQLite file. That is enough for thousands of people. Run **one copy only**: the live data is held in memory, so two copies would overwrite each other.

## With Docker

1. Copy `.env.example` to `.env` and set `BASE_URL` to the address people will use.
2. Run `docker compose up -d --build`.
3. Run `docker compose logs org-chart` to see the setup code, open the address and set it up.

## Without Docker

```
npm ci
npm run build
```

Copy `.env.example` to `.env` and fill it in, then run `npm start` as a service that restarts by itself. Set `DATA_DIR` to a folder that is kept between releases.

## HTTPS

People type passwords, so the server refuses to start on a public address without `https://`. Put a reverse proxy such as Caddy, nginx or your company's load balancer in front:

- Pass requests to port 3000 and keep the `Host` header.
- Have it set `X-Forwarded-For`, then set `TRUST_PROXY=true`. Without that setting everyone seems to come from the proxy's address and shares one limit on failed sign-ins. Never set it when people can also reach the app without the proxy: they could pretend to be at another address and get around that limit. `compose.yaml` only opens port 3000 to the same computer for this reason.
- Turn off response buffering for `/api/events`, which carries live updates.

## Signing in with work accounts

Any OpenID Connect provider works. Register an application with the redirect address `BASE_URL/api/sso/callback`, then set `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` and `OIDC_LABEL`.

- People are matched by email address, so the address in the chart must be the one they sign in with.
- For Microsoft Entra ID, use your own tenant's issuer. The shared `common` and `organizations` ones are refused, because anyone with a Microsoft account could then sign in.
- Someone who isn't in the chart can't sign in.

Without this, admins create sign-in links in **Admin > Sign-in access**. The app doesn't send email: admins pass the links on themselves.

## Backups

When you finish setting up, and each day after that, the server saves a copy in `DATA_DIR/backups` and keeps the last 14. Copy that folder to another machine as well. To restore, stop the server, replace `org.db` with a backup (delete `org.db-wal` and `org.db-shm` if they exist) and start it again.

The files contain names, contact details and photos, so protect them like any other staff data.

## When someone leaves

Removing them from the chart, or turning their place into an open position, signs them out everywhere at once and closes their open requests.

If you type a new person over an old record instead, access ends once both the name and the email have changed. The new person needs their own sign-in link.

## If every admin is locked out

The app refuses any change that would leave no admin able to sign in. If the last admin forgets their password, create a link for them on the server, even while it is running:

```
npm run admin-link -- ada@example.com
```

With Docker: `docker compose exec org-chart node dist-server/index.js admin-link ada@example.com`. Without an address it lists the admins.
