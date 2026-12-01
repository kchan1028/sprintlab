# Architecture and data model

## Overview

SprintLab v1 is a single-page React app with browser-local core data and an optional serverless drafter. All data lives in the browser's localStorage. Three rules keep it easy to test and easy to move to a server later:

1. **Components** render state and dispatch actions. They don't touch storage.
2. **Domain functions** (`src/domain/`) hold the rules: validation, allowed status values, one active sprint per project. They are pure TypeScript and unit-tested.
3. **The repository** (`src/repository/`) is the only code that reads or writes localStorage. It handles the schema version, migrations, corrupt data and export/import.

```mermaid
flowchart TD
  UI[React components<br/>screens, forms, dialogs] -->|dispatch actions| State[App state<br/>action dispatch + Context]
  State -->|read state| UI
  State --> Domain[domain/<br/>validation, status and sprint rules<br/>pure TS, unit-tested]
  State --> Repo[repository/<br/>load, save, migrate, export, import]
  Repo --> LS[(localStorage)]
  UI -. optional .-> Fn["/api/draft-stories<br/>Pages Function"]
  Fn -. optional .-> Claude[Claude API]
```

## AI story drafter (#17, optional)

The one server-side piece. Decision record: [ADR-0002](adr/0002-ai-drafter.md).

- `functions/api/draft-stories.ts` is the Cloudflare Pages route; it calls `handleDraftStories` in `server/draftStories.ts`, which holds the logic and its tests (kept out of `functions/` so tests aren't routed).
- `GET` returns `{ enabled }`, true only when `ANTHROPIC_API_KEY` is set. `POST { request, projectName, projectDescription }` returns `{ stories }` or `{ error }` with a status code.
- `src/domain/drafts.ts` is shared by the app and the function: request limits, the output JSON schema and `parseDrafts`, which both sides use to check untrusted output.
- `src/features/drafts/` renders the section only when the function reports a key. Drafts stay in component state until **Add to backlog** dispatches `workItems/added`, one save.

## Routes

React Router 8 in declarative mode (`BrowserRouter` + `Routes`). Cloudflare Pages serves `index.html` for unknown paths, so deep links work after a reload.

| Path | Screen |
|---|---|
| `/` | Projects list. **Import from Jira** opens the same CSV import as Your data. |
| `/projects/:projectId` | Project board with built-in and project-specific status columns. The board opens on the active sprint when one exists. Use `?sprint=all`, `?sprint=none`, or `?sprint=<id>` to choose a filter. An unknown sprint ID shows all items. |
| `/projects/:projectId/sprints` | Current sprint progress and actions, upcoming sprint planning, and completed sprint history. |
| `/data` | Your data: export all data as JSON, import a backup (validated, previewed, replaces everything after confirmation), or add and update Jira CSV issues by key in a selected project through `src/features/data/JiraImportSection.tsx` and `src/domain/jiraCsv.ts` |
| `*` | Page not found |

## Data model

```ts
type BuiltInStatus = 'backlog' | 'ready' | 'in_progress' | 'review' | 'done';
type CustomStatusId = `custom:${number}`;
type Status = BuiltInStatus | CustomStatusId;

interface CustomStatus {
  id: CustomStatusId;
  name: string;
  category: BuiltInStatus;
}
type Priority = 'low' | 'medium' | 'high' | 'critical';

interface AppData {
  schemaVersion: number;
  projects: Project[];
  workItems: WorkItem[];
  sprints: Sprint[];
}

interface Project {
  customStatuses?: CustomStatus[]; // added by Jira imports
  id: string;
  name: string;            // trimmed, 1–80 chars
  description: string;
  createdAt: string;       // ISO 8601
  updatedAt: string;
}

interface WorkItem {
  id: string;
  projectId: string;
  type: 'story' | 'bug';
  title: string;           // required
  description: string;
  jiraFields?: { name: string; value: string }[]; // Original CSV columns, including duplicates and empty cells
  jiraComments?: string[]; // present when a Jira CSV included Comment columns
  priority: Priority;
  acceptanceCriteria: string[]; // replaced when a Jira CSV includes an Acceptance Criteria column
  status: Status;
  sprintId: string | null; // null = in the backlog
  createdAt: string;
  updatedAt: string;
}

interface Sprint {
  id: string;
  projectId: string;
  name: string;
  goal: string;
  startDate: string;       // YYYY-MM-DD
  endDate: string;         // not before startDate
  state: 'planned' | 'active' | 'completed';
  review: string;
  retro: { wentWell: string; toImprove: string; actions: string };
}
```

```mermaid
erDiagram
  PROJECT ||--o{ WORK_ITEM : contains
  PROJECT ||--o{ SPRINT : has
  SPRINT |o--o{ WORK_ITEM : "assigned to"
```

### Rules

- A project has at most one `active` sprint. Sprints are created `planned`; starting one is blocked while another in the same project is active.
- Sprint dates are `YYYY-MM-DD` and the end date can't be before the start. New sprints default to a one-week range starting the day after the latest sprint ends (or today).
- Work items can be assigned only to a `planned` or `active` sprint in the same project. Items already in a `completed` sprint keep showing it, but nothing new can be assigned to it.
- Deleting a project (after an inline confirmation showing what will go) deletes its work items and sprints.
- Import uses the same parser as loading (`parseAppData`) plus cross-record checks (`integrityProblem`: unique ids, references within a project, at most one active sprint). Import **replaces** all data rather than merging, so ids can't collide. Invalid files change nothing.
- Completing an active sprint (one save) keeps Done items in it and moves unfinished items to the product backlog (`sprintId: null`) or to a planned sprint in the same project; items keep their status.
- A completed sprint is read-only except its review and retro, which stay editable.
- Data is stored under one localStorage key as a single JSON document. Loading checks the top-level shape **and every record's fields and types** (`src/repository/validate.ts`). If anything fails, the app shows a recoverable error and offers a download of the raw data or a reset. It never silently overwrites.
- If a save fails (storage full or blocked), changes stay in memory. A banner offers **Try saving again** and **Download a copy**, and the browser asks for confirmation before the tab closes.
- An error boundary around the routes replaces a blank page with a recovery message (reload, download a copy).

## Appearance preferences

`src/repository/appearance.ts` owns the separate `sprintlab:appearance` localStorage key. Its closed values are system/light/dark; read failures fall back to System and write failures return a result. The preference is reflected in `<meta name="color-scheme">`, which CSS maps to `color-scheme` with `:has()`. A tiny inline script in `index.html` sets it from the saved value before first paint (the one place outside `src/repository/` that reads localStorage, kept there to avoid a flash of the wrong theme; the production CSP allows it by hash). `AppearanceSelect` keeps the meta current, follows changes from other tabs, and reports failed persistence. Choosing System removes the key. CSS `color-scheme` and semantic `light-dark()` tokens handle system changes without extra event listeners. Project export/import and schema version stay unchanged.

## Documentation boundaries

This file owns technical structure and the browser-local data model; SprintLab has no database schema, so no competing DATA_MODEL.md is introduced. Requirements live in [PRODUCT.md](../PRODUCT.md), status in [roadmap.md](../roadmap.md), and accepted decisions remain at their existing paths through the [decision index](decisions/README.md). The UI dispatches actions through AppDataProvider and appReducer; persistence remains behind the repository boundary.

The diagrams above show how browser features delegate rules and storage, and how projects contain work items and sprints. The optional server path exists only for drafting; it does not store project data.
