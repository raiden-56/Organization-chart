# How the server works

## Edits are commands

Everything that changes the organization is one of the commands in `src/features/organization/model/commands.ts`, such as `movePeople` or `saveTeam`. The browser sends the command, never the result. The server runs `execute()` with the signed-in person, which checks permission and validity, applies the change and writes the history. The browser-only version runs the same function, so the two can't drift apart.

A command carries only what was changed, so two people editing the same person at the same time don't undo each other.

The answer is a delta: the revision it starts from, the new revision and the changed records. The same delta goes to everyone who is signed in through `GET /api/events` (server-sent events). A browser that missed one fetches the organization again.

Any change can be undone while the records it touched are still as it left them. Managers can undo their own changes until reporting lines or teams change.

Employee and team numbers are never handed out twice. Otherwise a new person could inherit requests, planned moves or a sign-in from somebody who left.

## Plans

A plan is a full copy of the organization plus the version it started from. Publishing compares three versions (start, plan, live) field by field. Changes made to the live chart since then are kept, and only fields that both sides changed differently are put to the admin.

## Who gets what

| | Employee | Manager | Admin |
|---|---|---|---|
| People, teams, departments | Yes | Yes | Yes |
| Requests | Own | Own | All |
| History, plans, past versions, sign-in accounts | | | Yes |

## Safety

- Passwords are stored as scrypt hashes. Sessions and links are stored as hashes too, so a copy of the database can't be used to sign in.
- Session cookies are `HttpOnly` and `SameSite=Lax`, and `Secure` on HTTPS. Requests that change something must come from the app's own address.
- Password guesses are limited per person and per address. A browser where that person signed in before has its own limit, so a stranger guessing can't lock them out of it.
- Rights are checked again after a request has fully arrived, in case they were taken away meanwhile.
- A change that would leave no admin able to sign in is refused.
- Everyone except admins has a limit on changes, photos and open requests.
- A browser that stops reading live updates is disconnected.
- Every input is checked against a schema with size limits. Photos are accepted only as real JPEG, PNG or WebP data.
- A Content Security Policy allows only the app's own scripts.
- Each change is written in one database transaction. If it fails, memory is put back to match.

## Endpoints

| | |
|---|---|
| `GET /api/health` | For monitoring |
| `GET /api/session`, `POST /api/setup`, `sign-in`, `sign-out`, `password`, `invite/look`, `invite/accept` | Accounts |
| `GET /api/sso/start`, `/api/sso/callback` | Work accounts |
| `GET /api/org`, `GET /api/events` | The organization, and changes as they happen |
| `POST /api/commands` | One edit, to the live chart or to a plan |
| `POST /api/plans`, `GET` and `DELETE /api/plans/:id`, `POST /api/plans/:id/rename`, `refresh`, `publish` | Plans (admins) |
| `GET /api/org/at?time=`, `GET /api/history.csv` | The past (admins) |
| `GET /api/access`, `POST /api/access/invite`, `remove` | Who can sign in (admins) |

## Growing further

The whole organization is held in memory and one process makes all changes. That keeps it simple and quick. Running several copies side by side would need a shared database and a way to pass changes between them.
