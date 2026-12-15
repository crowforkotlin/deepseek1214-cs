// ---------------------------------------------------------------------------
// Procedural textures drawn on canvases at load time. No external assets.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

function shade(hex, amt) {
  const c = new THREE.Color(hex);
  const h = {}; c.getHSL(h);
  c.setHSL(h.h, Math.min(1, h.s * (1 + amt * 0.3)), Math.max(0, Math.min(1, h.l + amt)));
  return '#' + c.getHexString();
}

function speckle(g, w, h, count, r, alpha, colors, seed = 1) {
  const R = rng(seed);
  for (let i = 0; i < count; i++) {
    g.globalAlpha = alpha * (0.35 + R() * 0.65);
    g.fillStyle = colors ? colors[(R() * colors.length) | 0] : (R() > 0.5 ? '#ffffff' : '#000000');
    const s = r * (0.4 + R() * 1.2);
    g.fillRect(R() * w, R() * h, s, s);
  }
  g.globalAlpha = 1;
}

function bricks(g, w, h, { rows = 8, cols = 4, base = '#b4805a', mortar = '#6e5644', jitter = 0.07, seed = 3, bevel = true }) {
  const R = rng(seed);
  g.fillStyle = mortar; g.fillRect(0, 0, w, h);
  const bh = h / rows, bw = w / cols, gap = Math.max(2, w * 0.012);
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * bw * 0.5;
    for (let c = -1; c <= cols; c++) {
      const x = c * bw + off, y = r * bh;
      const col = shade(base, (R() - 0.5) * 2 * jitter);
      g.fillStyle = col;
      g.fillRect(x + gap * 0.5, y + gap * 0.5, bw - gap, bh - gap);
      if (bevel) {
        g.fillStyle = 'rgba(255,240,220,0.10)';
        g.fillRect(x + gap * 0.5, y + gap * 0.5, bw - gap, Math.max(1, bh * 0.08));
        g.fillStyle = 'rgba(0,0,0,0.16)';
        g.fillRect(x + gap * 0.5, y + bh - gap * 0.5 - Math.max(1, bh * 0.1), bw - gap, Math.max(1, bh * 0.1));
      }
      // chips and stains inside brick
      for (let k = 0; k < 3; k++) {
        g.fillStyle = R() > 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.06)';
        const px = x + gap + R() * (bw - gap * 2 - 10), py = y + gap + R() * (bh - gap * 2 - 5);
        g.fillRect(px, py, 4 + R() * 14, 2 + R() * 4);
      }
    }
  }
}

function concreteBase(g, w, h, base, seed = 1) {
  const R = rng(seed);
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) {
    const x = R() * w, y = R() * h, rad = 14 + R() * 50;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, R() > 0.5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.08)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  speckle(g, w, h, 900, 2.2, 0.10, ['#ffffff', '#000000', '#8a8f96'], seed + 5);
  // hairline cracks
  g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 1;
  for (let k = 0; k < 3; k++) {
    let x = R() * w, y = R() * h; g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 6; s++) { x += (R() - 0.5) * 38; y += R() * 22; g.lineTo(x, y); }
    g.stroke();
  }
}

function floorTiles(g, w, h, { base = '#767b82', grout = '#3d4147', n = 4, seed = 2, wear = 0.5 }) {
  const R = rng(seed);
  g.fillStyle = grout; g.fillRect(0, 0, w, h);
  const s = w / n, gap = Math.max(2, w * 0.012);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    g.fillStyle = shade(base, (R() - 0.5) * 0.12);
    g.fillRect(x * s + gap * 0.5, y * s + gap * 0.5, s - gap, s - gap);
    g.fillStyle = 'rgba(255,255,255,0.06)';
    g.fillRect(x * s + gap, y * s + gap, s - gap * 2, 2);
  }
  for (let i = 0; i < 18; i++) {
    const x = R() * w, y = R() * h, r = 10 + R() * 44;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, R() > 0.5 ? `rgba(0,0,0,${0.10 * wear})` : `rgba(255,255,255,${0.06 * wear})`);
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  speckle(g, w, h, 600, 2, 0.09, ['#ffffff', '#000000'], seed + 3);
}

