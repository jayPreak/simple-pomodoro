'use client';
import { useEffect } from 'react';

// Loads the shared vanilla scripts in order, after the markup is in the DOM.
const SCRIPTS = ['/web-shim.js', '/app/wallpapers.js', '/app/renderer.js'];

export default function Scripts() {
  useEffect(() => {
    let cancelled = false;
    const added = [];
    (async () => {
      for (const src of SCRIPTS) {
        if (cancelled) return;
        await new Promise((resolve) => {
          const s = document.createElement('script');
          s.src = src;
          s.onload = s.onerror = resolve;
          document.body.appendChild(s);
          added.push(s);
        });
      }
    })();
    return () => { cancelled = true; };
  }, []);
  return null;
}
