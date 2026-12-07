// Browser stand-in for the Electron preload bridge (window.pomodoroAPI).
// Config lives in localStorage; Spotify control is desktop-only, so it reports "closed".
(() => {
  const CFG = 'pomodoro:config';
  const LINKS = 'pomodoro:linked-wallpapers';
  const defaults = {
    pomodoro: 30, shortBreak: 15, longBreak: 30, useSequence: false,
    wallpaper: 'sunset', wallpaperAuto: false, wallpaperInterval: 60,
    wallpaperOrder: 'sequence', wallpaperSource: 'all', freezeUnfocused: false,
  };
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const getConfig = () => ({ ...defaults, ...read(CFG, {}) });

  let bundled = null;
  async function bundledList() {
    if (!bundled) {
      try { bundled = await (await fetch('/wallpapers/manifest.json')).json(); } catch { bundled = []; }
    }
    return bundled;
  }
  const session = []; // files picked this visit (blob URLs, not persisted)
  const list = async () => [...(await bundledList()), ...read(LINKS, []), ...session];

  const typeOf = (name) => {
    const ext = name.split('.').pop().toLowerCase();
    if (['mp4', 'webm', 'mov', 'm4v'].includes(ext)) return 'video';
    if (['gif', 'png', 'jpg', 'jpeg', 'webp', 'avif'].includes(ext)) return 'image';
    return null;
  };

  function pickFiles() {
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.multiple = true;
      input.accept = 'video/*,image/*';
      input.onchange = () => resolve([...input.files]);
      input.oncancel = () => resolve([]);
      input.click();
    });
  }

  async function importFiles() {
    for (const f of await pickFiles()) {
      const type = typeOf(f.name);
      if (!type) continue;
      session.push({
        id: `blob:${f.name}:${f.size}`,
        name: f.name.replace(/\.[^.]+$/, ''),
        type,
        url: URL.createObjectURL(f),
      });
    }
    return list();
  }

  window.pomodoroAPI = {
    getConfig: async () => getConfig(),
    saveConfig: async (cfg) => { write(CFG, cfg); return getConfig(); },
    timerEnded: (label) => {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('Pomodoro', { body: `${label} finished!` });
      }
    },
    clearDockFlash: () => {},
    spotifyGetState: async () => ({ status: 'closed' }),
    spotifySkip: async () => {},
    spotifyToggle: async () => {},
    spotifyVolume: async () => {},
    spotifySeek: async () => {},
    listWallpapers: list,
    importWallpapers: importFiles,
    linkWallpapers: importFiles,
    linkWallpaperUrl: async (url) => {
      try {
        const u = new URL(url);
        const type = typeOf(u.pathname);
        if (type && (u.protocol === 'http:' || u.protocol === 'https:')) {
          const links = read(LINKS, []);
          const id = `link:${btoa(u.href).replace(/[^a-z0-9]/gi, '').slice(-12)}`;
          if (!links.some((l) => l.id === id)) {
            const base = decodeURIComponent(u.pathname.split('/').pop());
            links.push({ id, name: base.replace(/\.[^.]+$/, ''), type, url: u.href });
            write(LINKS, links);
          }
        }
      } catch {}
      return list();
    },
    removeWallpaper: async (id) => {
      write(LINKS, read(LINKS, []).filter((l) => l.id !== id));
      const i = session.findIndex((s) => s.id === id);
      if (i >= 0) session.splice(i, 1);
      return list();
    },
  };

  // Ask once for notification permission on first user gesture.
  document.addEventListener('click', () => {
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
  }, { once: true });

  // ⌘F / Ctrl+F toggles fullscreen, like the desktop app.
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    }
  });
})();
