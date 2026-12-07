// Copies the shared vanilla renderer assets into public/app so the Next.js web
// build serves the exact same files the Electron app loads. Runs before dev/build.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const out = path.join(root, 'public', 'app');
fs.mkdirSync(out, { recursive: true });
for (const f of ['style.css', 'wallpapers.js', 'renderer.js']) {
  fs.copyFileSync(path.join(root, f), path.join(out, f));
}
