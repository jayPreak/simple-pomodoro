const timeEl = document.getElementById('time');
const dotsEl = document.getElementById('dots');
const startBtn = document.getElementById('startBtn');
const resetBtn = document.getElementById('resetBtn');
const settingsBtn = document.getElementById('settingsBtn');
const fullscreenBtn = document.getElementById('fullscreenBtn');
const overlay = document.getElementById('overlay');
const closeBtn = document.getElementById('closeBtn');
const cancelBtn = document.getElementById('cancelBtn');
const saveBtn = document.getElementById('saveBtn');
const modeBtns = document.querySelectorAll('.mode-btn');
const ringEl = document.getElementById('ringProgress');
const modeLabelEl = document.getElementById('modeLabel');
const RING_LEN = 2 * Math.PI * 92;

const pomodoroInput = document.getElementById('pomodoroInput');
const shortBreakInput = document.getElementById('shortBreakInput');
const longBreakInput = document.getElementById('longBreakInput');
const sequenceToggle = document.getElementById('sequenceToggle');
const wpIntervalSel = document.getElementById('wpInterval');
const wpOrderSel = document.getElementById('wpOrder');
const wpSourceSel = document.getElementById('wpSource');
const wpAutoSetting = document.getElementById('wpAutoSetting');
const freezeToggle = document.getElementById('freezeToggle');

const MODE_LABELS = {
  pomodoro: 'Pomodoro',
  shortBreak: 'Short break',
  longBreak: 'Long break',
};
const RING_LABELS = { pomodoro: 'Focus', shortBreak: 'Break', longBreak: 'Long break' };

let config = {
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

let currentMode = 'pomodoro';
let secondsLeft = config.pomodoro * 60;
let running = false;
let intervalId = null;
let pomodorosCompleted = 0;
let endTime = null;

function minutesFor(mode) {
  return config[mode] * 60;
}

function renderTime() {
  const m = Math.floor(secondsLeft / 60);
  const s = secondsLeft % 60;
  timeEl.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  const total = minutesFor(currentMode);
  ringEl.style.strokeDashoffset = RING_LEN * (1 - secondsLeft / total);
}

// Jump the ring back without sweeping it backwards across the dial.
function renderTimeInstant() {
  ringEl.style.transition = 'none';
  renderTime();
  void ringEl.getBoundingClientRect();
  ringEl.style.transition = '';
}

function renderDots() {
  dotsEl.innerHTML = '';
  if (!config.useSequence) return;
  for (let i = 0; i < 4; i++) {
    const dot = document.createElement('span');
    if (i < pomodorosCompleted % 4) dot.classList.add('filled');
    dotsEl.appendChild(dot);
  }
}

function setMode(mode, resetTime = true) {
  currentMode = mode;
  modeBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
    btn.setAttribute('aria-selected', String(btn.dataset.mode === mode));
  });
  document.body.dataset.mode = mode;
  modeLabelEl.textContent = RING_LABELS[mode];
  if (resetTime) {
    secondsLeft = minutesFor(mode);
  }
  renderTimeInstant();
  renderDots();
}

function stopTimer() {
  running = false;
  clearInterval(intervalId);
  intervalId = null;
  startBtn.textContent = 'Start';
  startBtn.classList.remove('running');
}

function startTimer() {
  running = true;
  startBtn.textContent = 'Pause';
  startBtn.classList.add('running');
  endTime = Date.now() + secondsLeft * 1000;
  intervalId = setInterval(() => {
    secondsLeft = Math.max(0, Math.round((endTime - Date.now()) / 1000));
    if (secondsLeft <= 0) {
      handleTimerEnd();
      return;
    }
    renderTime();
  }, 250);
}

function playAlarmSound() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const now = ctx.currentTime;
    const beepTimes = [0, 0.35, 0.7, 1.05, 1.4];
    beepTimes.forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.6, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.3);
    });
    setTimeout(() => ctx.close(), 2000);
  } catch (e) {
    // ignore if audio context unavailable
  }
}

function handleTimerEnd() {
  stopTimer();
  secondsLeft = 0;
  renderTime();
  playAlarmSound();
  window.pomodoroAPI.timerEnded(MODE_LABELS[currentMode]);

  let nextMode = currentMode;

  if (currentMode === 'pomodoro') {
    pomodorosCompleted += 1;
    if (config.useSequence) {
      nextMode = pomodorosCompleted % 4 === 0 ? 'longBreak' : 'shortBreak';
    }
  } else if (config.useSequence) {
    nextMode = 'pomodoro';
  }

  renderDots();
  setMode(nextMode, true);
}

