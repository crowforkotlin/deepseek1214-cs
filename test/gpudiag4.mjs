import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const exe = path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome');
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-gl=angle', '--use-angle=gl'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 400)));
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
const measure = async (label, fn) => {
  if (fn) await page.evaluate(fn);
  await page.waitForTimeout(500);
  const r = await page.evaluate(async () => {
    const t0 = performance.now(); let n = 0, start = 0, gaps = [];
    await new Promise(res => { function f(ts) { if (n > 0) gaps.push(ts - start); start = ts; n++; if (performance.now() - t0 < 2500) requestAnimationFrame(f); else res(); } requestAnimationFrame(f); });
    gaps.sort((a,b)=>a-b);
    return { fps: +(n / ((performance.now() - t0) / 1000)).toFixed(1), med: +gaps[Math.floor(gaps.length/2)].toFixed(1) };
  });
  console.log(label, JSON.stringify(r));
};
await page.evaluate(() => { __cs.startNoLock(); __cs.skipBuy(); });
await measure('live default');
await measure('shadow autoUpdate false', () => { __cs.renderer.shadowMap.autoUpdate = false; });
await measure('+ pointlights hidden', () => { __cs.camera.parent.traverse(o => { if (o.isPointLight) o.visible = false; }); });
await measure('+ shadow map 512', () => { const s = __cs.world.sun.shadow; s.mapSize.set(512, 512); if (s.map) { s.map.dispose(); s.map = null; } s.camera.updateProjectionMatrix(); __cs.world.sun.shadow.needsUpdate = true; });
await measure('+ pointlights visible again', () => { __cs.camera.parent.traverse(o => { if (o.isPointLight) o.visible = true; }); });
// convert standard materials to lambert
await measure('lambert materials + 5 pointlights + shadows', () => {
  const T = __cs.THREE; const cache = new Map();
  __cs.camera.parent.traverse(o => {
    if (o.isMesh && o.material && o.material.isMeshStandardMaterial) {
      const m = o.material;
      if (!cache.has(m.uuid)) {
        const lm = new T.MeshLambertMaterial({ color: m.color, map: m.map, emissive: m.emissive, emissiveMap: m.emissiveMap, emissiveIntensity: m.emissiveIntensity, transparent: m.transparent, opacity: m.opacity, side: m.side, alphaTest: m.alphaTest, vertexColors: m.vertexColors });
        cache.set(m.uuid, lm);
      }
      o.material = cache.get(m.uuid);
    }
  });
});
await browser.close();
