# Student Life Planner

A static, accessible academic productivity application for college students. It runs entirely in the browser and can be deployed on GitHub Pages. Tasks, sessions, preferences, and imported calendar data are stored in the current browser's LocalStorage.

## Run locally

From the project root, start any static server. For example:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000` in a browser.

## Project structure

- `css/variables.css` — centralized design tokens
- `css/base.css` — reset, typography, and global states
- `css/layout.css` — sidebar, topbar, and main application layout
- `css/components.css` — reusable buttons, cards, badges, dialogs, and feedback styles
- `css/responsive.css` — desktop, tablet, and mobile adaptations
- `js/app.js` — page rendering and application interactions
- `js/navigation.js` — routing, active state, sidebar collapse, and mobile drawer
- `js/components.js` — reusable component render and feedback helpers

## Phase 1 scope

This implementation provides the shared design system, application shell, responsive navigation, placeholder Dashboard/My Tasks/Weekly Planner views, and reusable component foundations. Assignment CRUD, local data persistence, and the complete calendar are intentionally left for later phases.

## Phase 2 scope

My Tasks now supports persistent task CRUD through LocalStorage, combined search and filters, sorting, grouped due-date sections, complete/reopen actions, validation, delete confirmation, and Dashboard task metrics. Weekly Planner scheduling is still intentionally left for a later phase.

## Phase 3 scope

The Weekly Planner now supports persistent study sessions in `student-life-planner.sessions.v1`, linked and independent sessions, week and day navigation, desktop seven-day calendar rendering, and mobile agenda rendering. Sessions remain linked to current task information and convert to independent sessions if their associated task is deleted.

## Phase 4 scope

The Smart Study Assistant now provides rule-based weekly scheduling, persistent study preferences, explainable task suggestions, individual and batch acceptance, dismissal, workload summaries, and existing-session conflict warnings. Suggestions remain separate until explicitly accepted.

## Phase 5 scope

Use **Import Calendar** to upload an `.ics` file from Canvas or another calendar app. Imported events are read-only and can be included when generating study plans. Click a study session you created to edit it. You can also export study sessions as `.ics` files.

**Settings** lets you export or restore a JSON backup, or select **Reset All Data** to clear planner data from the current browser after confirming. Export a backup first if you want to keep a copy.

### Run locally

```bash
python -m http.server 8000
```

Open `http://localhost:8000`.
