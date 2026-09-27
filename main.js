const { app, BrowserWindow, ipcMain, Notification, Menu, dock } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

const configPath = path.join(app.getPath('userData'), 'config.json');

const defaultConfig = {
  pomodoro: 30,
  shortBreak: 15,
  longBreak: 30,
  useSequence: false,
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
    width: 480,
    height: 420,
    minWidth: 380,
    minHeight: 340,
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
