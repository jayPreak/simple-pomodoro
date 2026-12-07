// Live wallpaper engine. Every scene is drawn procedurally on a <canvas> (no
// image/video assets, no network), so it stays sharp at any resolution up to 4K
// and the app keeps working offline. Each scene is { id, name, colors, res,
// make(w, h) -> { draw(ctx, t) } } where t is seconds. Scenes only use
// coordinates relative to w/h so they render the same at any buffer size.
(() => {
  const TAU = Math.PI * 2;

  function rng(seed) {
    return () => {
      seed |= 0;
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const R = (r, a, b) => a + r() * (b - a);

  function layer(w, h, fn) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w));
    c.height = Math.max(1, Math.round(h));
    fn(c.getContext('2d'), c.width, c.height);
    return c;
  }

  // Pure-gradient layers don't need full resolution: render small, scale up on draw.
  function softLayer(w, h, f, fn) {
    return layer(w * f, h * f, (c) => {
      c.scale(f, f);
      fn(c);
    });
  }

  function vgrad(ctx, y0, y1, stops) {
    const g = ctx.createLinearGradient(0, y0, 0, y1);
    stops.forEach(([p, col]) => g.addColorStop(p, col));
    return g;
  }

  function glowSprite(size, rgb) {
    return layer(size, size, (c) => {
      const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      g.addColorStop(0, `rgba(${rgb},1)`);
      g.addColorStop(0.25, `rgba(${rgb},0.45)`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      c.fillStyle = g;
      c.fillRect(0, 0, size, size);
    });
  }

  function makeStars(r, w, h, n, maxY) {
    return Array.from({ length: n }, () => ({
      x: r() * w, y: r() * h * maxY, s: R(r, 0.5, 1.7), p: r() * TAU, f: R(r, 0.6, 2.4),
    }));
  }

  function drawStars(ctx, stars, t, U, color = '#fff') {
    ctx.fillStyle = color;
    for (const s of stars) {
      ctx.globalAlpha = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * s.f + s.p));
      ctx.fillRect(s.x, s.y, s.s * U, s.s * U);
    }
    ctx.globalAlpha = 1;
  }

  // Sum of sines whose frequencies are integers so the profile tiles at width w
  // (lets mountains/waves scroll forever without a seam).
  function ridgeY(x, w, h, base, amp, ks, ph, off) {
    let s = 0;
    for (let i = 0; i < ks.length; i++) s += Math.sin(((x + off) / w) * TAU * ks[i] + ph[i]) / (i + 1);
    return h * base - amp * h * s;
  }

  function fillRidge(ctx, w, h, yAt, fill, step) {
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w + step; x += step) ctx.lineTo(x, yAt(x));
    ctx.lineTo(w + step, h);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  const aurora = {
    id: 'aurora', name: 'Aurora', res: 0.6, fps: 20, colors: ['#071a3a', '#2de0a5', '#8b5cff'],
    make(w, h) {
      const r = rng(7), U = h / 600;
      const stars = makeStars(r, w, h, 170, 0.75);
      const bg = softLayer(w, h, 0.25, (c) => {
        c.fillStyle = vgrad(c, 0, h, [[0, '#040a1d'], [0.55, '#0a2646'], [1, '#12405a']]);
        c.fillRect(0, 0, w, h);
      });
      const ground = layer(w, h, (c) => {
        fillRidge(c, w, h, (x) => ridgeY(x, w, h, 0.9, 0.06, [2, 5, 11], [0.5, 2, 4], 0), '#02060d', 3);
      });
      const band = (hue) => layer(1, 128, (c) => {
        const g = c.createLinearGradient(0, 0, 0, 128);
        g.addColorStop(0, `hsla(${hue},90%,60%,0)`);
        g.addColorStop(0.65, `hsla(${hue},90%,60%,0.35)`);
        g.addColorStop(0.92, `hsla(${hue},95%,70%,0.75)`);
        g.addColorStop(1, `hsla(${hue},95%,70%,0)`);
        c.fillStyle = g;
        c.fillRect(0, 0, 1, 128);
      });
      const bands = [
        { img: band(155), y: 0.46, amp: 0.07, sp: 0.18, k: 1.4, ph: 0, hgt: 0.34 },
        { img: band(180), y: 0.5, amp: 0.05, sp: 0.12, k: 2, ph: 2, hgt: 0.3 },
        { img: band(275), y: 0.42, amp: 0.06, sp: -0.13, k: 1.1, ph: 4, hgt: 0.28 },
      ];
      const step = Math.max(2, Math.round(w / 180));
      return {
        draw(ctx, t) {
          ctx.drawImage(bg, 0, 0, w, h);
          drawStars(ctx, stars, t, U);
          ctx.globalCompositeOperation = 'lighter';
          for (const b of bands) {
            for (let x = 0; x < w; x += step) {
              const nx = x / w;
              const y = h * b.y + Math.sin(nx * TAU * b.k + t * b.sp + b.ph) * h * b.amp
                + Math.sin(nx * TAU * b.k * 2.3 - t * b.sp * 1.6 + b.ph) * h * b.amp * 0.45;
              const hg = h * b.hgt * (0.65 + 0.35 * Math.sin(nx * TAU * b.k * 3 + t * b.sp * 2.2 + b.ph * 2));
              ctx.globalAlpha = 0.75 + 0.25 * Math.sin(nx * TAU * 2 + t * 0.4 + b.ph);
              ctx.drawImage(b.img, 0, 0, 1, 128, x, y - hg, step + 1, hg);
            }
          }
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
          ctx.drawImage(ground, 0, 0);
        },
      };
    },
  };

  const sunset = {
    id: 'sunset', name: 'Sunset Peaks', res: 1, fps: 24, colors: ['#2b1b4e', '#f0715a', '#ffd27a'],
    make(w, h) {
      const r = rng(3), U = h / 600;
      const sunX = w * 0.68, sunY = h * 0.56;
      const bg = layer(w, h, (c) => {
        c.fillStyle = vgrad(c, 0, h, [[0, '#2b1b4e'], [0.3, '#7a3a7e'], [0.55, '#f0715a'], [0.78, '#ffb36b'], [1, '#ffd9a0']]);
        c.fillRect(0, 0, w, h);
        const g = c.createRadialGradient(sunX, sunY, 0, sunX, sunY, h * 0.75);
        g.addColorStop(0, 'rgba(255,214,140,0.85)');
        g.addColorStop(0.3, 'rgba(255,150,110,0.35)');
        g.addColorStop(1, 'rgba(255,120,100,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
        const s = c.createRadialGradient(sunX, sunY, 0, sunX, sunY, h * 0.075);
        s.addColorStop(0, '#fff8dc');
        s.addColorStop(1, '#ffd27a');
        c.fillStyle = s;
        c.beginPath();
        c.arc(sunX, sunY, h * 0.075, 0, TAU);
        c.fill();
      });
      const cloudImg = layer(440, 140, (c) => {
        c.filter = 'blur(7px)';
        c.fillStyle = 'rgba(255,196,170,0.7)';
        for (let i = 0; i < 9; i++) {
          c.beginPath();
          c.ellipse(70 + i * 38, 70 + Math.sin(i * 1.7) * 14, 55 - Math.abs(i - 4) * 5, 22, 0, 0, TAU);
          c.fill();
        }
      });
      const clouds = Array.from({ length: 6 }, () => ({ x: r() * w, y: h * R(r, 0.1, 0.42), s: R(r, 0.7, 1.7), v: R(r, 4, 10) }));
      const layers = [
        { base: 0.63, amp: 0.06, ks: [2, 5, 9], ph: [0.3, 1.1, 2.4], sp: 4, top: '#8c4a7c', bot: '#5a2f66' },
        { base: 0.7, amp: 0.07, ks: [3, 6, 13], ph: [1.2, 0.2, 3.1], sp: 9, top: '#5b2f69', bot: '#38234f' },
        { base: 0.8, amp: 0.08, ks: [2, 7, 12], ph: [2.2, 4.1, 0.7], sp: 16, top: '#33204d', bot: '#1f1538' },
        { base: 0.9, amp: 0.06, ks: [3, 8, 15], ph: [4.4, 1.9, 2.8], sp: 30, top: '#170f2c', bot: '#0c0818' },
      ];
      const birds = Array.from({ length: 4 }, (_, i) => ({ x: r() * w, y: h * R(r, 0.2, 0.42), s: R(r, 0.8, 1.4), v: R(r, 18, 30), p: i }));
      const step = Math.max(2, Math.round(w / 240));
      const drawBirds = (ctx, t) => {
        ctx.strokeStyle = '#2a1a3d';
        ctx.lineWidth = 1.6 * U;
        ctx.lineCap = 'round';
        for (const b of birds) {
          const x = ((b.x + t * b.v * U) % (w + 100 * U)) - 50 * U;
          const y = b.y + Math.sin(t * 0.6 + b.p) * 10 * U;
          const f = Math.sin(t * 7 + b.p * 2) * 4 * b.s * U;
          ctx.beginPath();
          ctx.moveTo(x - 9 * b.s * U, y - f);
          ctx.quadraticCurveTo(x - 4 * b.s * U, y - f * 0.2 - 4 * b.s * U, x, y);
          ctx.quadraticCurveTo(x + 4 * b.s * U, y - f * 0.2 - 4 * b.s * U, x + 9 * b.s * U, y - f);
          ctx.stroke();
        }
      };
      return {
        draw(ctx, t) {
          ctx.drawImage(bg, 0, 0);
          ctx.globalAlpha = 0.85;
          for (const c of clouds) {
            const x = ((c.x + t * c.v * U) % (w + 500 * U)) - 440 * U * c.s;
            ctx.drawImage(cloudImg, x, c.y, 440 * U * c.s, 140 * U * c.s);
          }
          ctx.globalAlpha = 1;
          layers.forEach((L, i) => {
            if (i === 3) drawBirds(ctx, t);
            const off = t * L.sp * U;
            const g = vgrad(ctx, h * (L.base - L.amp * 2), h, [[0, L.top], [1, L.bot]]);
            fillRidge(ctx, w, h, (x) => ridgeY(x, w, h, L.base, L.amp, L.ks, L.ph, off), g, step);
          });
        },
      };
    },
  };

  const sakura = {
    id: 'sakura', name: 'Sakura Night', res: 1, fps: 30, colors: ['#0a1442', '#c35c8f', '#ffc1d6'],
    make(w, h) {
      const r = rng(11), U = h / 600;
      const mx = w * 0.74, my = h * 0.27, mr = h * 0.1;
      const bg = layer(w, h, (c) => {
        c.fillStyle = vgrad(c, 0, h, [[0, '#0a1442'], [0.4, '#3d2a7a'], [0.7, '#c35c8f'], [1, '#ffb48a']]);
        c.fillRect(0, 0, w, h);
      });
      const moon = layer(w, h, (c) => {
        const g = c.createRadialGradient(mx, my, mr * 0.8, mx, my, mr * 4.5);
        g.addColorStop(0, 'rgba(255,240,225,0.45)');
        g.addColorStop(1, 'rgba(255,240,225,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
        c.fillStyle = '#fff4dc';
        c.beginPath();
        c.arc(mx, my, mr, 0, TAU);
        c.fill();
        c.save();
        c.beginPath();
        c.arc(mx, my, mr, 0, TAU);
        c.clip();
        c.fillStyle = 'rgba(214,184,170,0.5)';
        c.beginPath();
        c.arc(mx + mr * 0.35, my + mr * 0.2, mr * 0.95, 0, TAU);
        c.fill();
        c.fillStyle = 'rgba(205,175,160,0.4)';
        [[-0.3, -0.2, 0.18], [0.1, 0.35, 0.12], [-0.45, 0.3, 0.1]].forEach(([dx, dy, rr]) => {
          c.beginPath();
          c.arc(mx + dx * mr, my + dy * mr, rr * mr, 0, TAU);
          c.fill();
        });
        c.restore();
      });
      const stars = makeStars(r, w, h, 90, 0.5);
      const clouds = Array.from({ length: 5 }, () => ({ x: r() * w, y: h * R(r, 0.3, 0.62), len: R(r, 180, 360) * U, hg: R(r, 14, 26) * U, v: R(r, 5, 12) }));
      const city = layer(w, h, (c) => {
        const row = (base, minH, maxH, wMin, wMax, col, win) => {
          c.fillStyle = col;
          let x = -20;
          while (x < w + 20) {
            const bw = R(r, wMin, wMax) * U, bh = h * R(r, minH, maxH);
            c.fillRect(x, base - bh, bw, bh + h);
            if (r() < 0.25) c.fillRect(x + bw * 0.48, base - bh - R(r, 10, 26) * U, 1.6 * U, 26 * U);
            if (win) {
              for (let wy = base - bh + 8 * U; wy < base - 6 * U; wy += 10 * U) {
                for (let wx = x + 5 * U; wx < x + bw - 6 * U; wx += 9 * U) {
                  if (r() < 0.22) {
                    c.fillStyle = r() < 0.7 ? '#ffd88a' : '#ffb3c8';
                    c.globalAlpha = R(r, 0.5, 0.95);
                    c.fillRect(wx, wy, 3.5 * U, 5 * U);
                    c.globalAlpha = 1;
                  }
                }
              }
              c.fillStyle = col;
            }
            x += bw + R(r, 0, 4) * U;
          }
        };
        row(h * 0.8, 0.04, 0.16, 28, 60, 'rgba(70,40,110,0.85)', false);
        row(h * 0.9, 0.05, 0.2, 34, 80, '#120a2a', true);
      });
      const bloom = (c, x, y, s) => {
        for (let k = 0; k < 5; k++) {
          c.save();
          c.translate(x, y);
          c.rotate((k / 5) * TAU + x);
          c.fillStyle = k % 2 ? '#ffc7da' : '#ffb2ca';
          c.beginPath();
          c.ellipse(0, -s * 0.8, s * 0.62, s, 0, 0, TAU);
          c.fill();
          c.restore();
        }
        c.fillStyle = '#ff6f9f';
        c.beginPath();
        c.arc(x, y, s * 0.28, 0, TAU);
        c.fill();
      };
      const branch = layer(w, h, (c) => {
        const pts = [[-20, h * 0.04], [w * 0.14, h * 0.2], [w * 0.28, h * 0.12], [w * 0.4, h * 0.2]];
        c.strokeStyle = '#21102b';
        c.lineCap = 'round';
        c.lineWidth = 11 * U;
        c.beginPath();
        c.moveTo(pts[0][0], pts[0][1]);
        c.bezierCurveTo(pts[1][0], pts[1][1] - h * 0.08, pts[2][0] - w * 0.05, pts[2][1] + h * 0.1, pts[3][0], pts[3][1]);
        c.stroke();
        c.lineWidth = 5 * U;
        c.beginPath();
        c.moveTo(w * 0.15, h * 0.17);
        c.quadraticCurveTo(w * 0.18, h * 0.3, w * 0.27, h * 0.33);
        c.stroke();
        c.lineWidth = 4 * U;
        c.beginPath();
        c.moveTo(w * 0.3, h * 0.145);
        c.quadraticCurveTo(w * 0.36, h * 0.08, w * 0.45, h * 0.08);
        c.stroke();
        for (let i = 0; i < 70; i++) {
          const p = r();
          const x = p * w * 0.42 + R(r, -20, 20) * U;
          const y = h * (0.04 + 0.16 * Math.sin(p * 2.6)) + R(r, -26, 38) * U + p * h * 0.04;
          bloom(c, x, y, R(r, 6, 11) * U);
        }
        bloom(c, w * 0.27, h * 0.33, 8 * U);
        bloom(c, w * 0.45, h * 0.08, 8 * U);
      });
      const petal = layer(28, 28, (c) => {
        c.translate(14, 14);
        const g = c.createLinearGradient(0, -12, 0, 12);
        g.addColorStop(0, '#ffe3ec');
        g.addColorStop(1, '#ff9ebf');
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(0, -11);
        c.bezierCurveTo(9, -5, 6, 8, 0, 12);
        c.bezierCurveTo(-6, 8, -9, -5, 0, -11);
        c.fill();
      });
      const petals = Array.from({ length: 90 }, () => ({
        x: r() * w, y: r() * h, z: R(r, 0.45, 1.5), ph: r() * TAU, fl: R(r, 1, 3), vr: R(r, -1.2, 1.2),
        vy: R(r, 18, 34), vx: R(r, 8, 22),
      })).sort((a, b) => a.z - b.z);
      return {
        draw(ctx, t) {
          ctx.drawImage(bg, 0, 0);
          drawStars(ctx, stars, t, U, '#ffeefa');
          ctx.drawImage(moon, 0, 0);
          for (const c of clouds) {
            const x = ((c.x + t * c.v * U) % (w + c.len * 2)) - c.len;
            ctx.fillStyle = 'rgba(96,62,150,0.78)';
            ctx.beginPath();
            ctx.ellipse(x, c.y, c.len * 0.5, c.hg, 0, Math.PI, 0);
            ctx.lineTo(x + c.len * 0.5, c.y + c.hg * 0.35);
            ctx.lineTo(x - c.len * 0.5, c.y + c.hg * 0.35);
            ctx.fill();
            ctx.fillStyle = 'rgba(255,200,224,0.8)';
            ctx.beginPath();
            ctx.ellipse(x - c.len * 0.04, c.y - c.hg * 0.12, c.len * 0.44, c.hg * 0.78, 0, Math.PI, 0);
            ctx.fill();
          }
          ctx.drawImage(city, 0, 0);
          ctx.drawImage(branch, 0, 0);
          for (const p of petals) {
            const x = (((p.x + t * p.vx * p.z * U + Math.sin(t * 0.9 + p.ph) * 30 * p.z * U) % (w + 80)) + w + 80) % (w + 80) - 40;
            const y = ((p.y + t * p.vy * p.z * U) % (h + 60)) - 30;
            const sz = 11 * p.z * U;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(t * p.vr + p.ph);
            ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(t * p.fl + p.ph)));
            ctx.globalAlpha = Math.min(1, 0.35 + p.z * 0.45);
            ctx.drawImage(petal, -sz / 2, -sz / 2, sz, sz);
            ctx.restore();
          }
          ctx.globalAlpha = 1;
        },
      };
    },
  };

  const synthwave = {
    id: 'synthwave', name: 'Synthwave', res: 1, fps: 30, colors: ['#10002b', '#ff2fd0', '#ffe14d'],
    make(w, h) {
      const r = rng(5), U = h / 600;
      const hz = h * 0.58, cx = w / 2, sunR = h * 0.19, sunCy = hz - sunR * 0.25;
      const bg = softLayer(w, h, 0.25, (c) => {
        c.fillStyle = vgrad(c, 0, hz, [[0, '#07001a'], [0.55, '#2b0a55'], [0.85, '#a1167a'], [1, '#ff4f8b']]);
        c.fillRect(0, 0, w, hz);
        c.fillStyle = vgrad(c, hz, h, [[0, '#2a0050'], [0.5, '#12002b'], [1, '#07001a']]);
        c.fillRect(0, hz, w, h - hz);
      });
      const stars = makeStars(r, w, hz, 110, 0.48 / 0.58);
      const peaks = layer(w, h, (c) => {
        const mk = (x0, x1) => {
          c.beginPath();
          c.moveTo(x0, hz);
          let x = x0;
          while (x < x1) {
            x += R(r, 30, 70) * U;
            c.lineTo(x, hz - R(r, 10, 95) * U * Math.min(1, Math.abs(x - cx) / (w * 0.2)));
          }
          c.lineTo(x1, hz);
          c.closePath();
          c.fillStyle = '#14003a';
          c.fill();
          c.strokeStyle = 'rgba(255,60,210,0.55)';
          c.lineWidth = 1.6 * U;
          c.stroke();
        };
        mk(0, w * 0.4);
        mk(w * 0.6, w);
      });
      const sunLayer = layer(sunR * 2, sunR * 2, () => {});
      const sctx = sunLayer.getContext('2d');
      const N = 9;
      return {
        draw(ctx, t) {
          ctx.drawImage(bg, 0, 0, w, h);
          drawStars(ctx, stars, t, U);
          ctx.drawImage(peaks, 0, 0);
          sctx.globalCompositeOperation = 'source-over';
          sctx.clearRect(0, 0, sunR * 2, sunR * 2);
          sctx.fillStyle = vgrad(sctx, 0, sunR * 2, [[0, '#ffe14d'], [0.5, '#ff4f8b'], [1, '#b100ff']]);
          sctx.beginPath();
          sctx.arc(sunR, sunR, sunR, 0, TAU);
          sctx.fill();
          sctx.globalCompositeOperation = 'destination-out';
          const off = (t * 0.12) % 1;
          for (let i = 0; i < N; i++) {
            const f = (i + off) / N;
            sctx.fillRect(0, sunR * 0.5 + f * sunR * 1.5, sunR * 2, (0.4 + f * 3.4) * U * 2);
          }
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, w, hz);
          ctx.clip();
          ctx.drawImage(sunLayer, cx - sunR, sunCy - sunR);
          ctx.restore();
          ctx.fillStyle = vgrad(ctx, hz - 40 * U, hz + 40 * U, [[0, 'rgba(255,60,200,0)'], [0.5, 'rgba(255,60,200,0.5)'], [1, 'rgba(255,60,200,0)']]);
          ctx.fillRect(0, hz - 40 * U, w, 80 * U);
          ctx.strokeStyle = '#ff3fd8';
          ctx.lineCap = 'butt';
          const lines = [];
          for (let i = -16; i <= 16; i++) lines.push([cx + i * w * 0.012, hz, cx + i * w * 0.11, h]);
          const fo = (t * 0.45) % 1, M = 15;
          for (let k = 0; k < M; k++) {
            const p = (k + fo) / M, y = hz + (h - hz) * p * p * p * 0.9 + (h - hz) * 0.1 * p;
            lines.push([0, y, w, y, p]);
          }
          for (const pass of [0, 1]) {
            ctx.globalAlpha = pass ? 0.95 : 0.22;
            for (const L of lines) {
              ctx.lineWidth = (pass ? 1.2 : 4.5) * U * (L[4] ? 0.6 + L[4] * 1.4 : 1);
              ctx.beginPath();
              ctx.moveTo(L[0], L[1]);
              ctx.lineTo(L[2], L[3]);
              ctx.stroke();
            }
          }
          ctx.globalAlpha = 1;
        },
      };
    },
  };

  const ocean = {
    id: 'ocean', name: 'Ocean Drift', res: 1, fps: 24, colors: ['#0a1f4d', '#356ea8', '#ffb48f'],
    make(w, h) {
      const r = rng(9), U = h / 600;
      const hz = h * 0.5, sx = w * 0.5, sy = hz - h * 0.04;
      const bg = layer(w, h, (c) => {
        c.fillStyle = vgrad(c, 0, hz, [[0, '#0a1f4d'], [0.45, '#356ea8'], [0.8, '#ffb48f'], [1, '#ffd9a8']]);
        c.fillRect(0, 0, w, hz);
        c.fillStyle = '#2a5f86';
        c.fillRect(0, hz, w, h - hz);
        const g = c.createRadialGradient(sx, sy, 0, sx, sy, h * 0.5);
        g.addColorStop(0, 'rgba(255,230,180,0.9)');
        g.addColorStop(0.2, 'rgba(255,190,140,0.45)');
        g.addColorStop(1, 'rgba(255,170,130,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, w, hz + 2);
        c.fillStyle = '#fff3d6';
        c.beginPath();
        c.arc(sx, sy, h * 0.045, 0, TAU);
        c.fill();
      });
      const NW = 9;
      const waves = Array.from({ length: NW }, (_, i) => {
        const f = i / NW;
        return {
          base: hz + (h - hz) * Math.pow(f, 1.5) + 2 * U,
          amp: (0.004 + 0.013 * f) * h,
          k: 3 + i, sp: (0.5 + i * 0.12) * (i % 2 ? 1 : -1), ph: R(r, 0, TAU),
          col: `hsl(${200 - f * 10}, ${45 + f * 15}%, ${62 - f * 52}%)`,
        };
      });
      const glints = Array.from({ length: 80 }, () => ({ f: R(r, 0.02, 0.85), p: r() * TAU, s: R(r, 0.6, 2.2), l: R(r, 6, 22) }));
      const step = Math.max(2, Math.round(w / 300));
      return {
        draw(ctx, t) {
          ctx.drawImage(bg, 0, 0);
          for (const wv of waves) {
            fillRidge(ctx, w, h, (x) => wv.base - wv.amp * (Math.sin((x / w) * TAU * wv.k + t * wv.sp + wv.ph) + 0.5 * Math.sin((x / w) * TAU * wv.k * 2 - t * wv.sp * 0.7)), wv.col, step);
          }
          ctx.globalCompositeOperation = 'lighter';
          for (const g of glints) {
            const y = hz + (h - hz) * Math.pow(g.f, 1.5);
            const hw = (8 + g.f * 160) * U;
            const x = sx + Math.sin(t * 0.4 * g.s + g.p) * hw;
            ctx.globalAlpha = Math.max(0, Math.sin(t * g.s * 1.6 + g.p)) * (0.75 - g.f * 0.4);
            ctx.fillStyle = '#ffe1a8';
            ctx.fillRect(x - g.l * U * 0.5, y, g.l * U * (0.6 + g.f), (1 + g.f * 1.8) * U);
          }
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
        },
      };
    },
  };

  const colorflow = {
    id: 'colorflow', name: 'Color Flow', res: 0.25, fps: 15, colors: ['#3a1c71', '#d76d77', '#ffaf7b'],
    make(w, h) {
      const r = rng(21);
      const blobs = Array.from({ length: 6 }, (_, i) => ({
        fx: R(r, 0.08, 0.2), fy: R(r, 0.08, 0.2), px: r() * TAU, py: r() * TAU, rad: R(r, 0.3, 0.45), hue: i * 55,
      }));
      return {
        draw(ctx, t) {
          const base = t * 7;
          ctx.fillStyle = `hsl(${(base + 250) % 360},55%,12%)`;
          ctx.fillRect(0, 0, w, h);
          ctx.globalCompositeOperation = 'lighter';
          blobs.forEach((b, i) => {
            const x = w * (0.5 + 0.4 * Math.sin(t * b.fx + b.px));
            const y = h * (0.5 + 0.4 * Math.sin(t * b.fy + b.py));
            const rad = Math.max(w, h) * (b.rad + 0.08 * Math.sin(t * 0.3 + i));
            const hue = (base + b.hue) % 360;
            const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
            g.addColorStop(0, `hsla(${hue},85%,55%,0.55)`);
            g.addColorStop(1, `hsla(${hue},85%,55%,0)`);
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);
          });
          ctx.globalCompositeOperation = 'source-over';
        },
      };
    },
  };

  const cosmos = {
    id: 'cosmos', name: 'Cosmos', res: 1, fps: 24, colors: ['#02030a', '#7846ff', '#ff50aa'],
    make(w, h) {
      const r = rng(13), U = h / 600;
      const S = Math.ceil(Math.hypot(w, h) / 3);
      const nebula = layer(S, S, (c) => {
        c.fillStyle = '#02030a';
        c.fillRect(0, 0, S, S);
        c.globalCompositeOperation = 'lighter';
        const cols = ['120,70,255', '255,80,170', '50,150,255'];
        for (let i = 0; i < 18; i++) {
          const x = R(r, 0.15, 0.85) * S, y = R(r, 0.15, 0.85) * S, rad = R(r, 0.1, 0.3) * S;
          const col = cols[i % 3];
          const g = c.createRadialGradient(x, y, 0, x, y, rad);
          g.addColorStop(0, `rgba(${col},0.3)`);
          g.addColorStop(1, `rgba(${col},0)`);
          c.fillStyle = g;
          c.fillRect(0, 0, S, S);
        }
      });
      const pr = h * 0.16, px = w * 0.8, py = h * 0.78;
      const planet = layer(w, h, (c) => {
        const halo = c.createRadialGradient(px, py, pr * 0.9, px, py, pr * 1.5);
        halo.addColorStop(0, 'rgba(110,140,255,0.5)');
        halo.addColorStop(1, 'rgba(110,140,255,0)');
        c.fillStyle = halo;
        c.fillRect(0, 0, w, h);
        const g = c.createRadialGradient(px - pr * 0.4, py - pr * 0.4, pr * 0.1, px, py, pr);
        g.addColorStop(0, '#8fa8ff');
        g.addColorStop(0.5, '#3a3fa8');
        g.addColorStop(1, '#05071a');
        c.fillStyle = g;
        c.beginPath();
        c.arc(px, py, pr, 0, TAU);
        c.fill();
      });
      const glow = glowSprite(48, '200,220,255');
      const field = [[130, 3, 0.7], [70, 8, 1.1], [26, 16, 1.7]].map(([n, v, s]) => ({
        v, s, items: Array.from({ length: n }, () => ({ x: r() * w, y: r() * h, p: r() * TAU, f: R(r, 0.5, 2) })),
      }));
      return {
        draw(ctx, t) {
          ctx.fillStyle = '#02030a';
          ctx.fillRect(0, 0, w, h);
          ctx.save();
          ctx.translate(w / 2, h / 2);
          ctx.rotate(t * 0.004);
          const sc = 3 * (1.02 + 0.02 * Math.sin(t * 0.05));
          ctx.scale(sc, sc);
          ctx.drawImage(nebula, -S / 2, -S / 2);
          ctx.restore();
          ctx.drawImage(planet, 0, 0);
          ctx.fillStyle = '#fff';
          field.forEach((F, li) => {
            for (const s of F.items) {
              const x = (((s.x - t * F.v * U) % w) + w) % w;
              const y = (s.y + t * F.v * 0.4 * U) % h;
              ctx.globalAlpha = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * s.f + s.p));
              ctx.fillRect(x, y, F.s * U, F.s * U);
              if (li === 2) {
                ctx.globalAlpha *= 0.5;
                ctx.drawImage(glow, x - 12 * U, y - 12 * U, 24 * U, 24 * U);
              }
            }
          });
          ctx.globalAlpha = 1;
          const ph = ((t + 3) % 8) / 8;
          if (ph < 0.1) {
            const u = ph / 0.1;
            const k = Math.floor((t + 3) / 8);
            const sx0 = w * (0.1 + ((k * 0.37) % 0.5)), sy0 = h * (0.08 + ((k * 0.23) % 0.3));
            const len = 220 * U, hx = sx0 + u * w * 0.35, hy = sy0 + u * h * 0.25;
            const ang = Math.atan2(h * 0.25, w * 0.35);
            const g = ctx.createLinearGradient(hx, hy, hx - Math.cos(ang) * len, hy - Math.sin(ang) * len);
            g.addColorStop(0, 'rgba(255,255,255,0.95)');
            g.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.strokeStyle = g;
            ctx.lineWidth = 1.8 * U;
            ctx.beginPath();
            ctx.moveTo(hx, hy);
            ctx.lineTo(hx - Math.cos(ang) * len, hy - Math.sin(ang) * len);
            ctx.stroke();
          }
        },
      };
    },
  };

  const forest = {
    id: 'forest', name: 'Firefly Forest', res: 1, fps: 30, colors: ['#041019', '#16604f', '#d2ff78'],
    make(w, h) {
      const r = rng(17), U = h / 600;
      const bg = layer(w, h, (c) => {
        c.fillStyle = vgrad(c, 0, h, [[0, '#041019'], [0.55, '#0b3a42'], [1, '#16604f']]);
        c.fillRect(0, 0, w, h);
        const mx = w * 0.3, my = h * 0.2;
        const g = c.createRadialGradient(mx, my, 0, mx, my, h * 0.4);
        g.addColorStop(0, 'rgba(200,240,235,0.5)');
        g.addColorStop(1, 'rgba(200,240,235,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
        c.fillStyle = '#eafffb';
        c.beginPath();
        c.arc(mx, my, h * 0.05, 0, TAU);
        c.fill();
      });
      const pad = 80;
      const pines = (n, base, hMin, hMax, col) => layer(w + pad * 2, h, (c) => {
        c.fillStyle = col;
        for (let i = 0; i < n; i++) {
          const x = R(r, 0, w + pad * 2), ph = h * R(r, hMin, hMax), wd = ph * R(r, 0.22, 0.3);
          c.fillRect(x - 2 * U, base - ph * 0.15, 4 * U, ph * 0.2 + h);
          for (let k = 0; k < 5; k++) {
            const y0 = base - ph * (0.12 + k * 0.17), tw = wd * (1 - k * 0.17);
            c.beginPath();
            c.moveTo(x - tw, y0);
            c.lineTo(x, y0 - ph * 0.3);
            c.lineTo(x + tw, y0);
            c.closePath();
            c.fill();
          }
        }
        c.fillRect(0, base, w + pad * 2, h);
      });
      const far = pines(16, h * 0.92, 0.28, 0.42, '#0e3b3c');
      const mid = pines(12, h * 0.97, 0.38, 0.55, '#082a2b');
      const near = pines(7, h * 1.04, 0.55, 0.85, '#03141a');
      const fogImg = layer(512, 160, (c) => {
        c.save();
        c.scale(1, 160 / 512);
        const g = c.createRadialGradient(256, 256, 0, 256, 256, 256);
        g.addColorStop(0, 'rgba(180,230,220,0.3)');
        g.addColorStop(1, 'rgba(180,230,220,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, 512, 512);
        c.restore();
      });
      const fog = Array.from({ length: 6 }, () => ({ x: r() * w, y: h * R(r, 0.55, 0.9), s: R(r, 1.2, 2.4), v: R(r, 6, 14) }));
      const glow = glowSprite(64, '210,255,120');
      const flies = Array.from({ length: 48 }, () => ({
        bx: r() * w, by: h * R(r, 0.45, 0.95), ax: R(r, 20, 70) * U, ay: R(r, 10, 40) * U, fx: R(r, 0.15, 0.5), fy: R(r, 0.2, 0.6),
        p: r() * TAU, sp: R(r, 0.6, 1.6), sz: R(r, 14, 30) * U,
      }));
      const drawFog = (ctx, t, from, to) => {
        ctx.globalAlpha = 1;
        for (let i = from; i < to; i++) {
          const f = fog[i];
          const x = ((f.x + t * f.v * U) % (w + 800 * U)) - 600 * U;
          ctx.drawImage(fogImg, x, f.y - 80 * U * f.s, 512 * U * f.s, 160 * U * f.s);
        }
      };
      return {
        draw(ctx, t) {
          ctx.drawImage(bg, 0, 0);
          ctx.drawImage(far, -pad + Math.sin(t * 0.1) * 3 * U, 0);
          drawFog(ctx, t, 0, 3);
          ctx.drawImage(mid, -pad + Math.sin(t * 0.12 + 1) * 5 * U, 0);
          ctx.globalCompositeOperation = 'lighter';
          for (const f of flies) {
            const x = f.bx + Math.sin(t * f.fx + f.p) * f.ax, y = f.by + Math.sin(t * f.fy + f.p * 2) * f.ay;
            const a = Math.pow(Math.max(0, Math.sin(t * f.sp + f.p)), 2);
            ctx.globalAlpha = a;
            ctx.drawImage(glow, x - f.sz / 2, y - f.sz / 2, f.sz, f.sz);
          }
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
          drawFog(ctx, t, 3, 6);
          ctx.drawImage(near, -pad + Math.sin(t * 0.15 + 2) * 8 * U, 0);
        },
      };
    },
  };


  // Anime-style skyline: rows of buildings with lit windows and neon signs.
  function skyline(c, r, w, base, minH, maxH, wMin, wMax, col, U, h, neon) {
    const neons = ['#ff2fa0', '#22d3ee', '#ffd23f', '#a78bfa'];
    let x = -20;
    while (x < w + 20) {
      const bw = R(r, wMin, wMax) * U, bh = h * R(r, minH, maxH);
      c.fillStyle = col;
      c.fillRect(x, base - bh, bw, bh + 2);
      if (r() < 0.3) c.fillRect(x + bw * 0.45, base - bh - R(r, 8, 30) * U, 1.6 * U, 30 * U);
      for (let wy = base - bh + 8 * U; wy < base - 6 * U; wy += 9 * U) {
        for (let wx = x + 5 * U; wx < x + bw - 6 * U; wx += 8 * U) {
          if (r() < 0.2) {
            c.fillStyle = ['#ffd88a', '#7fe9ff', '#ff9ad0'][Math.floor(r() * 3)];
            c.globalAlpha = R(r, 0.4, 0.9);
            c.fillRect(wx, wy, 3 * U, 4 * U);
            c.globalAlpha = 1;
          }
        }
      }
      if (neon && r() < 0.45) {
        const nc = neons[Math.floor(r() * neons.length)];
        c.save();
        c.shadowColor = nc;
        c.shadowBlur = 14 * U;
        c.fillStyle = nc;
        c.fillRect(x + bw - 5 * U, base - bh + R(r, 10, 40) * U, 3.5 * U, R(r, 36, 90) * U);
        c.restore();
      }
      x += bw + R(r, 0, 5) * U;
    }
  }

  const neon = {
    id: 'neon', name: 'Neon Rain', res: 1, fps: 30, colors: ['#07061a', '#ff2fa0', '#22d3ee'],
    make(w, h) {
      const r = rng(31), U = h / 600, hz = h * 0.72;
      const city = layer(w, hz, (c) => {
        skyline(c, r, w, hz, 0.1, 0.34, 26, 54, '#1d1040', U, h, false);
        skyline(c, r, w, hz, 0.06, 0.26, 36, 80, '#0d0720', U, h, true);
      });
      const bg = layer(w, h, (c) => {
        c.fillStyle = vgrad(c, 0, hz, [[0, '#07061a'], [0.55, '#251046'], [1, '#8a2272']]);
        c.fillRect(0, 0, w, hz);
        c.drawImage(city, 0, 0);
        c.fillStyle = vgrad(c, hz, h, [[0, '#1a0c33'], [1, '#05030f']]);
        c.fillRect(0, hz, w, h - hz);
        c.save();
        c.beginPath();
        c.rect(0, hz, w, h - hz);
        c.clip();
        c.translate(0, hz * 2);
        c.scale(1, -1);
        c.globalAlpha = 0.32;
        c.drawImage(city, 0, 0);
        c.restore();
        c.fillStyle = vgrad(c, hz, h, [[0, 'rgba(255,47,160,0.18)'], [1, 'rgba(5,3,15,0.65)']]);
        c.fillRect(0, hz, w, h - hz);
      });
      const glowP = glowSprite(64, '255,60,170'), glowC = glowSprite(64, '40,210,240');
      const drops = Array.from({ length: 260 }, () => ({ x: r() * w, y: r() * h, v: R(r, 420, 760), l: R(r, 10, 22), a: R(r, 0.15, 0.45) }));
      const cars = Array.from({ length: 4 }, (_, i) => ({ y: hz + (h - hz) * R(r, 0.2, 0.7), v: R(r, 60, 140) * (i % 2 ? 1 : -1), x: r() * w }));
      return {
        draw(ctx, t) {
          ctx.drawImage(bg, 0, 0);
          ctx.globalCompositeOperation = 'lighter';
          for (const k of cars) {
            const x = (((k.x + t * k.v * U) % (w + 200)) + w + 200) % (w + 200) - 100;
            const g = k.v > 0 ? glowC : glowP;
            ctx.globalAlpha = 0.8;
            ctx.drawImage(g, x - 30 * U, k.y - 30 * U, 60 * U, 60 * U);
            ctx.drawImage(g, x + 20 * U, k.y - 30 * U, 60 * U, 60 * U);
          }
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
          ctx.strokeStyle = '#bcd2ff';
          ctx.lineWidth = Math.max(1, 1.1 * U);
          for (const d of drops) {
            const y = (d.y + t * d.v * U) % (h + 40);
            const x = ((d.x - t * d.v * 0.18 * U) % w + w) % w;
            ctx.globalAlpha = d.a;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x - d.l * 0.18 * U, y - d.l * U);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
        },
      };
    },
  };

  const meadow = {
    id: 'meadow', name: 'Meadow Sky', res: 1, fps: 24, colors: ['#2f86e0', '#8fd0ff', '#4fa65a'],
    make(w, h) {
      const r = rng(41), U = h / 600;
      const bg = layer(w, h, (c) => {
        c.fillStyle = vgrad(c, 0, h, [[0, '#2f86e0'], [0.55, '#8fd0ff'], [1, '#eaf7ff']]);
        c.fillRect(0, 0, w, h);
        const g = c.createRadialGradient(w * 0.85, h * 0.1, 0, w * 0.85, h * 0.1, h * 0.6);
        g.addColorStop(0, 'rgba(255,255,230,0.8)');
        g.addColorStop(1, 'rgba(255,255,230,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
      });
      const cloud = layer(380, 170, (c) => {
        c.filter = 'blur(2px)';
        c.fillStyle = '#fff';
        [[90, 110, 52], [150, 80, 62], [215, 92, 58], [275, 115, 46], [190, 120, 54], [120, 125, 40]].forEach(([x, y, rr]) => {
          c.beginPath();
          c.arc(x, y, rr, 0, TAU);
          c.fill();
        });
        c.globalCompositeOperation = 'source-atop';
        c.fillStyle = vgrad(c, 60, 170, [[0, 'rgba(255,255,255,0)'], [1, 'rgba(120,160,220,0.6)']]);
        c.fillRect(0, 0, 380, 170);
      });
      const clouds = Array.from({ length: 7 }, () => ({ x: r() * w, y: h * R(r, 0.04, 0.4), s: R(r, 0.6, 1.5), v: R(r, 6, 16) }));
      const hill = (base, amp, ks, ph) => (x) => ridgeY(x, w, h, base, amp, ks, ph, 0);
      const farH = hill(0.62, 0.06, [1, 2], [0.4, 1]);
      const midH = hill(0.72, 0.07, [1, 3], [2, 0.3]);
      const nearH = hill(0.86, 0.06, [2, 3], [4, 1.2]);
      const hills = layer(w, h, (c) => {
        fillRidge(c, w, h, farH, vgrad(c, h * 0.5, h, [[0, '#8fd49a'], [1, '#5ab36a']]), 4);
        fillRidge(c, w, h, midH, vgrad(c, h * 0.6, h, [[0, '#5fbf68'], [1, '#378f4c']]), 4);
        fillRidge(c, w, h, nearH, vgrad(c, h * 0.75, h, [[0, '#3fae5a'], [1, '#1f6d3c']]), 4);
        for (let i = 0; i < 90; i++) {
          const x = r() * w, y = nearH(x) + R(r, 6, h * 0.12);
          c.fillStyle = ['#ffffff', '#ffe36b', '#ff9ec2'][Math.floor(r() * 3)];
          c.beginPath();
          c.arc(x, y, R(r, 1.2, 2.6) * U, 0, TAU);
          c.fill();
        }
      });
      const blades = Array.from({ length: 360 }, () => {
        const x = r() * w;
        return { x, y: nearH(x) + R(r, 2, 14) * U, l: R(r, 10, 26) * U, p: r() * TAU, c: r() < 0.5 ? '#46b862' : '#74d676' };
      });
      return {
        draw(ctx, t) {
          ctx.drawImage(bg, 0, 0);
          for (const c of clouds) {
            const x = ((c.x + t * c.v * U) % (w + 500 * U)) - 400 * U * c.s;
            ctx.drawImage(cloud, x, c.y, 380 * U * c.s, 170 * U * c.s);
          }
          ctx.drawImage(hills, 0, 0);
          ctx.lineWidth = 1.8 * U;
          ctx.lineCap = 'round';
          for (const b of blades) {
            const sw = Math.sin(t * 1.6 + b.x * 0.015 + b.p) * 6 * U;
            ctx.strokeStyle = b.c;
            ctx.beginPath();
            ctx.moveTo(b.x, b.y);
            ctx.quadraticCurveTo(b.x + sw * 0.4, b.y - b.l * 0.6, b.x + sw, b.y - b.l);
            ctx.stroke();
          }
        },
      };
    },
  };

  const startrain = {
    id: 'startrain', name: 'Star Train', res: 1, fps: 24, colors: ['#02041a', '#4a62b8', '#ffd88a'],
    make(w, h) {
      const r = rng(51), U = h / 600, rail = h * 0.66;
      const stars = makeStars(r, w, rail, 230, 1);
      const bg = layer(w, h, (c) => {
        c.fillStyle = vgrad(c, 0, rail, [[0, '#02041a'], [0.6, '#14246a'], [1, '#4a62b8']]);
        c.fillRect(0, 0, w, rail);
        c.save();
        c.translate(w * 0.5, rail * 0.45);
        c.rotate(-0.45);
        for (let i = 0; i < 26; i++) {
          const x = R(r, -0.6, 0.6) * w, y = R(r, -0.07, 0.07) * h, rad = R(r, 0.06, 0.16) * h;
          const g = c.createRadialGradient(x, y, 0, x, y, rad);
          g.addColorStop(0, 'rgba(210,225,255,0.22)');
          g.addColorStop(1, 'rgba(210,225,255,0)');
          c.fillStyle = g;
          c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
        }
        c.restore();
        c.fillStyle = vgrad(c, rail, h, [[0, '#2a3c8a'], [0.4, '#0f1a55'], [1, '#040824']]);
        c.fillRect(0, rail, w, h - rail);
      });
      const carW = 150 * U, carH = 34 * U, n = 5, trainW = carW * n;
      const train = layer(trainW + 4, carH + 8 * U, (c) => {
        for (let i = 0; i < n; i++) {
          const x = i * carW;
          c.fillStyle = i === 0 ? '#1b2a52' : '#162347';
          c.beginPath();
          c.roundRect ? c.roundRect(x + 2, 4 * U, carW - 4, carH, 6 * U) : c.rect(x + 2, 4 * U, carW - 4, carH);
          c.fill();
          c.fillStyle = '#c9534a';
          c.fillRect(x + 2, 4 * U + carH * 0.62, carW - 4, 3 * U);
          for (let k = 0; k < 6; k++) {
            c.fillStyle = r() < 0.85 ? '#ffd88a' : '#7a6a4a';
            c.fillRect(x + 12 * U + k * 22 * U, 4 * U + carH * 0.2, 14 * U, carH * 0.32);
          }
        }
      });
      const glow = glowSprite(48, '255,216,138');
      return {
        draw(ctx, t) {
          ctx.drawImage(bg, 0, 0);
          drawStars(ctx, stars, t, U);
          ctx.globalAlpha = 0.28;
          for (const s of stars) {
            const y = 2 * rail - s.y + (h - rail) * 0.02;
            ctx.globalAlpha = 0.25 * (0.5 + 0.5 * Math.sin(t * 2 + s.p));
            ctx.fillRect(s.x + Math.sin(t * 1.5 + s.p) * 2 * U, y, s.s * U, s.s * U * 2.2);
          }
          ctx.globalAlpha = 1;
          const x = ((t * 55 * U) % (w + trainW + 120 * U)) - trainW;
          ctx.fillStyle = '#0c1438';
          ctx.fillRect(0, rail - 1.5 * U, w, 3 * U);
          ctx.drawImage(train, x, rail - carH - 5 * U);
          ctx.save();
          ctx.translate(0, rail * 2 - 2 * U);
          ctx.scale(1, -1);
          ctx.globalAlpha = 0.28;
          ctx.drawImage(train, x + Math.sin(t * 2) * 1.5 * U, rail - carH - 5 * U);
          ctx.restore();
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.5;
          ctx.drawImage(glow, x - 40 * U, rail - carH - 25 * U, 80 * U, 80 * U);
          ctx.globalAlpha = 0.08;
          ctx.fillStyle = '#9fb4ff';
          for (let i = 0; i < 14; i++) {
            const y = rail + 6 * U + i * (h - rail) / 14;
            ctx.fillRect(0, y + Math.sin(t * 0.8 + i) * 2 * U, w, 1.5 * U);
          }
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
          const ph = ((t + 2) % 9) / 9;
          if (ph < 0.09) {
            const u = ph / 0.09, hx = w * (0.15 + u * 0.4), hy = h * (0.06 + u * 0.22);
            const g = ctx.createLinearGradient(hx, hy, hx - 160 * U, hy - 70 * U);
            g.addColorStop(0, 'rgba(255,255,255,0.95)');
            g.addColorStop(1, 'rgba(255,255,255,0)');
            ctx.strokeStyle = g;
            ctx.lineWidth = 1.8 * U;
            ctx.beginPath();
            ctx.moveTo(hx, hy);
            ctx.lineTo(hx - 160 * U, hy - 70 * U);
            ctx.stroke();
          }
        },
      };
    },
  };

  const shrine = {
    id: 'shrine', name: 'Shrine Lanterns', res: 1, fps: 30, colors: ['#150b33', '#e0705a', '#ffb347'],
    make(w, h) {
      const r = rng(61), U = h / 600;
      const gx = w * 0.7, gy = h * 0.9;
      const bg = layer(w, h, (c) => {
        c.fillStyle = vgrad(c, 0, h, [[0, '#150b33'], [0.45, '#6a2a6e'], [0.75, '#e0705a'], [1, '#ffb36b']]);
        c.fillRect(0, 0, w, h);
        const mx = w * 0.3, my = h * 0.42;
        const g = c.createRadialGradient(mx, my, 0, mx, my, h * 0.35);
        g.addColorStop(0, 'rgba(255,240,210,0.5)');
        g.addColorStop(1, 'rgba(255,240,210,0)');
        c.fillStyle = g;
        c.fillRect(0, 0, w, h);
        c.fillStyle = '#fff1d0';
        c.beginPath();
        c.arc(mx, my, h * 0.07, 0, TAU);
        c.fill();
        fillRidge(c, w, h, (x) => ridgeY(x, w, h, 0.68, 0.08, [1, 3, 5], [0.5, 2, 4], 0), '#3a1f55', 4);
        fillRidge(c, w, h, (x) => ridgeY(x, w, h, 0.8, 0.06, [2, 4, 7], [3, 1, 5], 0), '#22133f', 4);
        c.fillStyle = '#0d0818';
        c.fillRect(0, gy, w, h - gy);
        // torii gate
        const red = '#b3261e', dark = '#5a1410';
        const pw = 14 * U, ph = 190 * U, sp = 74 * U;
        c.fillStyle = red;
        c.fillRect(gx - sp - pw / 2, gy - ph, pw, ph);
        c.fillRect(gx + sp - pw / 2, gy - ph, pw, ph);
        c.fillStyle = dark;
        c.fillRect(gx - sp - pw / 2, gy - ph, pw * 0.3, ph);
        c.fillRect(gx + sp - pw / 2, gy - ph, pw * 0.3, ph);
        c.fillStyle = red;
        c.fillRect(gx - sp - 8 * U, gy - ph * 0.78, sp * 2 + 16 * U, 11 * U);
        c.beginPath();
        c.moveTo(gx - sp - 52 * U, gy - ph - 8 * U);
        c.quadraticCurveTo(gx, gy - ph + 12 * U, gx + sp + 52 * U, gy - ph - 8 * U);
        c.lineTo(gx + sp + 40 * U, gy - ph + 12 * U);
        c.quadraticCurveTo(gx, gy - ph + 28 * U, gx - sp - 40 * U, gy - ph + 12 * U);
        c.closePath();
        c.fill();
        c.fillStyle = '#0d0818';
        c.beginPath();
        c.moveTo(gx - sp - 54 * U, gy - ph - 14 * U);
        c.quadraticCurveTo(gx, gy - ph + 6 * U, gx + sp + 54 * U, gy - ph - 14 * U);
        c.lineTo(gx + sp + 54 * U, gy - ph - 8 * U);
        c.quadraticCurveTo(gx, gy - ph + 12 * U, gx - sp - 54 * U, gy - ph - 8 * U);
        c.closePath();
        c.fill();
        // steps
        for (let i = 0; i < 6; i++) {
          c.fillStyle = i % 2 ? '#2a1f3d' : '#1a122c';
          c.fillRect(gx - (60 + i * 8) * U, gy + i * 8 * U, (120 + i * 16) * U, 8 * U);
        }
      });
      const warm = glowSprite(64, '255,179,71');
      const lanterns = Array.from({ length: 36 }, () => ({
        x: r() * w, y: r() * (h + 100), v: R(r, 12, 30), s: R(r, 0.6, 1.4), p: r() * TAU, f: R(r, 0.5, 1.4),
      }));
      return {
        draw(ctx, t) {
          ctx.drawImage(bg, 0, 0);
          ctx.globalCompositeOperation = 'lighter';
          for (const l of lanterns) {
            const y = h + 60 - (((h + 60 - l.y) + t * l.v * U) % (h + 120));
            const x = l.x + Math.sin(t * l.f + l.p) * 22 * U;
            const sz = 26 * l.s * U;
            ctx.globalAlpha = 0.55 + 0.25 * Math.sin(t * 3 + l.p);
            ctx.drawImage(warm, x - sz * 1.4, y - sz * 1.4, sz * 2.8, sz * 2.8);
            ctx.globalAlpha = 1;
            ctx.fillStyle = '#ffb347';
            ctx.fillRect(x - sz * 0.22, y - sz * 0.3, sz * 0.44, sz * 0.6);
          }
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
        },
      };
    },
  };

  // Imported media (MP4/WebM/MOV/GIF/image). Playback is handled by the engine's
  // shared <video>/<img> layer, so the canvas never copies video frames.
  function mediaScene(item) {
    return {
      id: item.id, name: item.name, res: 1, custom: true, type: item.type, url: item.url, pos: item.pos || '50% 50%',
      colors: ['#1c1830', '#3a3560', '#6a5f9a'],
      make: () => ({ draw() {} }),
    };
  }

  const mediaCache = new Map();
  const BUILTIN = [sunset, sakura, neon, meadow, startrain, shrine, aurora, synthwave, ocean, forest, cosmos, colorflow];
  const SCENES = BUILTIN.slice();

  const canvas = document.getElementById('wpCanvas');
  const prevCanvas = document.getElementById('wpPrev');
  const videoEl = document.getElementById('wpVideo');
  const imgEl = document.getElementById('wpImage');
  const ctx = canvas.getContext('2d');
  const prevCtx = prevCanvas.getContext('2d');
  const MAX_SIDE = 2560;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const t0 = performance.now();
  let cur = null;
  let inst = null;
  let last = 0;
  let autoTimer = null;
  let resizeTimer = null;
  let fadeToken = 0;

  // Windowed: ~1.25x is plenty and keeps buffers small. Fullscreen: up to 2x, 2560px cap.
  function renderScale() {
    const dpr = window.devicePixelRatio || 1;
    const full = window.innerWidth >= screen.width * 0.95 && window.innerHeight >= screen.height * 0.9;
    const k = Math.min(dpr, full ? 2 : 1.25) * cur.res;
    return Math.min(k, MAX_SIDE / Math.max(window.innerWidth, window.innerHeight));
  }

  function size() {
    if (cur.custom) {
      canvas.width = 2;
      canvas.height = 2;
      inst = cur.make();
      return;
    }
    const k = renderScale();
    canvas.width = Math.max(2, Math.round(window.innerWidth * k));
    canvas.height = Math.max(2, Math.round(window.innerHeight * k));
    inst = cur.make(canvas.width, canvas.height);
  }

  function showMedia(scene) {
    // Focal point so tall (phone) screens crop landscape media around its subject.
    videoEl.style.objectPosition = imgEl.style.objectPosition = scene.pos || '50% 50%';
    if (scene.type === 'video') {
      imgEl.hidden = true;
      imgEl.removeAttribute('src');
      if (videoEl.getAttribute('src') !== scene.url) videoEl.src = scene.url;
      videoEl.hidden = false;
      if (!document.hidden) videoEl.play().catch(() => {});
    } else {
      videoEl.pause();
      videoEl.hidden = true;
      videoEl.removeAttribute('src');
      videoEl.load();
      if (imgEl.getAttribute('src') !== scene.url) imgEl.src = scene.url;
      imgEl.hidden = false;
    }
  }

  // Drop the decoder and buffers entirely so nothing keeps running unseen.
  function releaseMedia() {
    videoEl.pause();
    videoEl.hidden = true;
    videoEl.removeAttribute('src');
    videoEl.load();
    imgEl.hidden = true;
    imgEl.removeAttribute('src');
  }

  function snapshotInto(c, w, h) {
    c.clearRect(0, 0, w, h);
    if (!cur.custom) {
      c.drawImage(canvas, 0, 0);
      return;
    }
    const el = cur.type === 'video' ? videoEl : imgEl;
    const sw = el.videoWidth || el.naturalWidth, sh = el.videoHeight || el.naturalHeight;
    if (!sw || !sh) return;
    const k = Math.max(w / sw, h / sh);
    c.drawImage(el, (w - sw * k) / 2, (h - sh * k) / 2, sw * k, sh * k);
  }

  function render(t) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    inst.draw(ctx, t);
  }

  function frame(ts) {
    requestAnimationFrame(frame);
    if (!cur || cur.custom || document.hidden || frozen()) return;
    const fps = reduceMotion.matches ? 4 : cur.fps || 30;
    if (ts - last < 1000 / fps - 4) return;
    last = ts;
    render((ts - t0) / 1000);
  }

  function set(id) {
    const next = SCENES.find((s) => s.id === id) || SCENES[0];
    if (cur === next) return;
    const token = ++fadeToken;
    if (cur) {
      const w = Math.max(2, Math.round(window.innerWidth * 0.75));
      const h = Math.max(2, Math.round(window.innerHeight * 0.75));
      prevCanvas.width = w;
      prevCanvas.height = h;
      snapshotInto(prevCtx, w, h);
      prevCanvas.style.transition = 'none';
      prevCanvas.style.opacity = '1';
      void prevCanvas.offsetWidth;
    }
    cur = next;
    size();
    if (cur.custom) showMedia(cur);
    else render((performance.now() - t0) / 1000);
    prevCanvas.style.transition = 'opacity 1.2s ease';
    prevCanvas.style.opacity = '0';
    // Once the crossfade is over, free the snapshot and any media nothing is showing.
    setTimeout(() => {
      if (token !== fadeToken) return;
      prevCanvas.width = 1;
      prevCanvas.height = 1;
      if (!cur.custom) releaseMedia();
    }, 1400);
  }

  // opts: { seconds, order: 'sequence' | 'shuffle', source: 'all' | 'builtin' | 'custom' }
  function pickNext(opts) {
    let pool = SCENES.filter((sc) => (opts.source === 'builtin' ? !sc.custom : opts.source === 'custom' ? sc.custom : true));
    if (!pool.length) pool = SCENES;
    if (pool.length === 1) return pool[0];
    if (opts.order === 'shuffle') {
      const others = pool.filter((sc) => sc !== cur);
      return others[Math.floor(Math.random() * others.length)];
    }
    const i = pool.indexOf(cur);
    return pool[(i + 1) % pool.length];
  }

  function setAuto(on, opts = {}) {
    clearInterval(autoTimer);
    autoTimer = null;
    if (!on) return;
    autoTimer = setInterval(() => {
      if (document.hidden || frozen()) return;
      set(pickNext(opts).id);
      window.dispatchEvent(new CustomEvent('wallpaper-changed', { detail: cur.id }));
    }, Math.max(10, opts.seconds || 60) * 1000);
  }

  // Optionally freeze the wallpaper while the window isn't focused (saves CPU).
  let freezeOnBlur = false;
  const frozen = () => freezeOnBlur && !document.hasFocus();

  function syncVideo() {
    if (!cur || !cur.custom || cur.type !== 'video') return;
    if (document.hidden || frozen()) videoEl.pause();
    else videoEl.play().catch(() => {});
  }

  function setFreeze(on) {
    freezeOnBlur = !!on;
    syncVideo();
  }

  window.addEventListener('blur', syncVideo);
  window.addEventListener('focus', syncVideo);

  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (!cur) return;
      size();
      if (!cur.custom) render((performance.now() - t0) / 1000);
    }, 150);
  });

  // Minimized / hidden window: stop video decode too (canvas drawing already skips).
  document.addEventListener('visibilitychange', syncVideo);

  // Replace the user-imported scenes (called on startup and after import/remove).
  function setCustom(items) {
    SCENES.length = BUILTIN.length;
    items.forEach((it) => {
      if (!mediaCache.has(it.id)) mediaCache.set(it.id, mediaScene(it));
      SCENES.push(mediaCache.get(it.id));
    });
    for (const id of [...mediaCache.keys()]) {
      if (!items.some((it) => it.id === id)) mediaCache.delete(id);
    }
    if (cur && cur.custom && !SCENES.includes(cur)) {
      cur = null;
      releaseMedia();
      set(BUILTIN[0].id);
    }
  }

  window.Wallpaper = {
    list: () => SCENES.map(({ id, name, colors, custom }) => ({ id, name, colors, custom: !!custom })),
    setCustom,
    set,
    setAuto,
    setFreeze,
    current: () => (cur ? cur.id : null),
  };

  requestAnimationFrame(frame);
})();
