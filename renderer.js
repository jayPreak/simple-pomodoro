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

const pomodoroInput = document.getElementById('pomodoroInput');
const shortBreakInput = document.getElementById('shortBreakInput');
const longBreakInput = document.getElementById('longBreakInput');
const sequenceToggle = document.getElementById('sequenceToggle');

const MODE_LABELS = {
  pomodoro: 'Pomodoro',
  shortBreak: 'Short break',
  longBreak: 'Long break',
};

let config = {
  pomodoro: 30,
  shortBreak: 15,
  longBreak: 30,
  useSequence: false,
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
  });
  if (resetTime) {
    secondsLeft = minutesFor(mode);
  }
  renderTime();
  renderDots();
}

function stopTimer() {
  running = false;
  clearInterval(intervalId);
  intervalId = null;
  startBtn.textContent = 'start';
  startBtn.classList.remove('running');
}

function startTimer() {
  running = true;
  startBtn.textContent = 'pause';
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
  renderTime();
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
  overlay.classList.add('open');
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
  };
  config = await window.pomodoroAPI.saveConfig(newConfig);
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

(async () => {
  config = await window.pomodoroAPI.getConfig();
  setMode('pomodoro', true);
})();
