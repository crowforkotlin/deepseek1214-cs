// ---------------------------------------------------------------------------
// Boot, renderer, input, camera, pointer lock, main loop and debug hooks.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { WEAPONS, GRENADES, GRENADE_ORDER } from './config.js';
import * as Map from './map.js';
import { createTextures } from './textures.js';
import { buildWorld } from './world.js';
import { Effects } from './effects.js';
import { AudioSys } from './audio.js';
import { ViewModel } from './viewmodel.js';
import { Game } from './game.js';
import { HUD } from './hud.js';

const canvas = document.getElementById('gl');
const appEl = document.getElementById('app');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.autoClear = false;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xd09a78, 0.0052);
const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.04, 700);
camera.rotation.order = 'YXZ';
scene.add(camera);

const tex = createTextures();
const world = buildWorld(scene, renderer, tex);
const effects = new Effects(scene, tex);
const audio = new AudioSys();
const viewmodel = new ViewModel(tex);
const game = new Game({ scene, world, effects, audio, viewmodel, tex });
const hud = new HUD(game, world);
game.hud = hud;

// ------------------------------------------------------------------ state
let started = false;
let paused = false;
let pointerLocked = false;
let noPointerLock = false;
let hadLock = false;
let debugTimeScale = 1;
let last = performance.now() / 1000;
let menuTime = 0;
let cameraBob = 0;
const keys = Object.create(null);
let useHeld = false;
// Keys the game consumes. While fullscreen these are handed to the Keyboard
// Lock API so browser shortcuts such as Ctrl+W / Ctrl+R / Ctrl+1-7 are
// delivered to the game instead of closing or reloading the tab.
const GAME_KEY_CODES = [
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyC', 'KeyR', 'KeyE', 'KeyQ', 'KeyB', 'KeyM', 'KeyZ',
  'ShiftLeft', 'ShiftRight', 'Space', 'Tab', 'Enter', 'NumpadEnter', 'ArrowLeft', 'ArrowRight',
  'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7',
];
const GAME_KEY_SET = new Set(GAME_KEY_CODES);

// ------------------------------------------------------------------ input helpers
function clearInputs() {
  for (const k in keys) keys[k] = false;
  useHeld = false;
  const inp = game.player.input;
  if (inp) {
    inp.forward = inp.back = inp.left = inp.right = inp.walk = inp.crouch = inp.use = inp.jump = false;
  }
  game.player.fireHeld = false;
}
function syncMovementInput() {
  const p = game.player; const inp = p.input;
  if (!inp) return;
  inp.forward = !!keys.KeyW;
  inp.back = !!keys.KeyS;
  inp.left = !!keys.KeyA;
  inp.right = !!keys.KeyD;
  inp.walk = !!(keys.ShiftLeft || keys.ShiftRight);
  inp.crouch = !!(keys.KeyC || keys.ControlLeft || keys.ControlRight);
  inp.use = useHeld && (game.phase === 'live' || game.phase === 'planted');
}

// ------------------------------------------------------------------ fullscreen + keyboard lock
// A normal page cannot cancel browser-reserved shortcuts like Ctrl+W (close
// tab) or Ctrl+R (reload). Entering JS fullscreen lets the Keyboard Lock API
// capture the game's keys (including any Ctrl/Alt/Meta combination), so the
// browser cannot close the tab mid-match and the game gets the key events.
let keyboardLockWanted = false;
let keyboardLocked = false;
let keyboardLockPending = false;
let keyboardLockGen = 0;
function isFullscreen() {
  return !!(document.fullscreenElement || document.webkitFullscreenElement);
}
function lockGameKeys() {
  if (!keyboardLockWanted || keyboardLocked || keyboardLockPending || !isFullscreen()) return;
  const kb = navigator.keyboard;
  if (!kb || typeof kb.lock !== 'function') return;
  const gen = ++keyboardLockGen;
  keyboardLockPending = true;
  try {
    const res = kb.lock(GAME_KEY_CODES);
    if (res && typeof res.then === 'function') {
      res.then(() => {
        if (gen !== keyboardLockGen) return;
        keyboardLocked = true; keyboardLockPending = false;
      }).catch(() => {
        if (gen !== keyboardLockGen) return;
        keyboardLockPending = false;
      });
    } else { keyboardLocked = true; keyboardLockPending = false; }
  } catch (e) { keyboardLockPending = false; }
}
function requestGameDisplay() {
  keyboardLockWanted = true;
  if (isFullscreen()) { lockGameKeys(); return; }
  const el = document.documentElement;
  try {
    const res = el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : null;
    if (res && typeof res.then === 'function') res.then(() => { lockGameKeys(); }).catch(() => {});
  } catch (e) { /* fullscreen unavailable: keep playing windowed */ }
}
function pauseGame() {
  if (paused) return;
  paused = true; clearInputs(); hud.setScoreboardVisible(false); hud.showPause(true);
  appEl.classList.add('paused');
  if (document.pointerLockElement) { try { document.exitPointerLock(); } catch (e) { /* ignore */ } }
}
document.addEventListener('fullscreenchange', () => {
  if (isFullscreen()) { lockGameKeys(); return; }
  // Leaving fullscreen releases the keyboard lock; pause so the player can
  // resume (which re-enters fullscreen) instead of playing unprotected.
  keyboardLockGen++; keyboardLocked = false; keyboardLockPending = false;
  if (started && !paused && game.phase !== 'matchEnd' && game.phase !== 'menu') pauseGame();
});

