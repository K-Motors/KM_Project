# KM Project

A lightweight, browser-based project management tool inspired by [ProjectLibre](https://www.projectlibre.com/).
It runs entirely in the browser — no server, no account — and stores projects as plain JSON files on your disk.

**Try it online: <https://k-motors.github.io/KM_Project/>** (the latest release).

## Features

### Gantt editor

- **Task table** synchronised with a **Gantt chart** (resizable split view).
- **Automatic scheduling** (as soon as possible), recomputed on every change:
  - durations in working days, weekends and French public holidays excluded (holidays can be turned off);
  - four dependency types with positive or negative lag: finish-to-start, start-to-start, finish-to-finish, start-to-finish;
  - **summary tasks** through indentation — their dates span their subtasks, and their dependencies apply to every subtask; they can be **collapsed** to hide their subtasks (one by one, all at once, or down to an outline level), and the outline is saved with the project;
  - **milestones** (duration 0);
  - "start no earlier than" constraints, set by typing a start date or dragging a bar;
  - **percent complete** per task, rolled up to summary tasks and to the whole project (weighted by duration), shown as a darker band inside the Gantt bars;
  - circular dependencies are detected and refused.
- **Gantt interactions**: drag a bar to move it, drag its right edge to change its duration, drag the round handle onto another task to link them, double-click a link to delete it. Day / week / month zoom, today marker, non-working days shaded.
- **Filter** the Gantt rows by name, resource, resource group, status (not started, in progress, completed, late) and period; the summary tasks of the tasks found stay visible.
- **Resource vacations** are already taken into account by the scheduler: a task stretches over the days off of the resources assigned to it, and those days are hatched on its bar.
- **Open / Save / Save as** `.kmproj` files, undo / redo (100 steps), warning before losing unsaved changes.
- **Emergency backup**: unsaved work is copied to the browser storage after each change; if the tab is closed or the browser crashes, a banner offers to restore it at the next start. The backup is removed once the project is saved.
- **Built-in help** (Help button or F1): link types, lags, constraints, summary tasks, shortcuts.
- **Light and dark themes**: follows the system setting by default, or can be forced from the toolbar (remembered by the browser).

### Resources and workload

- **Resources view**: resource sheet with groups (trades such as `Mechanics;Electronics`, several per resource), capacity (100% = full time) and days off per resource.
- **Assignments**: several resources per task with an allocation percentage, typed in the Gantt table (`Alice;Bob[50%]`); unknown names offer to create the resource. Task durations are fixed: assigning resources does not change them.
- **Resource histogram in the Gantt view** (*Histogram* toolbar button, shown or hidden): the load of a chosen resource on the same time scale as the Gantt chart, with the selected task's period highlighted.
- **Workload view**: days of work per resource and per period (following the zoom), overloads in red, days off hatched, expandable to the tasks behind the load, plus a histogram of the selected resource against its capacity. Can be limited to the resources of one group.

### Import from ProjectLibre

- **Open…** also accepts MS Project XML (MSPDI) files. In ProjectLibre, use *File › Save As* and choose *MS Project XML*.
- Imported: task hierarchy, durations, milestones, % complete, the four link types with lags, "start no earlier than" / "must start on" constraints, project calendar (working week and days off), work resources with their capacity, group and days off, assignments with their units.
- An import report lists what could not be imported exactly: durations or lags that are not whole days (rounded), percentage or elapsed lags, other constraint types, material resources, resource-specific working weeks.
- French public holidays are turned off after an import so that dates match the original file.
- The imported project is not saved yet: *Save* asks where to create the `.kmproj` file.

### Planned

- Costs (resource rates, task costs).

## Getting started

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev        # development server on http://localhost:5173
npm test           # unit tests (Vitest)
npm run build      # type check + production build in dist/
npm run preview    # serve the production build
```

The production build in `dist/` is a static site: it can be opened from any static web server.

**Browser support**: Chrome and Edge are recommended. They support the File System Access API, so *Save* (Ctrl+S) writes back to the file you opened. In Firefox and Safari, opening uses a file picker and saving downloads the file.

## Desktop app

The same application is also packaged as a desktop app with [Tauri](https://tauri.app/), for those who prefer it to the web version:

- **Open / Save** use the system dialogs, and *Save* (Ctrl+S) writes back to the same file in every case (no download).
- Double-clicking a `.kmproj` file opens it in KM Project.
- **File › Recent files** lists the last 10 projects opened or saved, and the last one is reopened at startup (unless a file was double-clicked, or unsaved work is waiting to be restored).
- Closing the window with unsaved changes asks for confirmation.
- The app can only read and write the files chosen in the system dialogs (or opened from the file manager); this access is kept across restarts for the recent files.

### Development

Requirements: [Rust](https://rustup.rs/) and the [Tauri system dependencies](https://tauri.app/start/prerequisites/) (on Arch Linux: `webkit2gtk-4.1 base-devel openssl librsvg libayatana-appindicator`).

```bash
npm run desktop          # desktop window with hot reload (starts the dev server)
npm run desktop:build    # installers for the current OS in src-tauri/target/release/bundle/
npx tauri build --bundles deb   # a single bundle type (deb, rpm, appimage, msi, nsis, dmg…)
```

### Releases

Pushing a version tag (`v*`) runs the `Release` GitHub workflow. It builds the desktop installers for Linux (`.deb`, `.rpm`, `.AppImage`), Windows (`.msi`, `.exe`) and macOS (`.dmg`, Apple Silicon and Intel), plus the web version (`km-project-web-v….zip`), attaches them to a draft GitHub release and **publishes it once every build has succeeded**:

1. Bump `version` in `package.json` (the desktop app reads it from there; also update `src-tauri/Cargo.toml`) and commit. `npm run release-notes` previews the notes of the commits since the last tag.
2. Push a matching tag: `git tag v0.2.0 && git push origin v0.2.0`. The workflow stops right away if the tag does not match the version.
3. Nothing else to do: the release is published at the end of the workflow. If a build fails, the release stays a draft; re-run the failed jobs from the *Actions* tab and it is published once they succeed.

The release notes are generated from the [Conventional Commits](https://www.conventionalcommits.org) since the previous tag, grouped by type (features, fixes, documentation…), with [git-cliff](https://git-cliff.org) and `cliff.toml`. Commits that do not follow the convention are left out.

The same tag also runs the `Pages` workflow, which builds the web version and publishes it to <https://k-motors.github.io/KM_Project/> (pushes to `main` do not update the site). It can also be run by hand from the *Actions* tab.

To install the web version yourself, unzip `km-project-web-v….zip` on any static web server (any folder). It must be served over HTTP(S): opening `index.html` directly from the disk does not work.

The installers are not code-signed: Windows SmartScreen and macOS Gatekeeper show a warning on first launch (on macOS: right-click › *Open*).

## Usage

### Editing tasks

| Column | What to type |
| --- | --- |
| Name | Free text. Type in the empty last row to append a new task. |
| Duration | Working days: `5`, `5d`, `5 days`, or weeks: `2w` (= 10 days). `0` makes a milestone. |
| Start | `dd/mm/yyyy`, `dd/mm/yy` or `dd/mm`, or the date picker (calendar button of the cell). Sets a "start no earlier than" constraint (shown in blue). Clear the cell to remove it. |
| Finish | A date (typed or picked); the duration is recomputed accordingly. |
| % Done | `0` to `100` (`50` or `50%`). Computed for summary tasks. |
| Predecessors | Row numbers separated by `;`, see below. |
| Resources | Resource names separated by `;`, with an optional allocation: `Alice;Bob[50%]` (default 100%). The existing resources are suggested while typing (↑ / ↓, then Enter or Tab). |

Summary task durations and dates are computed and read-only, and summary tasks cannot have resources.

#### Collapsing summary tasks

Click the ▾ / ▸ arrow before the name of a summary task to hide or show its subtasks, or press Alt+← / Alt+→ on the selected task (Alt+← on a subtask collapses its summary task). The toolbar has **Collapse all**, **Expand all** and **Show level…** (e.g. *Level 2*: the top-level tasks and their direct subtasks). Row numbers do not change, the Gantt bars of collapsed summary tasks stay visible, and links to hidden tasks are not drawn. The outline is saved in the file (`collapsed` on the task), and collapsing or expanding can be undone. When a filter is active, collapsed summary tasks still hide their subtasks.

#### Reordering tasks

Grab a task by its row number (`#` column) and drop it elsewhere: it moves with its subtasks, and a blue line shows where it will land. The task takes the level of the row above it, or becomes the first subtask when dropped right below a summary task. Use indent / outdent afterwards to adjust its level. Alt+Shift+↑ / ↓ moves the selected task among its siblings from the keyboard.

#### Predecessor syntax

The same notation as ProjectLibre: `<row><type><lag>`.

| Code | Meaning | Example |
| --- | --- | --- |
| `FS` (default) | finish → start | `3` or `3FS+2d` (starts 2 working days after task 3 finishes) |
| `SS` | start → start | `4SS+1d` |
| `FF` | finish → finish | `5FF` |
| `SF` | start → finish | `6SF-1d` |

Example: `2;4SS+3d`. The codes of the French version of ProjectLibre (`FD`, `DD`, `DF`) and French units (`j` for days, `s` for weeks) are accepted as well, so you can type what you are used to.

### Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| F1 | Open the help |
| Ctrl+S / Ctrl+Shift+S | Save / Save as |
| Ctrl+O | Open |
| Ctrl+Z / Ctrl+Y | Undo / Redo |
| Insert | Insert a task below the selection |
| Delete | Delete the selected task (and its subtasks) |
| Alt+Shift+→ / ← | Indent / Outdent |
| Alt+Shift+↑ / ↓ | Move the task (with its subtasks) up / down |
| ↑ / ↓ | Select the previous / next task |

## File format

Projects are saved as indented JSON with the `.kmproj` extension, so they are easy to read, diff and version.

```jsonc
{
  "format": "km-project",
  "version": 1,
  "name": "Website redesign",
  "startDate": "2026-11-02",
  "calendar": {
    "workingDays": [1, 2, 3, 4, 5],      // 0 = Sunday … 6 = Saturday
    "frenchHolidays": true,
    "holidays": ["2026-12-24"]           // extra non-working days
  },
  "tasks": [
    { "id": 1, "name": "Specifications", "level": 0, "duration": 5, "predecessors": [] },
    { "id": 2, "name": "Development", "level": 0, "duration": 10,
      "constraintStart": "2026-11-16",
      "percentComplete": 40,
      "predecessors": [{ "taskId": 1, "type": "FS", "lag": 0 }] }
  ],
  "resources": [
    { "id": 3, "name": "Alice", "capacity": 100,
      "absences": [{ "start": "2026-12-21", "end": "2027-01-01", "label": "Christmas" }] }
  ],
  "assignments": [{ "taskId": 2, "resourceId": 3, "units": 50 }],
  "nextId": 4
}
```

- Task order in the array is the display order; `level` defines the hierarchy (a task followed by deeper tasks is a summary task).
- `collapsed: true` marks a summary task whose subtasks are hidden (omitted when expanded).
- `duration` and `lag` are in working days. `percentComplete` (0–100) is omitted when 0. Computed dates are not stored: they are recalculated when the file is opened.
- Link `type`: `FS`, `SS`, `FF` or `SF`.
- Files are validated when opened; files written by a newer version of the format are rejected.

## Views

Switch views with the buttons on the left of the toolbar:

- **Gantt** — task table and Gantt chart.
- **Resources** — resource sheet; select a resource to edit its days off.
- **Workload** — load per resource and period. A resource assigned at u% to a task works u/100 day on each working day of the task; its capacity is capacity/100 day per working day, and 0 on its days off. A period is flagged as overloaded when at least one of its days is.

## Scheduling rules

- A task starts as early as allowed by the project start date, its "start no earlier than" constraint and its predecessors.
- Each task has its own calendar: the project calendar minus the vacations of every resource assigned to it. A day counts as worked only if all assigned resources are available.
- Lags are counted on the project calendar.
- A milestone linked to a predecessor sits at the exact end of that predecessor (e.g. Friday evening).

## Project structure

```
src-tauri/              Desktop app (Tauri): configuration, permissions, icons, minimal Rust entry point
.github/workflows/      On version tags: release builds (desktop installers and web version), GitHub Pages deployment
public/favicon.svg      App icon (source of the desktop icons: `npx tauri icon public/favicon.svg`)
src/
├── model/              Pure logic, no UI — unit tested
│   ├── types.ts        Data model (Project, Task, Link, Resource, Assignment…)
│   ├── dates.ts        Dates as integer day numbers (UTC, timezone-safe), parsing/formatting
│   ├── calendar.ts     Working calendar, French public holidays, resource absences
│   ├── scheduler.ts    Forward-pass scheduling, summary tasks, cycle detection
│   ├── ops.ts          Immutable task and resource operations (insert, delete, indent, move, link, assign…)
│   ├── outline.ts      Collapsed summary tasks: rows hidden, collapse / expand / show level
│   ├── format.ts       Text ⇄ value conversion for table cells
│   ├── suggest.ts      Resource names suggested while typing the resources of a task
│   ├── project.ts      Empty/demo projects, file serialisation and validation
│   └── workload.ts     Daily resource load and capacity, per-period totals and overloads
├── io/
│   ├── backup.ts       Emergency backup of unsaved work in the browser storage
│   ├── file.ts         Open/save: File System Access API, download fallback, or desktop (below)
│   ├── desktop.ts      Desktop app integration: system dialogs, files opened from the system, window
│   └── mspdi.ts        Import of MS Project XML files (ProjectLibre)
├── store.ts            Application state (Zustand) with undo/redo history
├── actions.ts          User actions shared by the toolbar, shortcuts and Gantt
├── components/         React components: Toolbar, TaskTable, GanttChart, ResourceSheet, WorkloadView,
│                       HelpDialog, shared timeline and split panes
├── theme.ts            Light / dark / auto theme
├── App.tsx             Layout, view switching, keyboard shortcuts
└── styles.css
```

Tech stack: React 19, TypeScript, Vite, Zustand, Vitest; Tauri 2 for the desktop app. The Gantt chart is hand-drawn SVG (no charting library).