function pebbles(g, w, h, { base = '#b8905f', count = 140, seed = 4, palette = ['#8a6a48', '#c9a377', '#6d543a', '#a9835b'] }) {
  const R = rng(seed);
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < count; i++) {
    const x = R() * w, y = R() * h, rx = 3 + R() * 9, ry = 2 + R() * 6;
    g.save(); g.translate(x, y); g.rotate(R() * Math.PI);
    g.fillStyle = 'rgba(0,0,0,0.22)'; g.beginPath(); g.ellipse(1.5, 2, rx, ry, 0, 0, 7); g.fill();
    g.fillStyle = palette[(R() * palette.length) | 0]; g.globalAlpha = 0.55 + R() * 0.35;
    g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.14)'; g.beginPath(); g.ellipse(-rx * 0.25, -ry * 0.3, rx * 0.45, ry * 0.35, 0, 0, 7); g.fill();
    g.restore();
  }
  g.globalAlpha = 1;
  speckle(g, w, h, 700, 1.8, 0.13, ['#ffffff', '#000000', '#5b452f'], seed + 9);
}

function woodPlanks(g, w, h, { base = '#8a5a34', dark = '#3d2412', planks = 6, vertical = false, seed = 7 }) {
  const R = rng(seed);
  g.fillStyle = dark; g.fillRect(0, 0, w, h);
  const pw = (vertical ? w : h) / planks;
  for (let i = 0; i < planks; i++) {
    const col = shade(base, (R() - 0.5) * 0.14);
    g.fillStyle = col;
    if (vertical) g.fillRect(i * pw + 1.5, 0, pw - 3, h);
    else g.fillRect(0, i * pw + 1.5, w, pw - 3);
    // grain
    for (let k = 0; k < 16; k++) {
      g.strokeStyle = R() > 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,220,170,0.08)';
      g.lineWidth = 1;
      g.beginPath();
      if (vertical) {
        const x = i * pw + 4 + R() * (pw - 8); const y = R() * h;
        g.moveTo(x, y); g.bezierCurveTo(x + 3, y + 20, x - 3, y + 45, x + 1, y + 70);
      } else {
        const y = i * pw + 4 + R() * (pw - 8); const x = R() * w;
        g.moveTo(x, y); g.bezierCurveTo(x + 25, y + 3, x + 50, y - 3, x + 85, y + 1);
      }
      g.stroke();
    }
    // nails
    g.fillStyle = 'rgba(20,20,25,0.55)';
    if (vertical) { g.beginPath(); g.arc(i * pw + pw / 2, h * 0.08, 2, 0, 7); g.arc(i * pw + pw / 2, h * 0.92, 2, 0, 7); g.fill(); }
    else { g.beginPath(); g.arc(w * 0.06, i * pw + pw / 2, 2, 0, 7); g.arc(w * 0.94, i * pw + pw / 2, 2, 0, 7); g.fill(); }
  }
  speckle(g, w, h, 300, 2, 0.08, ['#000000', '#ffe2b8'], seed + 1);
}

function crateFace(g, w, h, seed = 11) {
  const R = rng(seed);
  woodPlanks(g, w, h, { base: '#9a6a3d', dark: '#3a2414', planks: 5, seed });
  // frame
  const b = w * 0.09;
  g.strokeStyle = '#6d4827'; g.lineWidth = b; g.strokeRect(b * 0.55, b * 0.55, w - b * 1.1, h - b * 1.1);
  g.strokeStyle = 'rgba(255,220,170,0.14)'; g.lineWidth = 2; g.strokeRect(b * 1.15, b * 1.15, w - b * 2.3, h - b * 2.3);
  // diagonal brace
  g.strokeStyle = '#7a522d'; g.lineWidth = b * 0.8;
  g.beginPath(); g.moveTo(b, b); g.lineTo(w - b, h - b); g.stroke();
  g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(b, b + 3); g.lineTo(w - b, h - b + 3); g.stroke();
  // corner bolts
  g.fillStyle = '#2b2f36';
  for (const [x, y] of [[b, b], [w - b, b], [b, h - b], [w - b, h - b]]) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
  // stencil mark
  g.globalAlpha = 0.5; g.fillStyle = '#2b1b10'; g.font = `bold ${Math.floor(w * 0.12)}px monospace`; g.textAlign = 'center';
  g.fillText('DL-' + (10 + ((R() * 80) | 0)), w * 0.62, h * 0.36); g.globalAlpha = 1;
  speckle(g, w, h, 260, 2, 0.10, ['#000000', '#ffd9a0'], seed + 4);
}