startBtn.addEventListener('click', () => {
  if (running) {
    stopTimer();
  } else {
    startTimer();
  }
});

resetBtn.addEventListener('click', () => {
  stopTimer();
  secondsLeft = minutesFor(currentMode);
  renderTimeInstant();
});

modeBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    stopTimer();
    setMode(btn.dataset.mode, true);
  });
});

fullscreenBtn.addEventListener('click', () => {
  if (document.fullscreenElement) {
    document.exitFullscreen();
  } else {
    document.documentElement.requestFullscreen();
  }
});

settingsBtn.addEventListener('click', () => {
  pomodoroInput.value = config.pomodoro;
  shortBreakInput.value = config.shortBreak;
  longBreakInput.value = config.longBreak;
  sequenceToggle.checked = config.useSequence;
  wpIntervalSel.value = String(config.wallpaperInterval);
  wpOrderSel.value = config.wallpaperOrder;
  wpSourceSel.value = config.wallpaperSource;
  wpAutoSetting.checked = config.wallpaperAuto;
  freezeToggle.checked = config.freezeUnfocused;
  overlay.classList.add('open');
  pomodoroInput.focus();
});

function closeSettings() {
  overlay.classList.remove('open');
}

closeBtn.addEventListener('click', closeSettings);
cancelBtn.addEventListener('click', closeSettings);

saveBtn.addEventListener('click', async () => {
  const newConfig = {
    pomodoro: Math.max(1, parseInt(pomodoroInput.value, 10) || config.pomodoro),
    shortBreak: Math.max(1, parseInt(shortBreakInput.value, 10) || config.shortBreak),
    longBreak: Math.max(1, parseInt(longBreakInput.value, 10) || config.longBreak),
    useSequence: sequenceToggle.checked,
    wallpaper: window.Wallpaper.current() || config.wallpaper,
    wallpaperAuto: wpAutoSetting.checked,
    wallpaperInterval: parseInt(wpIntervalSel.value, 10) || 60,
    wallpaperOrder: wpOrderSel.value,
    wallpaperSource: wpSourceSel.value,
    freezeUnfocused: freezeToggle.checked,
  };
  config = await window.pomodoroAPI.saveConfig(newConfig);
  wpAuto.checked = config.wallpaperAuto;
  applyWallpaperSettings();
  stopTimer();
  setMode(currentMode, true);
  closeSettings();
});

window.addEventListener('focus', () => {
  window.pomodoroAPI.clearDockFlash();
});

document.addEventListener('click', () => {
  window.pomodoroAPI.clearDockFlash();
}, { once: false });

// Wallpaper picker
const wallpaperBtn = document.getElementById('wallpaperBtn');
const wpPanel = document.getElementById('wpPanel');
const wpGrid = document.getElementById('wpGrid');
const wpAuto = document.getElementById('wpAuto');

function markActiveWallpaper() {
  wpGrid.querySelectorAll('.wp-card').forEach((card) => {
    const on = card.dataset.id === window.Wallpaper.current();
    card.classList.toggle('active', on);
    card.setAttribute('aria-pressed', String(on));
  });
}

function persistWallpaper() {
  config = { ...config, wallpaper: window.Wallpaper.current(), wallpaperAuto: wpAuto.checked };
  window.pomodoroAPI.saveConfig(config);
}

function renderWallpaperCards() {
  wpGrid.innerHTML = '';
  window.Wallpaper.list().forEach((wp) => {
    const card = document.createElement('button');
    card.className = 'wp-card';
    card.dataset.id = wp.id;
    card.style.background = `linear-gradient(145deg, ${wp.colors[0]}, ${wp.colors[1]} 60%, ${wp.colors[2]})`;
    const label = document.createElement('span');
    label.className = 'wp-name';
    label.textContent = wp.name;
    card.appendChild(label);
    if (wp.custom) {
      if (wp.id.startsWith('link:')) {
        const badge = document.createElement('span');
        badge.className = 'wp-link';
        badge.title = 'Linked, not copied';
        badge.innerHTML = '<svg class="i"><use href="#i-link"/></svg>';
        card.appendChild(badge);
      }
      const del = document.createElement('span');
      del.className = 'wp-del';
      del.title = 'Remove';
      del.setAttribute('role', 'button');
      del.setAttribute('aria-label', `Remove ${wp.name}`);
      del.innerHTML = '<svg class="i"><use href="#i-close"/></svg>';
      del.addEventListener('click', async (e) => {
        e.stopPropagation();
        window.Wallpaper.setCustom(await window.pomodoroAPI.removeWallpaper(wp.id));
        renderWallpaperCards();
        persistWallpaper();
      });
      card.appendChild(del);
    }
    card.addEventListener('click', () => {
      window.Wallpaper.set(wp.id);
      markActiveWallpaper();
      persistWallpaper();
    });
    wpGrid.appendChild(card);
  });
  markActiveWallpaper();
}

