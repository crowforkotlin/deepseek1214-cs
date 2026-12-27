// ---------------------------------------------------------------------------
// Shared browser/server harness for the Playwright-based tests.
// Resolves a local Chrome/Chromium binary, boots the static server on a free
// port and tears everything down cleanly so tests can run on any machine.
// ---------------------------------------------------------------------------
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function findPlaywrightChromium() {
  const cache = path.join(os.homedir(), '.cache', 'ms-playwright');
  try {
    const dirs = fs.readdirSync(cache).filter((d) => d.startsWith('chromium-')).sort().reverse();
    for (const d of dirs) {
      for (const rel of ['chrome-linux64/chrome', 'chrome-linux/chrome']) {
        const p = path.join(cache, d, rel);
        if (fs.existsSync(p)) return p;
      }
    }
  } catch { /* cache directory absent */ }
  return null;
}

// Pick the first available browser executable. CHROME_PATH wins.
export function resolveChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/google-chrome-stable',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/local/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    findPlaywrightChromium(),
  ].filter(Boolean);
  for (const c of candidates) {
    try { if (fs.existsSync(c)) return c; } catch { /* ignore */ }
  }
  throw new Error('No Chrome/Chromium found. Set CHROME_PATH to a browser executable.');
}

export const CHROME_ARGS = [
  '--no-sandbox',
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist',
  '--autoplay-policy=no-user-gesture-required',
];

export async function launchBrowser(extraArgs = []) {
  return chromium.launch({
    executablePath: resolveChrome(),
    headless: true,
    args: [...CHROME_ARGS, ...extraArgs],
  });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

// Boot game/server.mjs on an ephemeral port and wait until it answers.
export async function startServer() {
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(ROOT, 'game/server.mjs')], {
    env: { ...process.env, PORT: String(port), HOST: '127.0.0.1', NO_OPEN: '1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  child.stdout.on('data', (d) => { output += d; });
  child.stderr.on('data', (d) => { output += d; });
  const url = `http://127.0.0.1:${port}/`;
  const deadline = Date.now() + 8000;
  let ready = false;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error('server exited early:\n' + output);
    try {
      const res = await fetch(url, { method: 'HEAD' });
      if (res.ok) { ready = true; break; }
    } catch { /* not listening yet */ }
    await new Promise((r) => setTimeout(r, 60));
  }
  if (!ready) {
    child.kill();
    throw new Error('server did not become ready:\n' + output);
  }
  return {
    url, port, child,
    stop() {
      try { child.kill(); } catch { /* already gone */ }
    },
  };
}

// Open the game page and optionally start a match without pointer lock.
export async function openGame(browser, url, { width = 800, height = 500, start = true } = {}) {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(String(e));
    console.log('[pageerror]', String(e).slice(0, 800));
  });
  await page.goto(url, { waitUntil: 'load' });
  if (start) await page.evaluate(() => __cs.startNoLock());
  return { page, errors };
}

// Summarise + print a list of { name, pass, detail } results.
export function report(results, errors = []) {
  let pass = 0, fail = 0;
  for (const r of results) {
    if (r.pass) pass++;
    else fail++;
    console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  [' + r.detail + ']' : ''}`);
  }
  console.log(`\n${pass} passed, ${fail} failed; pageErrors=${errors.length}`);
  return { pass, fail, errors: errors.length };
}