function corrugated(g, w, h, seed = 21) {
  const R = rng(seed);
  g.fillStyle = '#9aa0a6'; g.fillRect(0, 0, w, h);
  const n = 16, rw = w / n;
  for (let i = 0; i < n; i++) {
    const gr = g.createLinearGradient(i * rw, 0, (i + 1) * rw, 0);
    gr.addColorStop(0, 'rgba(0,0,0,0.30)');
    gr.addColorStop(0.35, 'rgba(255,255,255,0.16)');
    gr.addColorStop(0.6, 'rgba(255,255,255,0.05)');
    gr.addColorStop(1, 'rgba(0,0,0,0.34)');
    g.fillStyle = gr; g.fillRect(i * rw, 0, rw + 1, h);
  }
  // rust streaks
  for (let i = 0; i < 22; i++) {
    const x = R() * w, y = R() * h, len = 10 + R() * 70, wd = 1 + R() * 4;
    g.fillStyle = `rgba(92,48,22,${0.08 + R() * 0.16})`;
    g.fillRect(x, y, wd, len);
  }
  // horizontal seams
  g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 0, w, 5); g.fillRect(0, h - 6, w, 6);
  g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(0, 5, w, 3);
  speckle(g, w, h, 400, 2, 0.12, ['#000000', '#ffffff', '#5d3a22'], seed + 2);
}

function metalDark(g, w, h, seed = 31) {
  const R = rng(seed);
  g.fillStyle = '#2b3038'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 220; i++) {
    g.strokeStyle = R() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.12)';
    g.lineWidth = 1; const y = R() * h, x = R() * w, l = 10 + R() * 60;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y + (R() - 0.5) * 3); g.stroke();
  }
  speckle(g, w, h, 300, 2, 0.12, ['#000000', '#aeb9c7'], seed + 1);
}

function paintDecal(g, w, h, letter, color, subtitle) {
  g.clearRect(0, 0, w, h);
  const cx = w / 2, cy = h / 2;
  g.strokeStyle = color; g.lineWidth = w * 0.035; g.globalAlpha = 0.88;
  g.beginPath(); g.arc(cx, cy, w * 0.36, 0, Math.PI * 2); g.stroke();
  g.lineWidth = w * 0.012; g.globalAlpha = 0.6;
  g.beginPath(); g.arc(cx, cy, w * 0.42, 0, Math.PI * 2); g.stroke();
  // tick marks
  g.lineWidth = w * 0.022; g.globalAlpha = 0.8;
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * w * 0.41, cy + Math.sin(a) * w * 0.41);
    g.lineTo(cx + Math.cos(a) * w * 0.47, cy + Math.sin(a) * w * 0.47);
    g.stroke();
  }
  g.globalAlpha = 0.92; g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `900 ${Math.floor(w * 0.5)}px "Arial Black", Impact, sans-serif`;
  g.fillText(letter, cx, cy - h * 0.02);
  g.font = `700 ${Math.floor(w * 0.058)}px "Arial", sans-serif`;
  g.fillText(subtitle, cx, cy + h * 0.31);
  // weathered spots
  g.globalCompositeOperation = 'destination-out';
  const R = rng(57 + letter.charCodeAt(0));
  for (let i = 0; i < 220; i++) {
    g.globalAlpha = 0.15 + R() * 0.4;
    g.beginPath(); g.arc(R() * w, R() * h, 1 + R() * 5, 0, 7); g.fill();
  }
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
}