async function applyWallpaperList(list) {
  window.Wallpaper.setCustom(await list);
  renderWallpaperCards();
}

document.getElementById('wpImport').addEventListener('click', () => applyWallpaperList(window.pomodoroAPI.importWallpapers()));
document.getElementById('wpLink').addEventListener('click', () => applyWallpaperList(window.pomodoroAPI.linkWallpapers()));
const wpUrlRow = document.getElementById('wpUrlRow');
const wpUrl = document.getElementById('wpUrl');
document.getElementById('wpUrlBtn').addEventListener('click', () => {
  wpUrlRow.hidden = !wpUrlRow.hidden;
  if (!wpUrlRow.hidden) wpUrl.focus();
});
async function addWallpaperUrl() {
  const url = wpUrl.value.trim();
  if (!url) return;
  wpUrl.value = '';
  wpUrlRow.hidden = true;
  await applyWallpaperList(window.pomodoroAPI.linkWallpaperUrl(url));
}
document.getElementById('wpUrlAdd').addEventListener('click', addWallpaperUrl);
wpUrl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') addWallpaperUrl();
});

function toggleWpPanel(open) {
  wpPanel.hidden = !open;
  wallpaperBtn.classList.toggle('active', open);
  wallpaperBtn.setAttribute('aria-expanded', String(open));
}

wallpaperBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleWpPanel(wpPanel.hidden);
});
wpPanel.addEventListener('click', (e) => e.stopPropagation());
document.addEventListener('click', () => toggleWpPanel(false));
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  toggleWpPanel(false);
  if (overlay.classList.contains('open')) closeSettings();
});

function applyWallpaperSettings() {
  window.Wallpaper.setAuto(config.wallpaperAuto, {
    seconds: config.wallpaperInterval,
    order: config.wallpaperOrder,
    source: config.wallpaperSource,
  });
  window.Wallpaper.setFreeze(config.freezeUnfocused);
}

wpAuto.addEventListener('change', () => {
  config = { ...config, wallpaperAuto: wpAuto.checked };
  applyWallpaperSettings();
  persistWallpaper();
});
window.addEventListener('wallpaper-changed', () => {
  markActiveWallpaper();
  persistWallpaper();
});

// Spotify now-playing widget (polls the desktop app via main process)
const spotifyEl = document.getElementById('spotify');
const spotifyBtn = document.getElementById('spotifyBtn');
const spotifyIcon = document.getElementById('spotifyIcon');
const spotifyTrack = document.getElementById('spotifyTrack');
const spotifyArtist = document.getElementById('spotifyArtist');
const spotifyArt = document.getElementById('spotifyArt');
const spotifyBg = document.getElementById('spotifyBg');
const spotifyEq = document.getElementById('spotifyEq');
const spotifyBar = document.getElementById('spotifyBar');
const spotifyFill = document.getElementById('spotifyFill');
const spotifyPos = document.getElementById('spotifyPos');
const spotifyDur = document.getElementById('spotifyDur');
const spotifyVol = document.getElementById('spotifyVol');
const spotifyMute = document.getElementById('spotifyMute');
const spotifyVolIcon = document.getElementById('spotifyVolIcon');
let spotifyBusy = false;
let volTouchedAt = 0;
let volBeforeMute = 50;
let spotifyTrackKey = null;
let spotifyArtSrc = null;
// Position is polled every 2s and interpolated locally so the bar moves smoothly.
let spotifyClock = { pos: 0, dur: 0, at: 0, playing: false };

function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

function updateSpotifyProgress() {
  const { pos, dur, at, playing } = spotifyClock;
  if (!dur || document.hidden) return;
  const now = Math.min(dur, pos + (playing ? (Date.now() - at) / 1000 : 0));
  spotifyFill.style.width = `${(now / dur) * 100}%`;
  spotifyPos.textContent = fmtTime(now);
  spotifyDur.textContent = fmtTime(dur);
}

