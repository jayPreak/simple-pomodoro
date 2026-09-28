# Simple Pomodoro

A tiny native-feeling macOS Pomodoro timer built with Electron. No accounts, no cloud, no telemetry — just a timer that flashes the dock and pings you when it's done.

![mode](https://img.shields.io/badge/platform-macOS-black)

## Features

- Three modes: **Pomodoro**, **Short Break**, **Long Break**, each with its own configurable duration
- Settings panel to change all three durations in minutes
- Optional **Pomodoro sequence**: Pomodoro → short break, repeated 4 times, then one long break — with dots tracking how many pomodoros you've completed
- When a timer ends:
  - The Dock icon bounces and flashes a badge until you click back into the app
  - A native macOS notification is shown
  - A loud alarm beep plays
- Fullscreen support (button in the UI, or `⌘F` to toggle, `Esc` to exit)
- Settings are persisted to disk between launches

## Install / Run

### Run from source

```bash
npm install
npm start
```

### Build an installable app

```bash
npm install
npx electron-builder --mac dir
cp -R dist/mac-arm64/Pomodoro.app /Applications/   # or dist/mac/Pomodoro.app on Intel Macs
xattr -cr /Applications/Pomodoro.app               # clears Gatekeeper quarantine (app is unsigned)
open /Applications/Pomodoro.app
```

You can also build a `.dmg` installer instead of a bare `.app`:

```bash
npx electron-builder --mac
```

The `.dmg` will be in `dist/`.

> The app isn't code-signed or notarized, so macOS Gatekeeper will block it on first launch unless you clear the quarantine attribute as shown above, or right-click → Open the app once.

## Usage

1. Pick a mode (pomodoro / short break / long break) at the top.
2. Press **start**. Press again to pause; use the reset (⟳) button to reset the current mode's timer.
3. Click the gear (⚙) icon to open settings and change durations or enable the Pomodoro sequence.
4. Click the fullscreen (⛶) icon, or press `⌘F`, to go fullscreen.

## Versioning

The installed app is named with its version, e.g. `Pomodoro v1.1.app`. Small updates bump the minor version (`v1.0` → `v1.1`); big updates bump the major version (`v1.x` → `v2.0`). See `CLAUDE.md` for the exact convention.

## Tech

- [Electron](https://www.electronjs.org/) — desktop shell
- Vanilla HTML/CSS/JS renderer, no framework
- `contextBridge` + `ipcRenderer`/`ipcMain` for the renderer↔main process boundary (context isolation on, no Node integration in the renderer)
- Config persisted as JSON in Electron's `userData` directory
- Alarm sound generated at runtime via the Web Audio API (no bundled audio asset)

## License

MIT (or whatever you'd like — this is a personal utility project).
