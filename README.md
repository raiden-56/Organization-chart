# Organization chart

An interactive org chart for a whole company, from a start-up to several thousand people: a chart anyone can explore, requests for managers, and an admin side with Excel import, draft reorganizations, insights and history. It handles managers who run several teams.

Built with React, TypeScript, MUI, Redux Toolkit and React Flow. The server uses Node, Hono and SQLite, and needs no separate database.

## Try it on your own computer

You need Node 24 or newer.

```
npm install
npm run dev
```

This opens with a sample organization and has **no sign-in**. Everything stays in your browser, and "View as" lets you see the app as an employee, a manager or an admin.

## Run it for your organization

```
npm install
npm run build
npm start
```

Open http://localhost:3000, enter the setup code printed in the terminal, and you are the first admin. Then import your people from Excel and create sign-in links for them in **Admin > Sign-in access**.

To put it on a real address with HTTPS, work accounts (Microsoft, Okta, Google...) and backups, see [docs/DEPLOY.md](docs/DEPLOY.md).

## What each person can do

| | Employee | Manager | Admin |
|---|---|---|---|
| Browse chart, people and teams, search, share a link, save as image or PDF | Yes | Yes | Yes |
| Edit their own phone, location, photo and introduction | Yes | Yes | Yes |
| Create own teams, move people between own teams, see insights | | Yes | Yes |
| Ask to add, move or remove someone below them | | Yes | Edits directly |
| Edit everyone, drag to rearrange, bulk changes, Excel import and export | | | Yes |
| Draft a reorganization privately, compare it and publish it | | | Yes |
| Approvals, history, undo, the chart on a past date, sign-in access, settings | | | Yes |

Admins are chosen in Settings. Anyone with direct reports or a team is a manager. With the server, these rules are checked there for every request.

## How managers with several teams work

- Each person reports to one manager. That keeps the chart a tree.
- A manager can run any number of teams. With two or more, the chart gives each team its own card.
- A person can be in several teams, including teams run by someone other than their manager.
- Second managers are dotted lines and don't change the tree.
- Placing someone under a manager with several teams asks which team it is for.

In Excel, add one row per team on the Teams sheet and repeat the Manager ID.

## Commands

| | |
|---|---|
| `npm run dev` | The app alone, saved in your browser, on port 5180 |
| `npm run dev:server` | The app with the real server, on port 5181 |
| `npm test` | Rules, import, plans, and the server including attempts to get around permissions |
| `npm run test:browser` | The built app in a real browser, with accessibility checks. Run `npm run build` first |
| `npm run lint` | Code checks |

## Where things are

```
server/        Sign-in, permissions, storage, live updates. docs/SERVER.md explains it
src/features/organization/
  model/       Rules with no UI, shared by the browser and the server (tested)
    commands.ts  Every edit there is, who may make it, history and undo
    plan.ts      Comparing two versions and merging a plan into the live chart
  api/         Where the data lives: this browser, or the server
  store/       Redux state
  components/  Chart, dialogs, details panel, import steps
  pages/       Chart, People, Teams, My teams, Insights, Admin, sign-in, Help
e2e/           Browser tests
```