// ------------------------------------------------------------------ pointer lock
function lockFailed() {
  if (!pointerLocked) {
    noPointerLock = true;
    paused = false;
    hud.showPause(false);
    appEl.classList.remove('paused');
  }
}
function requestLock() {
  if (noPointerLock) { paused = false; hud.showPause(false); return; }
  try {
    const res = canvas.requestPointerLock();
    if (res && typeof res.catch === 'function') res.catch(lockFailed);
  } catch (e) { lockFailed(); }
}
document.addEventListener('pointerlockchange', () => {
  pointerLocked = (document.pointerLockElement === canvas);
  if (pointerLocked) {
    hadLock = true; paused = false; hud.showPause(false);
    appEl.classList.remove('paused');
  } else if (started && hadLock && game.phase !== 'matchEnd') {
    pauseGame();
  }
});
document.addEventListener('pointerlockerror', lockFailed);

// ------------------------------------------------------------------ start / restart / pause
function startGame({ lock = true } = {}) {
  audio.init();
  audio.resume();
  started = true; paused = false;
  if (!lock) noPointerLock = true;
  game.startMatch();
  hud.onStarted();
  appEl.classList.add('playing');
  appEl.classList.remove('paused');
  last = performance.now() / 1000;
  if (lock) { requestLock(); requestGameDisplay(); }
}
function restartMatch() {
  audio.init(); audio.resume();
  game.startMatch();
  hud.onStarted();
  paused = false; appEl.classList.remove('paused');
  hud.showPause(false);
  last = performance.now() / 1000;
  if (!noPointerLock) { requestLock(); requestGameDisplay(); }
}
document.getElementById('btn-start').addEventListener('click', (e) => { e.stopPropagation(); startGame(); });
document.getElementById('btn-restart').addEventListener('click', (e) => { e.stopPropagation(); restartMatch(); });
document.getElementById('pause-overlay').addEventListener('click', () => {
  if (!paused) return;
  if (noPointerLock) { paused = false; hud.showPause(false); appEl.classList.remove('paused'); }
  // Pointer lock must be requested before fullscreen: requestFullscreen()
  // consumes the transient user activation that requestPointerLock() needs.
  else { requestLock(); requestGameDisplay(); }
});

