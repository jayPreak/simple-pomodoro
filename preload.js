const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pomodoroAPI', {
  getConfig: () => ipcRenderer.invoke('get-config'),
  saveConfig: (cfg) => ipcRenderer.invoke('save-config', cfg),
  timerEnded: (label) => ipcRenderer.send('timer-ended', label),
  clearDockFlash: () => ipcRenderer.send('clear-dock-flash'),
});