function paintVolume() {
  const v = Number(spotifyVol.value);
  spotifyVol.style.setProperty('--v', `${v}%`);
  spotifyVolIcon.setAttribute('href', v === 0 ? '#i-mute' : '#i-vol');
  document.querySelectorAll('#volPresets button').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.v) === v);
  });
}

document.querySelectorAll('#volPresets button').forEach((b) => {
  b.addEventListener('click', () => {
    spotifyVol.value = b.dataset.v;
    paintVolume();
    sendVolume();
  });
});

let volTimer = null;
function sendVolume() {
  volTouchedAt = Date.now();
  clearTimeout(volTimer);
  volTimer = setTimeout(() => window.pomodoroAPI.spotifyVolume(Number(spotifyVol.value)), 60);
}

spotifyVol.addEventListener('input', () => {
  paintVolume();
  sendVolume();
});

spotifyMute.addEventListener('click', () => {
  const v = Number(spotifyVol.value);
  if (v > 0) {
    volBeforeMute = v;
    spotifyVol.value = 0;
  } else {
    spotifyVol.value = volBeforeMute || 50;
  }
  paintVolume();
  sendVolume();
});

function setTrackText(track) {
  spotifyTrack.textContent = track;
  spotifyTrack.classList.remove('scroll');
  requestAnimationFrame(() => {
    const overflow = spotifyTrack.scrollWidth - spotifyTrack.parentElement.clientWidth;
    if (overflow > 0) {
      spotifyTrack.style.setProperty('--shift', `-${overflow}px`);
      spotifyTrack.classList.add('scroll');
    }
  });
}

async function refreshSpotify() {
  if (spotifyBusy || document.hidden) return;
  spotifyBusy = true;
  try {
    const st = await window.pomodoroAPI.spotifyGetState();
    if (st.status === 'playing' || st.status === 'paused') {
      spotifyEl.hidden = false;
      document.body.classList.add('has-spotify');
      const key = `${st.track}||${st.artist}`;
      if (key !== spotifyTrackKey) {
        spotifyTrackKey = key;
        setTrackText(st.track);
        spotifyArtist.textContent = st.artist;
      }
      if (st.art && st.art !== spotifyArtSrc) {
        spotifyArtSrc = st.art;
        spotifyArt.src = st.art;
        spotifyBg.style.backgroundImage = `url("${st.art}")`;
      }
      spotifyArt.hidden = !st.art;
      const playing = st.status === 'playing';
      spotifyIcon.setAttribute('href', playing ? '#i-pause' : '#i-play');
      spotifyEq.classList.toggle('paused', !playing);
      // Don't fight the user's drag: ignore polled volume for a moment after a change.
      if (typeof st.volume === 'number' && Date.now() - volTouchedAt > 2500) {
        spotifyVol.value = st.volume;
        paintVolume();
      }
      spotifyClock = { pos: st.position || 0, dur: st.duration || 0, at: Date.now(), playing };
      updateSpotifyProgress();
    } else {
      spotifyEl.hidden = true;
      document.body.classList.remove('has-spotify');
    }
  } finally {
    spotifyBusy = false;
  }
}

spotifyBtn.addEventListener('click', async () => {
  await window.pomodoroAPI.spotifyToggle();
  refreshSpotify();
});

for (const [id, dir] of [['spotifyPrev', 'previous'], ['spotifyNext', 'next']]) {
  document.getElementById(id).addEventListener('click', async () => {
    await window.pomodoroAPI.spotifySkip(dir);
    setTimeout(refreshSpotify, 300);
  });
}

spotifyBar.addEventListener('click', async (e) => {
  if (!spotifyClock.dur) return;
  const rect = spotifyBar.getBoundingClientRect();
  const frac = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
  const sec = Math.floor(frac * spotifyClock.dur);
  spotifyClock = { ...spotifyClock, pos: sec, at: Date.now() };
  updateSpotifyProgress();
  await window.pomodoroAPI.spotifySeek(sec);
});

refreshSpotify();
setInterval(refreshSpotify, 2000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) refreshSpotify();
});
setInterval(updateSpotifyProgress, 500);

(async () => {
  window.Wallpaper.set(config.wallpaper);
  config = await window.pomodoroAPI.getConfig();
  window.Wallpaper.setCustom(await window.pomodoroAPI.listWallpapers());
  renderWallpaperCards();
  window.Wallpaper.set(config.wallpaper);
  wpAuto.checked = config.wallpaperAuto;
  applyWallpaperSettings();
  markActiveWallpaper();
  setMode('pomodoro', true);
})();
