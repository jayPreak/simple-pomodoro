# CLAUDE.md

Guidance for Claude Code (or any AI agent) working in this repo.

## What this is

A single-purpose Electron app: a macOS Pomodoro timer. No backend, no build step beyond Electron/electron-builder, no framework in the renderer (plain HTML/CSS/JS).

## Architecture

- `main.js` — Electron main process. Owns the `BrowserWindow`, persists settings to `userData/config.json`, handles dock bounce/badge flashing on timer completion, shows native `Notification`s, and toggles fullscreen on `⌘F`/`Esc` via `before-input-event`.
- `preload.js` — the only bridge between renderer and main. Exposes `window.pomodoroAPI` via `contextBridge` (`getConfig`, `saveConfig`, `timerEnded`, `clearDockFlash`). Context isolation is on and Node integration is off in the renderer — keep it that way; don't add `nodeIntegration: true` or disable `contextIsolation`.
- `index.html` / `style.css` — static UI: mode tabs, big timer readout, dot indicators for the pomodoro sequence, start/reset/settings/fullscreen controls, and a settings overlay/modal.
- `wallpapers.js` — live wallpaper engine. Each scene is procedural canvas code (no image/video assets, fully offline) exposed via `window.Wallpaper` (`list`, `set`, `setAuto`, `current`). Add a scene by writing a `{id, name, colors, res, make(w, h)}` object and adding it to `SCENES`; draw with coordinates relative to `w`/`h` so it scales to 4K. Rendering is capped at 30fps and 2560px on the long side. The chosen wallpaper and auto-change flag persist in `config.json` (`wallpaper`, `wallpaperAuto`, `wallpaperInterval`, `wallpaperOrder`, `wallpaperSource`, `freezeUnfocused`). Imported/linked media play through a shared `<video>`/`<img>` layer (released on switch), not the canvas; user files live in `userData/wallpapers` and links in `userData/linked-wallpapers.json`.
- `renderer.js` — all client-side state and logic: the countdown interval, mode switching, the pomodoro-sequence auto-advance logic, the settings form, and the Web Audio alarm beep (`playAlarmSound`). No dependency on Node APIs — everything here must go through `window.pomodoroAPI` if it needs the main process.

## Key behaviors to preserve

- **Config persistence**: `main.js` reads/writes `config.json` in `app.getPath('userData')`. Defaults live in `defaultConfig` in `main.js` — keep `renderer.js`'s initial `config` object in sync with those defaults so the UI doesn't flash wrong numbers before the async `getConfig()` call resolves.
- **Dock flash**: only implemented for `process.platform === 'darwin'` (dock bounce + badge toggle via `setInterval`). It's cleared on `browser-window-focus` and via an explicit `clear-dock-flash` IPC message the renderer sends on window focus/click. If you add new "clear" triggers, route them through the same IPC channel rather than inventing a new one.
- **Pomodoro sequence**: when `config.useSequence` is true, finishing a `pomodoro` cycles to `shortBreak`, except every 4th pomodoro cycles to `longBreak`; finishing any break cycles back to `pomodoro`. `pomodorosCompleted` drives both the sequence logic and the dot indicators (`pomodorosCompleted % 4`). If sequencing is off, finishing a timer just resets the same mode — it doesn't auto-switch modes.
- **Alarm sound**: intentionally generated with `AudioContext` oscillators rather than a bundled audio file, so there's no binary asset to ship/version. If you replace it with a sound file, update `package.json`'s `build.files` to include the asset and `electron-builder`'s output.

## Building / testing changes

```bash
npm install          # first time only, or after package.json changes
npm start             # run from source via `electron .`
```

To produce a fresh installable app after making changes:

```bash
npx electron-builder --mac dir
cp -R dist/mac-arm64/Pomodoro.app /Applications/   # mac-arm64 on Apple Silicon, mac/ on Intel
xattr -cr /Applications/Pomodoro.app
open /Applications/Pomodoro.app
```

There is no automated test suite. Verify changes by running `npm start` and manually exercising: start/pause/reset, switching modes, changing settings, letting a short timer (e.g. set Pomodoro to 1 minute in settings) run out to confirm the notification/dock flash/alarm still fire, and toggling fullscreen.

## Versioning

- `package.json`'s `version` and `build.productName` (e.g. `Pomodoro v1.1`) are bumped together on every release that gets built and installed to `/Applications`, so the installed `.app` name always shows its version.
- Small/incremental updates (bug fixes, tweaks): bump the minor number — `v1.0` → `v1.1` → `v1.2`.
- Big updates (new features, breaking changes, major rewrites): bump the major number and reset minor to 0 — `v1.x` → `v2.0`.
- Keep `package.json`'s semver `version` field aligned with the productName suffix (e.g. `productName: "Pomodoro v1.1"` ↔ `version: "1.1.0"`).

## Conventions

- No external UI framework — keep the renderer vanilla JS/CSS. Don't introduce React/Vue/etc. for this size of app without discussing it first.
- No telemetry, network calls, or external services — this app should work fully offline.
- Keep `contextIsolation: true` / `nodeIntegration: false` in `main.js`'s `webPreferences`. Any new renderer↔main capability goes through `preload.js`'s `contextBridge` API, not by relaxing these settings.
