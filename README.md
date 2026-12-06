# Dev Server Manager

A macOS desktop app (Electron) that shows which development servers are currently running on your machine and lets you stop them with one click.

![screenshot](docs/screenshot.png)

## Features

- **Automatic detection** — scans all TCP listening ports (`lsof`) and identifies likely dev servers (`ps` command lines): Vite, webpack, Next.js, `ng serve`, nodemon, ts-node, uvicorn, `manage.py runserver`, Rails/Puma, deno, bun, `go run`, and more. Node/Python processes on common dev ports are flagged too.
- **One-click stop** — sends `SIGTERM` first, waits up to 4s for a graceful exit, then escalates to `SIGKILL`. Confirmation dialog included.
- **Filter toggle** — show only dev servers, or all listening processes.
- **Proper macOS app** — custom icon, named "Dev Server Manager" in the menu bar (no "Electron" label).

## Getting started

```bash
npm install
npm start          # run in development
```

## Build the clickable .app

```bash
bash scripts/create-app.sh
```

This builds **`Dev Server Manager.app`** in the project root — a standalone bundle (Electron framework + your code + custom `Info.plist` and icon). Drag it to your Dock or Applications folder and double-click to run.

Regenerate the icon alone with:

```bash
node scripts/generate-icon.js
```

## Tests

```bash
ELECTRON_RUN_AS_NODE=1 npx electron smoke-test.js   # end-to-end: spawn, detect, stop
ELECTRON_RUN_AS_NODE=1 npx electron test-scan.js    # run the real scan logic live
```

## Project structure

```
main.js                       # Electron main process: scanning + stop logic
preload.js                    # secure IPC bridge
renderer/                     # UI (index.html, styles.css, renderer.js)
scripts/
  create-app.sh               # builds the .app bundle (icon + Info.plist)
  generate-icon.js            # generates build/icon.png
smoke-test.js                 # detection/stop integration test
test-scan.js                  # live scan sanity check
```

## Requirements

- macOS (uses `lsof`/`ps`; detection heuristics target Unix process listings)
- Node.js 18+