const { app, BrowserWindow, ipcMain, Notification, Menu, dialog } = require('electron');
const { pathToFileURL, fileURLToPath } = require('url');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');

const configPath = path.join(app.getPath('userData'), 'config.json');

const defaultConfig = {
  pomodoro: 30,
  shortBreak: 15,
  longBreak: 30,
  useSequence: false,
  wallpaper: 'sunset',
  wallpaperAuto: false,
  wallpaperInterval: 60,
  wallpaperOrder: 'sequence',
  wallpaperSource: 'all',
  freezeUnfocused: false,
};

function loadConfig() {
  try {
    const raw = fs.readFileSync(configPath, 'utf-8');
    return { ...defaultConfig, ...JSON.parse(raw) };
  } catch {
    return { ...defaultConfig };
  }
}

function saveConfig(cfg) {
  fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2));
}

let mainWindow;
let flashInterval = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 560,
    height: 760,
    minWidth: 440,
    minHeight: 680,
    resizable: true,
    fullscreenable: true,
    title: 'Pomodoro',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile('index.html');

  mainWindow.webContents.on('before-input-event', (event, input) => {
    const key = input.key.toLowerCase();
    if ((input.meta || input.control) && key === 'f') {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    }
    if (key === 'escape' && mainWindow.isFullScreen()) {
      mainWindow.setFullScreen(false);
    }
  });
}

function stopDockFlash() {
  if (flashInterval) {
    clearInterval(flashInterval);
    flashInterval = null;
  }
  if (process.platform === 'darwin') {
    app.dock.setBadge('');
  }
}