function signTexture(g, w, h, letter, color) {
  g.fillStyle = 'rgba(10,14,20,0.92)'; g.fillRect(0, 0, w, h);
  g.strokeStyle = color; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16);
  g.fillStyle = color; g.textAlign = 'left'; g.textBaseline = 'middle';
  g.font = `900 ${h * 0.68}px "Arial Black", Impact, sans-serif`;
  g.fillText(letter, w * 0.1, h * 0.52);
  // arrow
  g.font = `900 ${h * 0.52}px "Arial", sans-serif`;
  g.fillText('>>', w * 0.46, h * 0.52);
  g.fillStyle = 'rgba(255,255,255,0.82)'; g.font = `700 ${h * 0.17}px "Arial", sans-serif`;
  g.fillText('SITE', w * 0.47, h * 0.2);
  g.globalAlpha = 0.12; g.fillStyle = '#ffffff';
  for (let i = 0; i < 50; i++) g.fillRect((i * 97) % w, (i * 53) % h, 22, 2);
  g.globalAlpha = 1;
}

function smokePuff(g, w, h, seed) {
  const R = rng(seed);
  g.clearRect(0, 0, w, h);
  for (let i = 0; i < 22; i++) {
    const a = R() * Math.PI * 2, d = R() * w * 0.24;
    const x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d;
    const r = w * (0.15 + R() * 0.2);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.30)');
    gr.addColorStop(0.55, 'rgba(255,255,255,0.14)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
}

function radialGlow(g, w, h, stops) {
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  for (const [p, c] of stops) gr.addColorStop(p, c);
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
}

function muzzleFlash(g, w, h) {
  g.clearRect(0, 0, w, h);
  const cx = w / 2, cy = h / 2;
  const gr = g.createRadialGradient(cx, cy, 0, cx, cy, w * 0.3);
  gr.addColorStop(0, 'rgba(255,255,235,1)'); gr.addColorStop(0.35, 'rgba(255,205,110,0.85)'); gr.addColorStop(1, 'rgba(255,120,30,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, w * 0.3, 0, 7); g.fill();
  // spikes
  const R = rng(99);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + R() * 0.5, len = w * (0.28 + R() * 0.22), wd = w * 0.06;
    g.save(); g.translate(cx, cy); g.rotate(a);
    const gr2 = g.createLinearGradient(0, 0, len, 0);
    gr2.addColorStop(0, 'rgba(255,240,190,0.95)'); gr2.addColorStop(1, 'rgba(255,140,40,0)');
    g.fillStyle = gr2;
    g.beginPath(); g.moveTo(0, -wd); g.lineTo(len, 0); g.lineTo(0, wd); g.closePath(); g.fill();
    g.restore();
  }
}

function flameShape(g, w, h, seed) {
  const R = rng(seed);
  g.clearRect(0, 0, w, h);
  const gr = g.createRadialGradient(w / 2, h * 0.62, 2, w / 2, h * 0.55, w * 0.46);
  gr.addColorStop(0, 'rgba(255,250,200,0.95)'); gr.addColorStop(0.3, 'rgba(255,190,60,0.85)');
  gr.addColorStop(0.65, 'rgba(255,90,20,0.55)'); gr.addColorStop(1, 'rgba(160,20,0,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(w * 0.5, h * 0.04);
  g.bezierCurveTo(w * 0.78, h * 0.35, w * 0.92, h * 0.62, w * 0.72, h * 0.88);
  g.bezierCurveTo(w * 0.6, h * 0.98, w * 0.4, h * 0.98, w * 0.28, h * 0.88);
  g.bezierCurveTo(w * 0.08, h * 0.62, w * 0.3, h * 0.35, w * 0.5, h * 0.04);
  g.fill();
}

function bulletHole(g, w, h) {
  g.clearRect(0, 0, w, h);
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  gr.addColorStop(0, 'rgba(8,8,10,0.95)'); gr.addColorStop(0.35, 'rgba(15,14,14,0.8)');
  gr.addColorStop(0.55, 'rgba(40,35,30,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  const R = rng(5);
  g.strokeStyle = 'rgba(15,15,15,0.5)'; g.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) {
    const a = R() * Math.PI * 2, l = w * (0.25 + R() * 0.2);
    g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * w * 0.1, h / 2 + Math.sin(a) * w * 0.1);
    g.lineTo(w / 2 + Math.cos(a) * l, h / 2 + Math.sin(a) * l); g.stroke();
  }
}

export function createTextures() {
  const T = {};
  T.wallSand = canvasTex(512, 512, (g, w, h) => {
    bricks(g, w, h, { rows: 10, cols: 5, base: '#b9845c', mortar: '#6c5240', jitter: 0.08, seed: 3 });
    speckle(g, w, h, 900, 2.2, 0.1, ['#000000', '#ffe4c4', '#6f4a30'], 4);
  });
  T.wallPlaster = canvasTex(512, 512, (g, w, h) => {
    bricks(g, w, h, { rows: 8, cols: 4, base: '#c7b397', mortar: '#84725e', jitter: 0.05, seed: 13 });
    concreteBase(g, w, h, 'rgba(0,0,0,0)', 14);
    // translucent weathering instead of solid overwrite
    const R = rng(16);
    for (let i = 0; i < 22; i++) {
      const x = R() * w, y = R() * h, r = 18 + R() * 60;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, R() > 0.5 ? 'rgba(70,54,38,0.14)' : 'rgba(255,245,225,0.10)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    speckle(g, w, h, 700, 2, 0.1, ['#000000', '#fff4dd', '#6b5a47'], 17);
  });
  T.wallConcrete = canvasTex(512, 512, (g, w, h) => {
    concreteBase(g, w, h, '#6b7280', 21);
    // board-form seams
    g.strokeStyle = 'rgba(0,0,0,0.28)'; g.lineWidth = 3;
    for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(0, i * h / 4); g.lineTo(w, i * h / 4); g.stroke(); }
    g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = 2;
    for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(0, i * h / 4 + 4); g.lineTo(w, i * h / 4 + 4); g.stroke(); }
    // tie holes
    g.fillStyle = 'rgba(15,18,24,0.5)';
    for (let y = 0; y < 4; y++) for (let x = 0; x < 2; x++) { g.beginPath(); g.arc(w * (0.25 + x * 0.5), h * (y / 4 + 0.125), 5, 0, 7); g.fill(); }
    for (let i = 0; i < 16; i++) {
      const x = (i * 173) % w, len = 60 + (i * 37) % 130;
      const gr = g.createLinearGradient(0, 0, 0, len);
      gr.addColorStop(0, 'rgba(20,16,12,0.22)'); gr.addColorStop(1, 'rgba(20,16,12,0)');
      g.fillStyle = gr; g.fillRect(x, 0, 6 + (i % 5) * 3, len);
    }
  });
  T.wallBrickDark = canvasTex(512, 512, (g, w, h) => {
    bricks(g, w, h, { rows: 12, cols: 6, base: '#6f4d42', mortar: '#3c2f2c', jitter: 0.09, seed: 31 });
    speckle(g, w, h, 700, 2, 0.12, ['#000000', '#ffd8bf'], 32);
  });

  T.floorCt = canvasTex(512, 512, (g, w, h) => { floorTiles(g, w, h, { base: '#5d6670', grout: '#2e343b', n: 4, seed: 41, wear: 0.8 }); });
  T.floorT = canvasTex(512, 512, (g, w, h) => { pebbles(g, w, h, { base: '#a17f59', count: 180, seed: 43 }); });
  T.floorSiteA = canvasTex(512, 512, (g, w, h) => { floorTiles(g, w, h, { base: '#8a857d', grout: '#4a4640', n: 4, seed: 47, wear: 1.0 }); });
  T.floorSiteB = canvasTex(512, 512, (g, w, h) => { floorTiles(g, w, h, { base: '#b48c66', grout: '#6e5238', n: 4, seed: 49, wear: 0.9 }); });
  T.floorMid = canvasTex(512, 512, (g, w, h) => { woodPlanks(g, w, h, { base: '#7a5637', dark: '#34200f', planks: 8, vertical: true, seed: 51 }); });
  T.floorCorridor = canvasTex(512, 512, (g, w, h) => { floorTiles(g, w, h, { base: '#6c7079', grout: '#32363d', n: 4, seed: 53, wear: 0.9 }); });
  T.floorLaneA = canvasTex(512, 512, (g, w, h) => {
    pebbles(g, w, h, { base: '#b28e63', count: 90, seed: 59, palette: ['#9b7a54', '#c9a67a', '#81674a'] });
    const R = rng(60);
    for (let i = 0; i < 14; i++) {
      g.strokeStyle = 'rgba(80,55,30,0.22)'; g.lineWidth = 2; g.beginPath();
      const y = R() * h; g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + 8, w * 0.6, y - 8, w, y + 4); g.stroke();
    }
  });
  T.floorLaneB = canvasTex(512, 512, (g, w, h) => {
    bricks(g, w, h, { rows: 8, cols: 5, base: '#8a6a52', mortar: '#4a3a2d', jitter: 0.1, seed: 61, bevel: false });
    const R = rng(62);
    for (let i = 0; i < 16; i++) {
      const x = R() * w, y = R() * h, r = 20 + R() * 50;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, R() > 0.5 ? 'rgba(0,0,0,0.15)' : 'rgba(255,225,190,0.09)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    speckle(g, w, h, 700, 2, 0.12, ['#000000', '#ffe3c6'], 63);
  });
  T.floorHallB = canvasTex(512, 512, (g, w, h) => { floorTiles(g, w, h, { base: '#57534f', grout: '#272422', n: 4, seed: 67, wear: 1.1 }); });

  T.crate = canvasTex(512, 512, (g, w, h) => crateFace(g, w, h, 71));
  T.crateDark = canvasTex(512, 512, (g, w, h) => {
    g.filter = 'brightness(0.82) saturate(0.9)';
    crateFace(g, w, h, 73);
    g.filter = 'none';
  });
  T.corrugated = canvasTex(512, 512, (g, w, h) => corrugated(g, w, h, 81));
  T.metalDark = canvasTex(256, 256, (g, w, h) => metalDark(g, w, h, 85));
  T.roofWood = canvasTex(512, 512, (g, w, h) => woodPlanks(g, w, h, { base: '#5a3c25', dark: '#24150b', planks: 7, vertical: false, seed: 87 }));
  T.roofConcrete = canvasTex(512, 512, (g, w, h) => concreteBase(g, w, h, '#4c545e', 89));
  T.roofMetal = canvasTex(512, 512, (g, w, h) => { corrugated(g, w, h, 91); g.fillStyle = 'rgba(14,20,28,0.45)'; g.fillRect(0, 0, w, h); });

  T.decalA = canvasTex(512, 512, (g, w, h) => paintDecal(g, w, h, 'A', '#ffb454', 'BOMB SITE · 包点'), false);
  T.decalB = canvasTex(512, 512, (g, w, h) => paintDecal(g, w, h, 'B', '#55e0d2', 'BOMB SITE · 包点'), false);
  T.signA = canvasTex(512, 256, (g, w, h) => signTexture(g, w, h, 'A', '#ffb454'), false);
  T.signB = canvasTex(512, 256, (g, w, h) => signTexture(g, w, h, 'B', '#55e0d2'), false);
  T.signSpawn = canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = 'rgba(10,14,20,0.9)'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 6; g.strokeRect(7, 7, w - 14, h - 14);
    g.fillStyle = '#e9e4d8'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 ${h * 0.3}px "Arial Black", Impact, sans-serif`; g.fillText('DUSTLINE', w / 2, h * 0.38);
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.font = `700 ${h * 0.14}px "Arial", sans-serif`; g.fillText('OUTPOST 07 · 尘线哨站', w / 2, h * 0.72);
  }, false);

  // FX textures
  T.smoke = [0, 1, 2].map(i => canvasTex(256, 256, (g, w, h) => smokePuff(g, w, h, 101 + i), false));
  T.glow = canvasTex(128, 128, (g, w, h) => radialGlow(g, w, h, [[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(255,240,210,0.7)'], [1, 'rgba(255,200,120,0)']]), false);
  T.flame = [0, 1, 2].map(i => canvasTex(128, 160, (g, w, h) => flameShape(g, w, h, 111 + i), false));
  T.muzzle = canvasTex(256, 256, (g, w, h) => muzzleFlash(g, w, h), false);
  T.hole = canvasTex(64, 64, (g, w, h) => bulletHole(g, w, h), false);
  return T;
}
