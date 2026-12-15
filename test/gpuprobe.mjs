import { chromium } from 'playwright-core';
import os from 'node:os'; import path from 'node:path';
const exe = path.join(os.homedir(), '.cache/ms-playwright/chromium-1243/chrome-linux64/chrome');
for (const cfg of [
  { name: 'headless-default-gpu', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-gl=angle', '--use-angle=gl'] },
  { name: 'headless-egl', headless: true, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-gl=egl'] },
  { name: 'headful', headless: false, args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-gl=angle', '--use-angle=gl'] },
]) {
  try {
    const browser = await chromium.launch({ executablePath: exe, headless: cfg.headless, args: cfg.args });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto('http://localhost:8099/', { waitUntil: 'load' });
    await page.waitForTimeout(1200);
    const info = await page.evaluate(() => {
      const gl = __cs.renderer.getContext(); const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'n/a';
      return new Promise(res => {
        __cs.startNoLock(); __cs.skipBuy();
        let n = 0; const t0 = performance.now();
        function f() { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else res({ renderer, fps: +(n / ((performance.now() - t0) / 1000)).toFixed(1) }); }
        requestAnimationFrame(f);
      });
    });
    console.log(cfg.name, JSON.stringify(info));
    await browser.close();
  } catch (e) { console.log(cfg.name, 'FAILED', String(e).slice(0, 200)); }
}