// ------------------------------------------------------------------ keyboard
window.addEventListener('keydown', (e) => {
  if (e.code === 'Tab') e.preventDefault();
  if (!started) {
    if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); startGame(); }
    return;
  }
  // Never let Ctrl / Meta + a game key (Ctrl+W closes the tab, Ctrl+R
  // reloads, Ctrl+1-7 switches tabs) trigger a browser shortcut during a
  // match. The key still reaches the game so Ctrl-crouch + W/A/S/D/R/... works.
  if ((e.ctrlKey || e.metaKey) && GAME_KEY_SET.has(e.code)) e.preventDefault();
  if (paused) return;
  if (game.phase === 'matchEnd') {
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); restartMatch(); }
    return;
  }
  if (e.repeat) return;
  keys[e.code] = true;
  const p = game.player;

  if (game.buyMenuOpen) {
    if (e.code === 'KeyB') { game.closeBuyMenu(); }
    else if (e.code === 'KeyQ' || e.code === 'ArrowLeft') { game.buyMenuMove(-1); }
    else if (e.code === 'KeyE' || e.code === 'ArrowRight' || e.code === 'Tab') { game.buyMenuMove(1); }
    else if (/^Digit[1-9]$/.test(e.code)) { game.buyMenuSelect(parseInt(e.code.slice(5), 10)); }
    else if (e.code === 'KeyZ') { game.refundLastBuy(); }
    else if (e.code === 'Escape') { game.closeBuyMenu(); }
    e.preventDefault();
    return;
  }

  if (e.code === 'Tab') {
    // Hold Tab to show the live tactical scoreboard.
    if (game.phase === 'live' || game.phase === 'planted' || game.phase === 'buy') hud.setScoreboardVisible(true);
    return;
  }
  if (e.code === 'KeyB') { if (game.phase === 'buy') game.toggleBuyMenu(); e.preventDefault(); return; }
  if (e.code === 'KeyM') { audio.setMuted(!audio.muted); return; }
  if (e.code === 'KeyR') { if (game.canPlayerAct()) game.startPlayerReload(); return; }
  if (e.code === 'KeyE') {
    if (game.phase === 'roundEnd') { game.skipRoundEnd(); return; }
    if (p.alive && (game.phase === 'live' || game.phase === 'planted')) {
      useHeld = true;
      if (p.input) p.input.use = true;
    }
    return;
  }
  if (game.phase === 'roundEnd') {
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); game.skipRoundEnd(); }
    return;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    if (p.alive) p.input.jump = true;
    return;
  }
  if (/^Digit[1-7]$/.test(e.code)) {
    const n = parseInt(e.code.slice(5), 10);
    if (n === 1) game.onKeySlot('primary');
    else if (n === 2) game.onKeySlot('pistol');
    else if (n === 3) game.onKeySlot('knife');
    else game.onKeySlot('grenade', GRENADE_ORDER[n - 4]);
  }
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (e.code === 'Tab') hud.setScoreboardVisible(false);
  if (e.code === 'KeyE') {
    useHeld = false;
    const inp = game.player.input;
    if (inp) inp.use = false;
  }
});

// ------------------------------------------------------------------ mouse
window.addEventListener('mousemove', (e) => {
  if (!started || paused || !pointerLocked) return;
  if (game.phase === 'matchEnd' || game.phase === 'menu') return;
  const p = game.player;
  const sens = 0.0021 * (camera.fov / 68);
  p.yaw -= e.movementX * sens;
  p.pitch -= e.movementY * sens;
  if (p.pitch > 1.45) p.pitch = 1.45;
  if (p.pitch < -1.45) p.pitch = -1.45;
  viewmodel.addLookDelta(e.movementX, e.movementY);
});
window.addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('mousedown', (e) => {
  if (!started || paused) return;
  if (e.target && e.target.closest && e.target.closest('button')) return;
  if (game.phase === 'menu' || game.phase === 'matchEnd') return;
  if (game.buyMenuOpen) return;
  if (!pointerLocked && !noPointerLock) return;
  const p = game.player;
  if (e.button === 0) {
    if (game.phase === 'roundEnd') { game.skipRoundEnd(); return; }
    if (!p.alive) { game.cycleSpectate(); return; }
    game.onFireDown();
  } else if (e.button === 2) {
    if (p.alive) game.togglePlayerScope();
  }
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 0) game.onFireUp();
});
window.addEventListener('blur', () => {
  clearInputs();
  hud.setScoreboardVisible(false);
});

// ------------------------------------------------------------------ resize
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  viewmodel.resize(w / h);
}
window.addEventListener('resize', onResize);
onResize();

// ------------------------------------------------------------------ camera
function isScopedView(p) {
  return !!(p.alive && p.scoped && (game.phase === 'live' || game.phase === 'planted') && !game.buyMenuOpen
    && p.activeSlot === 'primary' && p.primary && WEAPONS[p.primary].scope && p.equipTimer <= 0);
}

function updateMenuCamera(dt) {
  menuTime += dt;
  // Slow push-in toward the warm warehouse mouth, framed by the brick passage.
  const drift = Math.sin(menuTime * 0.11);
  const x = 36.1 + drift * 0.9;
  const y = 2.15 + Math.sin(menuTime * 0.17) * 0.1;
  const z = 43.7 - Math.sin(menuTime * 0.07) * 0.55;
  camera.position.set(x, y, z);
  camera.lookAt(36 + drift * 1.3, 1.45, 27.0);
  camera.fov = 64;
  camera.updateProjectionMatrix();
}

