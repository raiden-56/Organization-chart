# Organization chart

An interactive org chart with an admin panel, Excel import and export, and support for managers who run several teams. Built with React, TypeScript, MUI, Redux Toolkit and React Flow.

## Run it

```
npm install
npm run dev      # development
npm test         # rules, import and layout tests
npm run build    # type-check and production build
```

It opens with a sample organization. To use your own, go to **Admin > Settings > Set up a new organization**, then **Admin > Import and export**.

## What each person can do

| | Employee | Manager | Admin |
|---|---|---|---|
| Browse chart, people and teams, search, save as image | Yes | Yes | Yes |
| Create own teams, move people between own teams | | Yes | Yes |
| Ask to add, move or remove someone below them | | Yes | Edits directly |
| Edit everyone, drag to rearrange, bulk changes | | | Yes |
| Excel import and export, approvals, history and undo, settings | | | Yes |

Admins are chosen in Settings. Anyone with direct reports or a team is a manager.

## How managers with several teams work

- Each person reports to one manager. That keeps the chart a tree.
- A manager can run any number of teams. With two or more, the chart gives each team its own card.
- A person can be in several teams, including teams run by someone other than their manager.
- Second managers are dotted lines and don't change the tree.
- Placing someone under a manager with several teams asks which team it is for.

In Excel, add one row per team on the Teams sheet and repeat the Manager ID.

## Before using this with a real company

**There is no server and no sign-in yet.** Data is saved in the browser (IndexedDB), so changes aren't shared between people, and "View as" lets anyone act as anyone. The role checks shape the interface; they are not security. [docs/BACKEND.md](docs/BACKEND.md) describes what a server needs to do.

## Where things are

```
src/features/organization/
  model/       Rules with no UI: editing, import, layout, health checks, sample data (tested)
  store/       Redux state; every edit goes through change() for permission, history and undo
  api/         Loading and saving. Replace this file to connect a server
  components/  Chart, dialogs, details panel, import steps
  pages/       Chart, People, Teams, My teams, Admin, Help
```
