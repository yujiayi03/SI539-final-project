# Student Life Planner

Student Life Planner is a browser-based academic planner for organizing assignments, scheduling study sessions, and planning around calendar events. It uses vanilla JavaScript modules, HTML, and CSS; no application backend is required. Planner data stays in the browser's LocalStorage.

## Features

- Create, edit, complete, filter, search, and sort tasks.
- Schedule independent or task-linked study sessions. Edit a session’s title without changing the linked task. In the weekly grid, drag a session to move it or drag its top or bottom handle to adjust its duration.
- View the calendar by week or month, with a mobile-friendly agenda. Imported calendars use the exact Purple, Blue, Coral/Pink, Mint/Green, and Warm Orange color sets. Choose a calendar’s color in its Calendar settings, directly below Display name; its background, text, and accent are consistent across the calendar list and week, month, and mobile views.
- Generate explainable study suggestions based on task deadlines, availability preferences, and calendar conflicts.
- Import `.ics` calendar files from Canvas or other calendar apps. Imported events are read-only.
- Export study sessions as `.ics` and export or restore planner data as JSON.
- Reset locally stored planner data from Settings after confirmation.

## Run locally

Requires Python 3. Start the static server from the project root:

```bash
python -m http.server 8000
```

Open <http://localhost:8000> in your browser. You can also use any static file server that serves the project root; the app uses ES modules and should not be opened directly as a `file:` URL.

## Data and privacy

Tasks, study sessions, preferences, and imported calendar data are stored in LocalStorage for the current browser and origin. They do not sync between browsers or devices. Use Settings to export a JSON backup before clearing data or changing browsers. Imported calendar events are read-only; only study sessions created in the planner can be edited or moved.

## Deployment

The site is deployed as a static GitHub Pages site from the `main` branch using the workflow in `.github/workflows/pages.yml`. Pushes to `main` trigger deployment.

## Project layout

- `index.html` - application shell and entry point.
- `css/` - design tokens, global styles, layout, components, and responsive rules.
- `js/` - task and session management, calendar rendering and import/export, scheduling, backups, and navigation.
- `vendor/` - locally bundled iCalendar parsing library and its license.
- `.github/workflows/pages.yml` - GitHub Pages deployment workflow.