function startDockFlash() {
  if (process.platform !== 'darwin') return;
  stopDockFlash();
  app.dock.bounce('critical');
  let on = false;
  flashInterval = setInterval(() => {
    app.dock.setBadge(on ? '' : '⏰');
    on = !on;
  }, 600);
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('get-config', () => loadConfig());

ipcMain.handle('save-config', (event, cfg) => {
  saveConfig(cfg);
  return loadConfig();
});

ipcMain.on('timer-ended', (event, label) => {
  startDockFlash();

  const notif = new Notification({
    title: 'Pomodoro',
    body: `${label} finished!`,
    silent: false,
  });
  notif.show();
});

ipcMain.on('clear-dock-flash', () => {
  stopDockFlash();
});

ipcMain.on('window-focused-clear', () => {
  stopDockFlash();
});

app.on('browser-window-focus', () => {
  stopDockFlash();
});

// Spotify desktop app control via AppleScript (macOS only, fully local).
// The "is running" check keeps osascript from launching Spotify.
function runOsa(lines) {
  return new Promise((resolve) => {
    if (process.platform !== 'darwin') return resolve('closed');
    const args = lines.flatMap((l) => ['-e', l]);
    execFile('osascript', args, { timeout: 3000 }, (err, stdout) => {
      resolve(err ? 'closed' : stdout.trim());
    });
  });
}

ipcMain.handle('spotify-get-state', async () => {
  const out = await runOsa([
    'if application "Spotify" is running then',
    'tell application "Spotify"',
    'set pstate to player state as string',
    'if pstate is "stopped" then return "stopped"',
    'set pos to player position',
    'set dur to duration of current track',
    'set vol to sound volume',
    'return pstate & "||" & (name of current track) & "||" & (artist of current track) & "||" & (artwork url of current track) & "||" & ((pos as integer) as string) & "||" & ((dur as integer) as string) & "||" & ((vol as integer) as string)',
    'end tell',
    'else',
    'return "closed"',
    'end if',
  ]);
  if (out === 'closed' || out === 'stopped' || !out) return { status: out || 'closed' };
  const [status, track, artist, artUrl, pos, durMs, vol] = out.split('||');
  return {
    status, track, artist,
    art: await getArtwork(artUrl),
    position: Number(pos) || 0,
    duration: (Number(durMs) || 0) / 1000,
    volume: Number.isFinite(Number(vol)) ? Number(vol) : 50,
  };
});

// Cover art is fetched once per track in the main process and handed to the
// renderer as a data URL. Offline or on failure the widget just shows no art.
let artCache = { url: null, dataUrl: null };
async function getArtwork(url) {
  if (!url) return null;
  if (artCache.url === url) return artCache.dataUrl;
  let dataUrl = null;
  try {
    const res = await fetch(url);
    const buf = Buffer.from(await res.arrayBuffer());
    dataUrl = `data:${res.headers.get('content-type') || 'image/jpeg'};base64,${buf.toString('base64')}`;
  } catch {}
  artCache = { url, dataUrl };
  return dataUrl;
}

ipcMain.handle('spotify-skip', async (event, dir) => {
  const cmd = dir === 'previous' ? 'previous track' : 'next track';
  await runOsa([
    'if application "Spotify" is running then',
    `tell application "Spotify" to ${cmd}`,
    'end if',
  ]);
});

ipcMain.handle('spotify-toggle', async () => {
  await runOsa([
    'if application "Spotify" is running then',
    'tell application "Spotify" to playpause',
    'end if',
  ]);
});

ipcMain.handle('spotify-seek', async (event, sec) => {
  if (!Number.isFinite(sec) || sec < 0) return;
  await runOsa([
    'if application "Spotify" is running then',
    `tell application "Spotify" to set player position to ${Math.floor(sec)}`,
    'end if',
  ]);
});

// User-imported wallpapers live in userData/wallpapers and are served to the
// renderer as file:// URLs. Everything stays local.
const wallpaperDir = path.join(app.getPath('userData'), 'wallpapers');
const MEDIA_TYPES = {
  mp4: 'video', webm: 'video', mov: 'video', m4v: 'video',
  gif: 'image', png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', avif: 'image',
};

const extType = (f) => MEDIA_TYPES[path.extname(f).slice(1).toLowerCase()];

// Linked wallpapers are referenced, not copied: a file:// path on any drive, or
// an http(s) URL streamed on demand. Stored apart from config.json so a
// settings save can't drop them.
const linkedPath = path.join(app.getPath('userData'), 'linked-wallpapers.json');

function loadLinked() {
  try {
    return JSON.parse(fs.readFileSync(linkedPath, 'utf-8'));
  } catch {
    return [];
  }
}

function saveLinked(list) {
  fs.writeFileSync(linkedPath, JSON.stringify(list, null, 2));
}

function addLinked(url) {
  const u = new URL(url);
  const type = extType(u.pathname);
  if (!type || !['file:', 'http:', 'https:'].includes(u.protocol)) return false;
  const id = `link:${crypto.createHash('sha1').update(u.href).digest('hex').slice(0, 12)}`;
  const list = loadLinked();
  if (!list.some((l) => l.id === id)) {
    const base = decodeURIComponent(path.basename(u.pathname));
    list.push({ id, name: path.basename(base, path.extname(base)), type, url: u.href });
    saveLinked(list);
  }
  return true;
}

function listWallpapers() {
  let copied = [];
  try {
    copied = fs.readdirSync(wallpaperDir)
      .filter((f) => extType(f))
      .map((f) => ({
        id: `file:${f}`,
        name: path.basename(f, path.extname(f)),
        type: extType(f),
        url: pathToFileURL(path.join(wallpaperDir, f)).href,
      }));
  } catch {}
  // Hide links to files on drives that aren't currently connected.
  const linked = loadLinked().filter((l) => {
    if (!l.url.startsWith('file:')) return true;
    try {
      return fs.existsSync(fileURLToPath(l.url));
    } catch {
      return false;
    }
  });
  return [...copied, ...linked];
}

ipcMain.handle('list-wallpapers', () => listWallpapers());

ipcMain.handle('import-wallpapers', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Import wallpapers',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Video / images', extensions: Object.keys(MEDIA_TYPES) }],
  });
  if (res.canceled) return listWallpapers();
  fs.mkdirSync(wallpaperDir, { recursive: true });
  for (const src of res.filePaths) {
    if (!MEDIA_TYPES[path.extname(src).slice(1).toLowerCase()]) continue;
    fs.copyFileSync(src, path.join(wallpaperDir, path.basename(src)));
  }
  return listWallpapers();
});

ipcMain.handle('link-wallpapers', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Link wallpapers (files stay where they are)',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Video / images', extensions: Object.keys(MEDIA_TYPES) }],
  });
  if (!res.canceled) res.filePaths.forEach((f) => addLinked(pathToFileURL(f).href));
  return listWallpapers();
});

ipcMain.handle('link-wallpaper-url', (event, url) => {
  try {
    const u = new URL(url);
    if (u.protocol === 'http:' || u.protocol === 'https:') addLinked(u.href);
  } catch {}
  return listWallpapers();
});

ipcMain.handle('remove-wallpaper', (event, id) => {
  if (String(id).startsWith('link:')) {
    saveLinked(loadLinked().filter((l) => l.id !== id));
    return listWallpapers();
  }
  const name = path.basename(String(id).replace(/^file:/, ''));
  try {
    fs.unlinkSync(path.join(wallpaperDir, name));
  } catch {}
  return listWallpapers();
});

ipcMain.handle('spotify-volume', async (event, vol) => {
  if (!Number.isFinite(vol)) return;
  const v = Math.min(100, Math.max(0, Math.round(vol)));
  await runOsa([
    'if application "Spotify" is running then',
    `tell application "Spotify" to set sound volume to ${v}`,
    'end if',
  ]);
});