function updateCamera(dt) {
  const p = game.player;
  if (game.phase === 'menu') { updateMenuCamera(dt); return; }
  if (p.alive) {
    const moving = p.onGround && p.speed > 1.2;
    if (moving) cameraBob += dt * (5.0 + p.speed * 1.3);
    const moveAmt = moving ? Math.min(1, p.speed / 5) : 0;
    const bobY = Math.sin(cameraBob * 2) * 0.016 * moveAmt;
    const bobRoll = Math.sin(cameraBob) * 0.0028 * moveAmt;
    const sh = p.shake || 0;
    camera.position.set(
      p.x + (Math.random() - 0.5) * sh * 0.05,
      p.jumpY + p.eyeHeight + bobY + (Math.random() - 0.5) * sh * 0.06,
      p.z + (Math.random() - 0.5) * sh * 0.04
    );
    camera.rotation.set(
      p.pitch + (Math.random() - 0.5) * sh * 0.028,
      p.yaw + (Math.random() - 0.5) * sh * 0.028,
      bobRoll + (Math.random() - 0.5) * sh * 0.035,
      'YXZ'
    );
    const scoped = isScopedView(p);
    const targetFov = scoped ? (WEAPONS[p.primary].scopeFov || 30) : 68;
    camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 15);
    if (Math.abs(camera.fov - targetFov) < 0.02) camera.fov = targetFov;
    camera.updateProjectionMatrix();
  } else {
    const spec = p.spectateTarget;
    if (spec && spec.alive && (game.phase === 'live' || game.phase === 'planted' || game.phase === 'roundEnd')) {
      const yaw = spec.yaw, pitch = spec.pitch;
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      const sideX = Math.cos(yaw) * 0.95, sideZ = -Math.sin(yaw) * 0.95;
      const tx = spec.x, ty = 1.45, tz = spec.z;
      let bestT = 2.0;
      for (let t = 4.5; t >= 1.8; t -= 0.25) {
        const cx = tx - fx * t + sideX, cz = tz - fz * t + sideZ, cy = 2.55 + t * 0.09;
        const dx = cx - tx, dy = cy - (ty + 0.15), dz = cz - tz;
        const dl = Math.hypot(dx, dy, dz) || 1;
        const hit = Map.raycastWorld(tx, ty + 0.15, tz, dx / dl, dy / dl, dz / dl, dl);
        if (!hit.hit || hit.t > dl - 0.25) { bestT = t; break; }
        bestT = Math.max(1.8, t - 0.35);
      }
      let camX = tx - fx * bestT + sideX, camZ = tz - fz * bestT + sideZ;
      let camY = 2.5 + bestT * 0.1;
      if (Map.collidesCircle(camX, camZ, 0.32)) {
        camX = tx - fx * 1.5; camZ = tz - fz * 1.5; camY = 2.1;
      }
      camera.position.set(camX, camY, camZ);
      const cp = Math.cos(pitch) * 0.75;
      camera.lookAt(tx + (-Math.sin(yaw)) * 7 + sideX * 0.4, 1.3 + Math.sin(pitch) * 7, tz + (-Math.cos(yaw)) * 7 + sideZ * 0.4);
      camera.fov += (62 - camera.fov) * Math.min(1, dt * 6);
      camera.updateProjectionMatrix();
    } else {
      const t = game.time;
      camera.position.set(p.x + Math.sin(t * 0.15) * 1.2, 3.6, p.z + Math.cos(t * 0.15) * 1.2);
      const lx = game.bomb.planted ? game.bomb.x : 36;
      const lz = game.bomb.planted ? game.bomb.z : 28;
      camera.lookAt(lx, 1.0, lz);
      camera.fov = 62; camera.updateProjectionMatrix();
    }
  }
}

