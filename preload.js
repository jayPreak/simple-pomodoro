const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pomodoroAPI', {
  getConfig: () => ipcRenderer.invoke('get-config'),
  saveConfig: (cfg) => ipcRenderer.invoke('save-config', cfg),
  timerEnded: (label) => ipcRenderer.send('timer-ended', label),
  clearDockFlash: () => ipcRenderer.send('clear-dock-flash'),
  spotifyGetState: () => ipcRenderer.invoke('spotify-get-state'),
  spotifySkip: (dir) => ipcRenderer.invoke('spotify-skip', dir),
  spotifyToggle: () => ipcRenderer.invoke('spotify-toggle'),
  listWallpapers: () => ipcRenderer.invoke('list-wallpapers'),
  importWallpapers: () => ipcRenderer.invoke('import-wallpapers'),
  linkWallpapers: () => ipcRenderer.invoke('link-wallpapers'),
  linkWallpaperUrl: (url) => ipcRenderer.invoke('link-wallpaper-url', url),
  removeWallpaper: (id) => ipcRenderer.invoke('remove-wallpaper', id),
  spotifyVolume: (v) => ipcRenderer.invoke('spotify-volume', v),
  spotifySeek: (sec) => ipcRenderer.invoke('spotify-seek', sec),
});
