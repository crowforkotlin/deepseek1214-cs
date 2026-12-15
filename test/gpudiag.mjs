import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const exe = path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome');
const browser = await chromium.launch({ executablePath: exe, headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-gl=angle', '--use-angle=gl'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 400)));
await page.goto('http://localhost:8099/', { waitUntil: 'load' });
await page.waitForTimeout(600);
const measure = async (label, fn) => {
  await page.evaluate(fn);
  await page.waitForTimeout(300);
  const r = await page.evaluate(async () => {
    const t0 = performance.now(); let n = 0, start = 0, gaps = [];
    await new Promise(res => { function f(ts) { if (n > 0) gaps.push(ts - start); start = ts; n++; if (performance.now() - t0 < 2200) requestAnimationFrame(f); else res(); } requestAnimationFrame(f); });
    gaps.sort((a,b)=>a-b);
    return { fps: +(n / ((performance.now() - t0) / 1000)).toFixed(1), med: +gaps[Math.floor(gaps.length/2)].toFixed(1), pr: __cs.renderer.getPixelRatio() };
  });
  console.log(label, JSON.stringify(r));
};
await measure('menu default', () => { const r = __cs.renderer; const o = r.setPixelRatio.bind(r); r.setPixelRatio = () => {}; });
await measure('shadows off + recompile', () => {
  const r = __cs.renderer; r.shadowMap.enabled = false;
  __cs.camera.parent.traverse(o => { if (o.isMesh && o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); } });
});
await measure('point lights off', () => { __cs.camera.parent.traverse(o => { if (o.isPointLight) o.visible = false; }); });
await measure('fog off', () => { __cs.camera.parent.fog = null; __cs.camera.parent.traverse(o => { if (o.isMesh && o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); } }); });
await measure('pixelratio 0.6', () => { const r = __cs.renderer; r.setPixelRatio(0.6); r.setSize(innerWidth, innerHeight); });
await measure('pixelratio 0.4', () => { const r = __cs.renderer; r.setPixelRatio(0.4); r.setSize(innerWidth, innerHeight); });
await measure('dust + sky hidden', () => { __cs.world.sky.visible = false; });
await browser.close();