// ------------------------------------------------------------------ main loop
let perfTime = 0, perfFrames = 0;
function frame(nowMs) {
  requestAnimationFrame(frame);
  const now = nowMs / 1000;
  const rawDt = now - last;
  let dt = rawDt;
  last = now;
  if (!(dt > 0)) dt = 0.001;
  if (dt > 0.05) dt = 0.05;

  // Adaptive resolution: if the machine cannot hold ~46+ FPS, step the
  // internal render scale down (never below 0.8x) so the game stays fluid.
  if (!paused && rawDt > 0 && rawDt < 1.5) {
    perfTime += rawDt; perfFrames++;
    if (perfTime >= 1.5) {
      const fps = perfFrames / perfTime;
      if (fps < 56 && renderer.getPixelRatio() > 0.63) {
        renderer.setPixelRatio(Math.max(0.62, renderer.getPixelRatio() * 0.84));
        renderer.setSize(window.innerWidth, window.innerHeight);
      }
      perfTime = 0; perfFrames = 0;
    }
  } else { perfTime = 0; perfFrames = 0; }

  if (started && !paused) {
    syncMovementInput();
    let remain = dt * debugTimeScale;
    let steps = 0;
    while (remain > 1e-4 && steps < 40) {
      const st = Math.min(remain, 1 / 50);
      game.update(st);
      remain -= st; steps++;
      if (game.phase === 'matchEnd' || game.phase === 'menu') break;
    }
  }

  if (!paused) world.update(dt);
  updateCamera(dt);

  const p = game.player;
  if (started) {
    const scoped = isScopedView(p) || !p.alive;
    viewmodel.update(dt, {
      scoped,
      speed: p.alive ? p.speed : 0,
      onGround: p.onGround,
    });
  } else {
    viewmodel.update(dt, { scoped: true, speed: 0, onGround: true });
  }

  const pointScale = renderer.domElement.height / (2 * Math.tan((camera.fov * Math.PI / 180) / 2));
  if (!paused) effects.update(dt, pointScale);

  if (started) hud.update(dt);

  renderer.clear(true, true, true);
  renderer.render(scene, camera);
  const showVM = started && p.alive && game.phase !== 'menu' && game.phase !== 'matchEnd' && !isScopedView(p);
  if (showVM) viewmodel.render(renderer);
}

// The sun shadow map covers only static level geometry, so render it once.
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;

// Place showcase agents, then start the loop.
requestAnimationFrame((t) => { last = t / 1000; frame(t); });

// ------------------------------------------------------------------ debug hooks
window.__cs = {
  game, hud, world, effects, viewmodel, camera, renderer, Map, WEAPONS, GRENADES, THREE,
  get started() { return started; },
  get paused() { return paused; },
  get pointerLocked() { return pointerLocked; },
  get fullscreen() { return isFullscreen(); },
  get keyboardLocked() { return keyboardLocked; },
  startNoLock() { startGame({ lock: false }); },
  restart() { restartMatch(); },
  setPaused(v) { paused = !!v; hud.showPause(!!v); appEl.classList.toggle('paused', !!v); },
  setTimeScale(s) { debugTimeScale = s; },
  simulate(seconds, step = 1 / 45) {
    let t = 0;
    while (t < seconds - 1e-9) {
      game.update(step); t += step;
      if (game.phase === 'menu' || game.phase === 'matchEnd') break;
    }
    return this.state();
  },
  skipBuy() { if (game.phase === 'buy') game.timer = 0.001; },
  teleport(x, z, yaw = game.player.yaw, pitch = 0) {
    const p = game.player; p.x = x; p.z = z; p.yaw = yaw; p.pitch = pitch;
  },
  lookAt(x, y, z) {
    const p = game.player; const eyeY = p.jumpY + p.eyeHeight;
    const dx = x - p.x, dz = z - p.z;
    p.yaw = Math.atan2(-dx, -dz);
    p.pitch = Math.atan2(y - eyeY, Math.hypot(dx, dz));
  },
  startRound: () => game.startRound(),
  setSeed(seed) { return game.setSeed(seed); },
  setDifficulty(id) { return game.setDifficulty(id); },
  state() {
    const g = game, p = g.player;
    return {
      phase: g.phase, started, paused, round: g.roundNumber, blueSide: g.blueSide,
      scores: { ...g.scores }, timer: Math.round(g.timer * 100) / 100,
      buyMenuOpen: g.buyMenuOpen, money: p.money, hp: p.hp, armor: p.armor, alive: p.alive,
      primary: p.primary, pistol: p.pistol, nades: { ...p.nades }, kit: p.kit,
      difficulty: g.difficulty, seed: g.seed,
      aliveBlue: g.aliveCount('blue'), aliveRed: g.aliveCount('red'),
      bomb: { planted: g.bomb.planted, site: g.bomb.site, timer: g.bomb.timer, defuseProgress: g.bomb.defuseProgress, defuserId: g.bomb.defuserId },
      bots: g.bots.map(b => ({ id: b.id, name: b.name, team: b.team, alive: b.alive, hp: b.hp, money: b.money, x: b.x, z: b.z, primary: b.primary, kit: b.kit, state: b.ai ? b.ai.state : null, goal: b.ai ? b.ai.goal : null })),
    };
  },
};
