# Connecting a server

The app loads and saves one `OrgDocument` (see `src/features/organization/types/org.ts`) through `api/organizationApi.ts`. That file is the only place that knows where data lives.

## Smallest useful version

| Endpoint | Does |
|---|---|
| `GET /organization` | Returns the document, including `rev` |
| `PUT /organization` | Saves it if the sent `rev` is one higher than the stored one, otherwise answers 409 |

On a 409, load the latest version, show it, and ask the person to repeat their edit. This is enough for a small company with one or two admins.

## For larger companies

Send each edit instead of the whole document, so two admins can work at once:

| Endpoint | Who |
|---|---|
| `POST /people`, `PATCH /people/:id`, `POST /people/:id/remove` | Admin |
| `POST /people/move` with `{ ids, managerId, teamId }` | Admin |
| `POST /teams`, `PATCH /teams/:id`, `DELETE /teams/:id` | Admin, or the team's manager |
| `POST /requests` | Manager, for people below them |
| `POST /requests/:id/decide` | Admin |
| `POST /imports` (dry run), `POST /imports/:id/apply` | Admin |

## What the server must check itself

The browser's checks can be bypassed, so repeat them:

1. **Who is asking.** Sign in through the company's identity provider and match on email. Remove "View as", or limit it to admins and make it read-only.
2. **What they may do.** The rules are in `store/organizationSlice.ts` (`managerMay`, `submitRequest`, `decideRequest`).
3. **That the data stays valid.** No reporting loops, unique IDs and emails, at least one admin. `model/ops.ts` has no browser code and can be reused on a Node server.
4. **What employees receive.** Leave out anything they shouldn't see, such as requests and history.

Record the signed-in person in the history on the server, not from what the browser sends.
