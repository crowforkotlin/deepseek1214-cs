// ---------------------------------------------------------------------------
// Core match simulation: rounds, economy, buying, shooting, bomb, grenades,
// player movement/weapon handling and win conditions.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import {
  WEAPONS, GRENADES, GRENADE_ORDER, EQUIPMENT, ECONOMY, TEAMS, BUY_CATEGORIES,
  BOT_NAMES, PLAYER_NAME, BUY_TIME, ROUND_TIME, BOMB_TIME, PLANT_TIME,
  DEFUSE_TIME, DEFUSE_KIT_TIME, SCORE_TO_WIN, HALF_ROUNDS, MAX_HP,
  EYE_HEIGHT, CROUCH_EYE_HEIGHT, CHAR_RADIUS, DIFFICULTY, otherSide, otherTeam,
  fmtMoney, DEFUSE_RANGE, MULTIKILL_WINDOW, MULTIKILL_LABELS, ACE_KILLS,
  difficultyPreset, DIFFICULTY_PRESETS,
} from './config.js';
import * as Map from './map.js';
import * as Bots from './bots.js';
import { CharacterModel } from './characters.js';
import { installSeededRandom } from './rng.js';
import {
  chainLength, pruneKillTimes, pickMvp, impactScore, kdRatio, accuracyPct, isClutch,
} from './scoring.js';

const SOUND_KEY = {
  p9: 'pistol', deagle: 'deagle', viper: 'smg', vandal: 'vandal', ranger: 'ranger',
  longbow: 'sniper', breacher: 'shotgun', knife: 'knife',
};

// ---------------------------------------------------------------------------
// Small math helpers
// ---------------------------------------------------------------------------
function spreadDir(dir, spread) {
  if (!(spread > 0)) return { x: dir.x, y: dir.y, z: dir.z };
  let ux = 0, uy = 1, uz = 0;
  if (Math.abs(dir.y) > 0.97) { ux = 1; uy = 0; }
  // right = normalize(cross(dir, up))
  let rx = dir.y * uz - dir.z * uy;
  let ry = dir.z * ux - dir.x * uz;
  let rz = dir.x * uy - dir.y * ux;
  const rl = Math.hypot(rx, ry, rz) || 1;
  rx /= rl; ry /= rl; rz /= rl;
  // up2 = cross(right, dir)
  const ux2 = ry * dir.z - rz * dir.y;
  const uy2 = rz * dir.x - rx * dir.z;
  const uz2 = rx * dir.y - ry * dir.x;
  const a = Math.random() * Math.PI * 2;
  const r = Math.sqrt(Math.random()) * Math.tan(Math.min(spread, 1.2));
  const ca = Math.cos(a) * r, sa = Math.sin(a) * r;
  const x = dir.x + rx * ca + ux2 * sa;
  const y = dir.y + ry * ca + uy2 * sa;
  const z = dir.z + rz * ca + uz2 * sa;
  const l = Math.hypot(x, y, z) || 1;
  return { x: x / l, y: y / l, z: z / l };
}

function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const mx = ox - cx, my = oy - cy, mz = oz - cz;
  const b = mx * dx + my * dy + mz * dz;
  const c = mx * mx + my * my + mz * mz - r * r;
  if (c > 0 && b > 0) return -1;
  const disc = b * b - c;
  if (disc < 0) return -1;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : -1;
}

function rayAABB(ox, oy, oz, dx, dy, dz, minx, miny, minz, maxx, maxy, maxz) {
  let tmin = 0, tmax = Infinity;
  const axes = [[ox, dx, minx, maxx], [oy, dy, miny, maxy], [oz, dz, minz, maxz]];
  for (const [o, d, mn, mx] of axes) {
    if (Math.abs(d) < 1e-8) {
      if (o < mn || o > mx) return -1;
    } else {
      let t1 = (mn - o) / d, t2 = (mx - o) / d;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
  }
  return tmin;
}

// Ray against a character: head sphere + torso box. Returns nearest hit.
export function raycastCharacter(agent, ox, oy, oz, dx, dy, dz, maxDist) {
  const feet = agent.isPlayer ? (agent.jumpY || 0) : 0;
  const eye = agent.isPlayer ? agent.eyeHeight : 1.5;
  const headY = feet + eye + 0.06;
  const headR = 0.21;
  let bestT = maxDist + 1, isHead = false;
  const th = raySphere(ox, oy, oz, dx, dy, dz, agent.x, headY, agent.z, headR);
  if (th >= 0 && th < bestT) { bestT = th; isHead = true; }
  const top = feet + (agent.isPlayer ? Math.max(0.95, eye - 0.12) : 1.42);
  const tb = rayAABB(ox, oy, oz, dx, dy, dz, agent.x - 0.36, feet, agent.z - 0.36, agent.x + 0.36, top, agent.z + 0.36);
  if (tb >= 0 && tb < bestT) { bestT = tb; isHead = false; }
  if (bestT > maxDist) return null;
  return {
    dist: bestT, isHead,
    point: { x: ox + dx * bestT, y: oy + dy * bestT, z: oz + dz * bestT },
  };
}

// ---------------------------------------------------------------------------
// Grenade meshes (pooled geometry, per-type materials)
// ---------------------------------------------------------------------------
// Three.js geometry/material constructors draw UUIDs from Math.random(). All
// pooled grenade resources are built once here at module load (before any
// seeded match can start), so a seeded match never consumes RNG values on a
// first-use lazy creation and replays stay identical across sessions.
let _nadeCache = (() => {
  const cache = { sphere: new THREE.SphereGeometry(0.085, 12, 9), cyl: new THREE.CylinderGeometry(0.07, 0.07, 0.22, 10),
    band: new THREE.CylinderGeometry(0.09, 0.09, 0.038, 12, 1, true), cap: new THREE.CylinderGeometry(0.03, 0.03, 0.055, 8),
    mats: {} };
  for (const [id, cfg] of Object.entries(GRENADES)) {
    cache.mats[id] = {
      body: new THREE.MeshStandardMaterial({ color: cfg.color, roughness: 0.5, metalness: 0.35 }),
      band: new THREE.MeshStandardMaterial({ color: cfg.band, roughness: 0.4, metalness: 0.2, emissive: cfg.band, emissiveIntensity: 0.4 }),
      cap: new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.35, metalness: 0.7 }),
    };
  }
  return cache;
})();
function nadeRes() { return _nadeCache; }
function makeGrenadeMesh(type) {
  const R = _nadeCache;
  const m = R.mats[type] || R.mats.he;
  const g = new THREE.Group();
  if (type === 'molotov') {
    const body = new THREE.Mesh(R.cyl, m.body); body.castShadow = true; g.add(body);
    const band = new THREE.Mesh(R.band, m.band); band.scale.set(0.9, 1.0, 0.9); g.add(band);
    const cap = new THREE.Mesh(R.cap, m.cap); cap.position.y = 0.13; g.add(cap);
  } else {
    const body = new THREE.Mesh(R.sphere, m.body); body.castShadow = true; g.add(body);
    const band = new THREE.Mesh(R.band, m.band); g.add(band);
    const cap = new THREE.Mesh(R.cap, m.cap); cap.position.y = 0.105; g.add(cap);
  }
  return g;
}

// ---------------------------------------------------------------------------
// Game
// ---------------------------------------------------------------------------
export class Game {
  constructor({ scene, world, effects, audio, viewmodel, tex }) {
    this.scene = scene; this.world = world; this.effects = effects;
    this.audio = audio; this.viewmodel = viewmodel; this.tex = tex;
    this.hud = null;

    this.phase = 'menu';
    this.time = 0;
    this.roundNumber = 1;
    this.scores = { blue: 0, red: 0 };
    this.blueSide = 'attack';
    this.lossStreak = { blue: 0, red: 0 };
    this.halfSwapFlag = false;
    this.timer = 0; this.buyElapsed = 0;
    this.roundEndTimer = 0;
    this.roundEndInfo = null;
    this.lastRoundSummary = null;
    this.matchEndInfo = null;
    this.timeScale = 1;

    // Difficulty preset (bot skill scaling) and deterministic seed.
    this.difficulty = 'veteran';
    this._seedHandle = null;
    this.seed = null;
    this.roundHistory = [];
    // Per-round player achievement trackers (multi-kills / clutch / ace).
    this._roundTrack = this._blankRoundTrack();

    this.allAgents = [];
    this.agentById = {};
    this.bots = [];
    this.grenades = [];
    this.activeSmokes = [];
    this.activeFires = [];

    this.bomb = this._blankBomb();
    this.buyMenuOpen = false;
    this.buyCategory = 2; // rifles
    this.buyNotice = null;
    // Buy-phase lock: buying is only allowed while the barriers are up.
    // Once the live phase starts, or the round ends, purchases are refused.
    this.buyPhaseEnded = false;

    this._createAgents();
    this.initForMenu();
  }

  _blankRoundTrack() {
    return {
      multiBest: 0,         // best multi-kill chain by the player this round
      playerKills: 0,       // kills by the player this round
      playerDeaths: 0,      // deaths of the player this round
      playerDamage: 0,      // damage dealt by the player this round
      playerHeadshots: 0,
      playerShots: 0,
      playerHits: 0,
    };
  }

  // ---------------------------------------------------------------- difficulty / seed
  setDifficulty(id) {
    this.difficulty = DIFFICULTY_PRESETS[id] ? id : 'veteran';
    for (const b of this.bots) this._applyDifficultyToBot(b);
    return this.getDifficulty();
  }
  getDifficulty() { return difficultyPreset(this.difficulty); }

  // Deterministic random stream for the whole match. Pass null/undefined to
  // return to Math.random. Returns the active seed (or null).
  setSeed(seed) {
    if (this._seedHandle) { this._seedHandle.restore(); this._seedHandle = null; }
    if (seed === null || seed === undefined || seed === '') {
      this.seed = null;
      return null;
    }
    this._seedHandle = installSeededRandom(seed);
    this.seed = this._seedHandle.seed;
    return this.seed;
  }

  _blankBomb() {
    return {
      planted: false, x: 0, z: 0, site: null, timer: 0, beepTimer: 0, ledOn: false, ledTimer: 0,
      defuseProgress: 0, defuseTotal: DEFUSE_TIME, defuserId: null, defuserName: null,
      planterName: null, planterTeam: null, planterId: null, exploded: false, defused: false, plantedAt: 0,
    };
  }

  _blankStats() {
    return {
      kills: 0, deaths: 0, headshots: 0, damageDealt: 0, damageTaken: 0,
      shotsFired: 0, shotsHit: 0, plants: 0, defuses: 0, roundWins: 0, roundLosses: 0,
      firstBloods: 0, clutches: 0, aces: 0, multiKills: 0, mvps: 0,
      moneyEarned: 0, killsByWeapon: {},
    };
  }

  _baseAgent() {
    return {
      alive: true, hp: MAX_HP, armor: 0, kit: false, money: ECONOMY.START_MONEY,
      primary: null, pistol: 'p9', nades: { he: 0, flash: 0, smoke: 0, molotov: 0 },
      ammo: { primary: null, pistol: { mag: WEAPONS.p9.mag, reserve: WEAPONS.p9.reserve } },
      kills: 0, deaths: 0, roundKills: 0, roundKillReward: 0, roundIncomeSummary: [], roundIncomeTotal: 0,
      roundKillsLog: [], x: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vz: 0,
      stats: this._blankStats(),
    };
  }

  // Per-bot personality values derived from the active RNG stream so seeded
  // matches are reproducible. Called at creation and at every match start.
  _rollBotPersonality(b, isAlly, idx, team) {
    b.seed = Math.random() * 10;
    b.reactionMul = isAlly ? (0.82 + Math.random() * 0.18) : (1.05 + Math.random() * 0.25);
    b.aimErrMul = isAlly ? (0.85 + Math.random() * 0.15) : (1.08 + Math.random() * 0.18);
    b.turnRate = DIFFICULTY.turnRateMin + Math.random() * (DIFFICULTY.turnRateMax - DIFFICULTY.turnRateMin);
    b.aimHeightBias = -0.1 + Math.random() * 0.2;
  }

  _createAgents() {
    const p = Object.assign(this._baseAgent(), { id: 'player', name: PLAYER_NAME, team: 'blue', isPlayer: true });
    p.vx = 0; p.vz = 0;
    this.player = p;
    this.allAgents.push(p); this.agentById[p.id] = p;

    const mkBot = (id, name, team, idx, isAlly) => {
      const b = Object.assign(this._baseAgent(), {
        id, name, team, isPlayer: false,
        seed: Math.random() * 10,
        // Ally bots are slightly steadier; enemy bots take a little longer to
        // react and wobble more, giving a new player room to win fights.
        reactionMul: isAlly ? (0.82 + Math.random() * 0.18) : (1.05 + Math.random() * 0.25),
        aimErrMul: isAlly ? (0.85 + Math.random() * 0.15) : (1.08 + Math.random() * 0.18),
        turnRate: DIFFICULTY.turnRateMin + Math.random() * (DIFFICULTY.turnRateMax - DIFFICULTY.turnRateMin),
        aimHeightBias: -0.1 + Math.random() * 0.2,
        prefSniper: false, prefShotgun: false,
        model: null, ai: null, speed: 0, pitch: 0, lastShotTime: -99,
      });
      this._rollBotPersonality(b, isAlly, idx, team);
      b.model = new CharacterModel(this.scene, { team, weaponId: 'p9', name: isAlly ? name : '', skin: idx + (team === 'red' ? 2 : 0), isAlly });
      this.bots.push(b); this.allAgents.push(b); this.agentById[b.id] = b;
      return b;
    };
    BOT_NAMES.blue.forEach((name, i) => {
      const b = mkBot('b' + i, name, 'blue', i, true);
      b.prefSniper = i === 1; b.prefShotgun = i === 3;
    });
    BOT_NAMES.red.forEach((name, i) => {
      const b = mkBot('r' + i, name, 'red', i, false);
      b.prefSniper = i === 2; b.prefShotgun = i === 0;
    });
  }

  // ---------------------------------------------------------------- helpers
  sideOf(team) { return team === 'blue' ? this.blueSide : otherSide(this.blueSide); }
  attackingTeam() { return this.blueSide === 'attack' ? 'blue' : 'red'; }
  defendingTeam() { return otherTeam(this.attackingTeam()); }
  getAgent(id) { return this.agentById[id] || null; }
  syncBotModelWeapon(bot) { Bots.syncBotModelWeapon(bot); }
  aliveCount(team) { let n = 0; for (const a of this.allAgents) if (a.team === team && a.alive) n++; return n; }
  aliveAgents(team) { return this.allAgents.filter(a => a.team === team && a.alive); }
  isPointInFire(x, z) {
    for (const f of this.activeFires) if (Math.hypot(x - f.x, z - f.z) < f.radius + 0.35) return true;
    return false;
  }
  panVol(x, z) {
    const p = this.player;
    const dx = x - p.x, dz = z - p.z;
    const dist = Math.hypot(dx, dz);
    const rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    const pan = Math.max(-1, Math.min(1, (dx * rx + dz * rz) / (dist + 3)));
    const vol = Math.max(0.05, 1 / (1 + (dist / 18) * (dist / 18)));
    return { pan, vol, dist };
  }

  // ---------------------------------------------------------------- lifecycle
  initForMenu() {
    this.phase = 'menu';
    this.blueSide = 'attack';
    this.buyPhaseEnded = false;
    this.effects.reset();
    this.world.setBarriersVisible(false);
    this.world.bomb.visible = false;
    this.buyMenuOpen = false;
    const aSpawn = Map.SPAWN_POINTS.attack, dSpawn = Map.SPAWN_POINTS.defend;
    const p = this.player;
    p.alive = true; p.x = aSpawn[0].x; p.z = aSpawn[0].z; p.yaw = 0; p.pitch = 0; p.jumpY = 0; p.eyeHeight = EYE_HEIGHT;
    p.primary = null; p.pistol = 'p9'; p.hp = 100; p.armor = 0; p.activeSlot = 'pistol';
    const blueBots = this.bots.filter(b => b.team === 'blue');
    const redBots = this.bots.filter(b => b.team === 'red');
    blueBots.forEach((b, i) => {
      b.x = aSpawn[i + 1].x; b.z = aSpawn[i + 1].z; b.yaw = 0; b.primary = null; b.pistol = 'p9'; b.alive = true; b.hp = 100;
      b.model.reset(b.x, b.z, 0); b.model.setWeapon('p9');
    });
    redBots.forEach((b, i) => {
      b.x = dSpawn[i].x; b.z = dSpawn[i].z; b.yaw = Math.PI; b.primary = null; b.pistol = 'p9'; b.alive = true; b.hp = 100;
      b.model.reset(b.x, b.z, Math.PI); b.model.setWeapon('p9');
    });
    this.viewmodel.setWeapon('p9', { animate: false });
    this.viewmodel.equipT = 1;
  }

  startMatch(opts = {}) {
    if (opts && opts.seed !== undefined) this.setSeed(opts.seed);
    if (opts && opts.difficulty !== undefined) this.setDifficulty(opts.difficulty);
    this.scores = { blue: 0, red: 0 };
    this.roundNumber = 1;
    this.blueSide = 'attack';
    this.lossStreak = { blue: 0, red: 0 };
    this.halfSwapFlag = false;
    this.lastRoundSummary = null;
    this.matchEndInfo = null;
    this.roundHistory = [];
    this.timer = 0;
    // Reset the match clock so seeded matches are reproducible: several bot
    // decisions mix Math.floor(game.time) into their RNG keys.
    this.time = 0;
    this._roundTrack = this._blankRoundTrack();
    for (const a of this.allAgents) {
      a.money = ECONOMY.START_MONEY; a.kills = 0; a.deaths = 0;
      a.roundKills = 0; a.roundKillReward = 0;
      a.stats = this._blankStats();
    }
    for (const b of this.bots) {
      const isAlly = b.team === 'blue';
      this._rollBotPersonality(b, isAlly, 0, b.team);
      b._baseSkill = { reactionMul: b.reactionMul, aimErrMul: b.aimErrMul, turnRate: b.turnRate };
      this._applyDifficultyToBot(b);
    }
    this.startRound();
  }

  _resetAgentForRound(a) {
    a.alive = true; a.hp = MAX_HP; a.armor = 0; a.kit = false;
    a.primary = null; a.pistol = 'p9';
    a.nades = { he: 0, flash: 0, smoke: 0, molotov: 0 };
    a.ammo = { primary: null, pistol: { mag: WEAPONS.p9.mag, reserve: WEAPONS.p9.reserve } };
    a.roundKills = 0; a.roundKillReward = 0; a.roundIncomeSummary = []; a.roundIncomeTotal = 0;
    a.roundDealt = 0; a.roundShots = 0; a.roundDamage = 0; a.damageTakenThisRound = 0;
    a.roundHeadshots = 0; a.roundHits = 0; a.roundFirstBlood = false;
    a.roundMultikill = 0; a.roundKillTimes = [];
    a.roundDistinctKills = new Set();
    a.defusing = false; a.action = null; a._defuseTick = 0;
    a.roundKillsLog = [];
    a.vx = 0; a.vz = 0; a.pitch = 0;
    a._lastPurchase = null;
  }

  startRound() {
    const p = this.player;
    this.phase = 'buy';
    this.timer = BUY_TIME;
    this.buyElapsed = 0;
    this.roundEndTimer = 0;
    this.roundEndInfo = null;
    this.bomb = this._blankBomb();
    this.clearGrenades();
    this.activeSmokes = [];
    this.activeFires = [];
    this.effects.reset();
    this.world.bomb.visible = false;
    this.world.bombLedMat.color.setHex(0xff2b2b);
    this.world.bombGlowMat.color.setHex(0xff3322);
    this.world.bombGlowMat.opacity = 0;
    this.world.setBarriersVisible(true);
    this.buyMenuOpen = false; this.buyNotice = null;
    this.buyPhaseEnded = false;
    this._firstBloodDone = false;
    this._clutchArmed = false;

    for (const a of this.allAgents) this._resetAgentForRound(a);
    this._roundTrack = this._blankRoundTrack();

    const blueSide = this.blueSide;
    const redSide = otherSide(blueSide);
    const blueSpawn = Map.SPAWN_POINTS[blueSide];
    const redSpawn = Map.SPAWN_POINTS[redSide];
    const blueYaw = Map.SPAWN_BOUNDS[blueSide].yaw;
    const redYaw = Map.SPAWN_BOUNDS[redSide].yaw;

    // player
    p.x = blueSpawn[0].x; p.z = blueSpawn[0].z; p.yaw = blueYaw; p.pitch = 0;
    p.jumpY = 0; p.vy = 0; p.onGround = true; p.eyeHeight = EYE_HEIGHT; p.crouchHeld = false;
    p.speed = 0; p.vx = 0; p.vz = 0; p.fireTimer = 0; p.boltTimer = 0; p.equipTimer = 0;
    p.reloading = false; p.reloadTimer = 0; p.reloadTotal = 0; p.scoped = false;
    p.spreadBloom = 0; p.recoilAccumPitch = 0; p.recoilAccumYaw = 0; p.lastShotTime = -99;
    p.flashAmount = 0; p.flashTimer = 0; p.flashDuration = 1; p.shake = 0; p.hitFlash = 0;
    p.burning = 0; p.activeSlot = 'pistol'; p.activeNade = null; p.grenadeCooldown = 0;
    p.fireHeld = false; p.stepTimer = 0; p.boughtAnything = false; p.spectateTarget = null; p.spectateDelay = 0;
    p.input = { forward: false, back: false, left: false, right: false, walk: false, crouch: false, use: false, jump: false, fireHeld: false };
    this.viewmodel.cancelReload();
    this.viewmodel.setWeapon('p9', { animate: false });
    this.viewmodel.equipT = 1; this.viewmodel.kick = 0; this.viewmodel.kickRot = 0; this.viewmodel.boltT = -1; this.viewmodel.swingT = -1;

    // bots
    const blueBots = this.bots.filter(b => b.team === 'blue');
    const redBots = this.bots.filter(b => b.team === 'red');
    blueBots.forEach((b, i) => {
      const sp = blueSpawn[i + 1];
      b.x = sp.x; b.z = sp.z; b.yaw = blueYaw;
      _resetPerRoundExtras(b);
      Bots.setupRoundAgent(b, this);
      b.model.reset(sp.x, sp.z, blueYaw);
      b.model.setWeapon('p9');
      b.model.setLabelVisible(true);
      b.model.setHp(100);
    });
    redBots.forEach((b, i) => {
      const sp = redSpawn[i];
      b.x = sp.x; b.z = sp.z; b.yaw = redYaw;
      _resetPerRoundExtras(b);
      Bots.setupRoundAgent(b, this);
      b.model.reset(sp.x, sp.z, redYaw);
      b.model.setWeapon('p9');
      b.model.setLabelVisible(false);
    });
    Bots.assignRoundPlan(this);

    const info = {
      roundNumber: this.roundNumber, blueSide: this.blueSide, playerSide: blueSide,
      halfSwap: this.halfSwapFlag, scores: { ...this.scores }, lossStreak: { ...this.lossStreak },
      sideChanged: this.halfSwapFlag,
    };
    this.halfSwapFlag = false;
    this.hud?.onRoundStart(info);
  }

  startLivePhase() {
    if (this.phase !== 'buy') return;
    this.phase = 'live';
    this.timer = ROUND_TIME;
    this.buyMenuOpen = false;
    this.buyPhaseEnded = true;
    this.world.setBarriersVisible(false);
    this.audio.phaseStart();
    this.hud?.onPhaseLive();
  }

  // ---------------------------------------------------------------- buy menu
  toggleBuyMenu() {
    if (this.buyMenuOpen) this.closeBuyMenu();
    else this.openBuyMenu();
  }
  openBuyMenu() {
    if (this.phase !== 'buy' || !this.player.alive) return false;
    this.buyMenuOpen = true; this.buyNotice = null;
    this.audio.uiClick();
    return true;
  }
  closeBuyMenu() {
    if (!this.buyMenuOpen) return;
    this.buyMenuOpen = false; this.buyNotice = null;
    this.audio.uiClick();
  }
  buyMenuMove(dir) {
    const n = BUY_CATEGORIES.length;
    const step = Number.isFinite(dir) ? Math.trunc(dir) : 0;
    this.buyCategory = ((this.buyCategory + step) % n + n) % n;
    this.buyNotice = null;
    this.audio.uiClick();
  }
  buyMenuSelect(num) {
    const n = Number(num);
    if (!Number.isInteger(n) || n < 1) return;
    const cat = BUY_CATEGORIES[this.buyCategory];
    const id = cat.items[n - 1];
    if (!id) return;
    const res = this.buyItem(this.player, id);
    if (!res.ok) {
      this.buyNotice = { text: res.owned ? '已拥有该装备' : (res.reason || '无法购买'), ok: false, t: this.time };
      this.audio.deny();
    }
  }

  canBuy(agent, id) {
    if (!agent || typeof id !== 'string') return { ok: false, reason: '无效请求' };
    const side = this.sideOf(agent.team);
    const wpn = Object.prototype.hasOwnProperty.call(WEAPONS, id) ? WEAPONS[id] : null;
    const eq = Object.prototype.hasOwnProperty.call(EQUIPMENT, id) ? EQUIPMENT[id] : null;
    const gn = Object.prototype.hasOwnProperty.call(GRENADES, id) ? GRENADES[id] : null;
    if (this.phase !== 'buy' || this.buyPhaseEnded) return { ok: false, reason: '不在购买阶段' };
    if (!agent.alive) return { ok: false, reason: '已阵亡' };
    if (wpn) {
      if (id === 'p9') return { ok: false, owned: true, price: 0, name: wpn.name };
      if (wpn.cls === 'pistol') {
        if (agent.pistol === id) return { ok: false, owned: true, price: wpn.price, name: wpn.name };
        if (agent.money < wpn.price) return { ok: false, reason: '资金不足', price: wpn.price, name: wpn.name };
        return { ok: true, price: wpn.price, name: wpn.name };
      }
      if (agent.primary === id) return { ok: false, owned: true, price: wpn.price, name: wpn.name };
      if (agent.money < wpn.price) return { ok: false, reason: '资金不足', price: wpn.price, name: wpn.name };
      return { ok: true, price: wpn.price, name: wpn.name };
    }
    if (eq) {
      if (id === 'armor') {
        if (agent.armor >= 100) return { ok: false, owned: true, price: eq.price, name: eq.name };
        if (agent.money < eq.price) return { ok: false, reason: '资金不足', price: eq.price, name: eq.name };
        return { ok: true, price: eq.price, name: eq.name };
      }
      if (id === 'kit') {
        if (side !== 'defend') return { ok: false, reason: '仅防守方可购买', price: eq.price, name: eq.name };
        if (agent.kit) return { ok: false, owned: true, price: eq.price, name: eq.name };
        if (agent.money < eq.price) return { ok: false, reason: '资金不足', price: eq.price, name: eq.name };
        return { ok: true, price: eq.price, name: eq.name };
      }
    }
    if (gn) {
      if ((agent.nades[id] || 0) >= 1) return { ok: false, owned: true, price: gn.price, name: gn.name };
      if (agent.money < gn.price) return { ok: false, reason: '资金不足', price: gn.price, name: gn.name };
      return { ok: true, price: gn.price, name: gn.name };
    }
    return { ok: false, reason: '未知物品' };
  }

  buyItem(agent, id) {
    const chk = this.canBuy(agent, id);
    if (!chk.ok) return chk;
    agent.money -= chk.price;
    const wpn = WEAPONS[id];
    if (wpn) {
      if (wpn.cls === 'pistol') {
        const prev = agent.pistol, prevAmmo = agent.ammo.pistol;
        agent.pistol = id;
        agent.ammo.pistol = { mag: wpn.mag, reserve: wpn.reserve };
        agent._lastPurchase = { kind: 'pistol', id, prev, prevAmmo, price: chk.price };
        if (agent.isPlayer) this.selectPlayerSlot('pistol', null, { fromBuy: true, force: true });
      } else {
        const prev = agent.primary, prevAmmo = agent.ammo.primary;
        agent.primary = id;
        agent.ammo.primary = { mag: wpn.mag, reserve: wpn.reserve };
        agent._lastPurchase = { kind: 'primary', id, prev, prevAmmo, price: chk.price };
        if (agent.isPlayer) this.selectPlayerSlot('primary', null, { fromBuy: true, force: true });
      }
    } else if (id === 'armor') {
      agent.armor = 100;
      agent._lastPurchase = { kind: 'armor', id, price: chk.price };
    } else if (id === 'kit') {
      agent.kit = true;
      agent._lastPurchase = { kind: 'kit', id, price: chk.price };
    } else if (GRENADES[id]) {
      agent.nades[id] = (agent.nades[id] || 0) + 1;
      agent._lastPurchase = { kind: 'nade', id, price: chk.price };
    }
    if (agent.isPlayer) {
      agent.boughtAnything = true;
      this.audio.buy();
      this.buyNotice = { text: `已购买 ${chk.name}  -${fmtMoney(chk.price)}`, ok: true, t: this.time };
    }
    return { ok: true, price: chk.price, name: chk.name, item: id };
  }

  // Undo the player's most recent purchase (only valid in the same buy phase).
  // Weapons refund the full price and restore the previous slot contents;
  // armor / kit / grenades refund their full price and are removed.
  refundLastBuy() {
    if (this.phase !== 'buy' || this.buyPhaseEnded) return { ok: false, reason: '不在购买阶段' };
    const p = this.player;
    const lp = p._lastPurchase;
    if (!lp) return { ok: false, reason: '没有可撤销的购买' };
    p.money = Math.min(ECONOMY.MAX_MONEY, p.money + lp.price);
    if (lp.kind === 'primary' || lp.kind === 'pistol') {
      if (lp.kind === 'primary') {
        p.primary = lp.prev; p.ammo.primary = lp.prevAmmo;
        if (!p.primary && p.activeSlot === 'primary') this.selectPlayerSlot('pistol', null, { fromBuy: true, force: true });
      } else {
        p.pistol = lp.prev; p.ammo.pistol = lp.prevAmmo;
        if (p.activeSlot === 'pistol') this.selectPlayerSlot('pistol', null, { fromBuy: true, force: true });
      }
    } else if (lp.kind === 'armor') p.armor = 0;
    else if (lp.kind === 'kit') p.kit = false;
    else if (lp.kind === 'nade') p.nades[lp.id] = Math.max(0, (p.nades[lp.id] || 0) - 1);
    p._lastPurchase = null;
    p.boughtAnything = true;
    this.audio.uiClick();
    this.buyNotice = { text: `已撤销购买  +${fmtMoney(lp.price)}`, ok: true, t: this.time };
    return { ok: true, price: lp.price, item: lp.id };
  }

  // Apply the active difficulty preset to a bot's base multipliers. Called at
  // match start and whenever the preset changes (menu only in UI).
  _applyDifficultyToBot(b) {
    const d = this.getDifficulty();
    const base = b._baseSkill || (b._baseSkill = {
      reactionMul: b.reactionMul, aimErrMul: b.aimErrMul, turnRate: b.turnRate,
    });
    b.reactionMul = base.reactionMul * d.reactionMul;
    b.aimErrMul = base.aimErrMul * d.aimErrMul;
    b.turnRate = base.turnRate * d.turnMul;
  }

  // ---------------------------------------------------------------- player actions
  getPlayerActiveItem() {
    const p = this.player;
    if (p.activeSlot === 'primary') return p.primary ? (WEAPONS[p.primary] || null) : null;
    if (p.activeSlot === 'pistol') return WEAPONS[p.pistol] || WEAPONS.p9;
    if (p.activeSlot === 'knife') return WEAPONS.knife;
    return null;
  }
  getPlayerActiveAmmo() {
    const p = this.player;
    if (p.activeSlot === 'primary') return p.ammo.primary;
    if (p.activeSlot === 'pistol') return p.ammo.pistol;
    return null;
  }
  getPlayerViewId() {
    const p = this.player;
    if (p.activeSlot === 'grenade') return 'nade:' + (p.activeNade || 'he');
    if (p.activeSlot === 'primary') return p.primary || 'p9';
    if (p.activeSlot === 'pistol') return p.pistol || 'p9';
    return 'knife';
  }
  canPlayerAct() {
    return this.player.alive && (this.phase === 'live' || this.phase === 'planted');
  }

  selectPlayerSlot(slot, nadeType = null, opts = {}) {
    const p = this.player;
    if (!p.alive) return false;
    if (this.phase !== 'buy' && this.phase !== 'live' && this.phase !== 'planted') return false;
    if (this.buyMenuOpen && !opts.fromBuy) return false;
    if (slot === 'primary' && !p.primary) return false;
    if (slot === 'grenade' && (!nadeType || (p.nades[nadeType] || 0) <= 0)) return false;
    if (!opts.force && slot === p.activeSlot && (slot !== 'grenade' || nadeType === p.activeNade)) return false;
    if (p.action) {
      if (p.action.type === 'defuse') this.cancelDefuse(p);
      if (p.action.type === 'plant') p.action = null;
    }
    if (p.reloading) { p.reloading = false; p.reloadTimer = 0; this.viewmodel.cancelReload(); }
    p.scoped = false;
    p.activeSlot = slot;
    p.activeNade = slot === 'grenade' ? nadeType : null;
    // Recoil accumulated from a previous weapon must not snap the camera back
    // after switching, so settle it immediately.
    p.recoilAccumPitch = 0; p.recoilAccumYaw = 0;
    p.equipTimer = opts.fromBuy ? 0.22 : 0.34;
    p.spreadBloom = 0;
    p.fireTimer = Math.max(p.fireTimer, 0.08);
    this.viewmodel.setWeapon(this.getPlayerViewId(), { animate: true });
    this.audio.switchWeapon();
    return true;
  }

  startPlayerReload() {
    const p = this.player;
    if (!this.canPlayerAct() || this.buyMenuOpen) return;
    if (p.reloading || p.equipTimer > 0) return;
    if (p.activeSlot === 'knife' || p.activeSlot === 'grenade') return;
    const weapon = this.getPlayerActiveItem(), ammo = this.getPlayerActiveAmmo();
    if (!weapon || !ammo) return;
    if (ammo.mag >= weapon.mag || ammo.reserve <= 0) return;
    if (p.action) {
      if (p.action.type === 'defuse') this.cancelDefuse(p);
      p.action = null;
    }
    p.reloading = true; p.reloadTimer = weapon.reload; p.reloadTotal = weapon.reload;
    p.scoped = false;
    this.audio.reloadStart();
    this.viewmodel.onReload(weapon.reload);
  }
  finishPlayerReload() {
    const p = this.player;
    p.reloading = false; p.reloadTimer = 0;
    const weapon = this.getPlayerActiveItem(), ammo = this.getPlayerActiveAmmo();
    if (weapon && ammo) {
      const take = Math.min(weapon.mag - ammo.mag, ammo.reserve);
      ammo.mag += take; ammo.reserve -= take;
    }
    this.audio.reloadEnd();
  }

  togglePlayerScope() {
    const p = this.player;
    if (!this.canPlayerAct() || this.buyMenuOpen) return;
    if (p.equipTimer > 0 || p.reloading) return;
    if (p.activeSlot !== 'primary' || !p.primary) return;
    const w = WEAPONS[p.primary];
    if (!w.scope) return;
    p.scoped = !p.scoped;
    this.audio.uiClick();
  }

  onFireDown() {
    const p = this.player;
    if (!this.canPlayerAct() || this.buyMenuOpen) return;
    p.fireHeld = true;
    if (p.activeSlot === 'grenade') { this.throwPlayerGrenade(); return; }
    this.tryPlayerFire();
  }
  onFireUp() { this.player.fireHeld = false; }

  calcMuzzle(origin, dir, yaw, pitch) {
    const sy = Math.sin(yaw), cy = Math.cos(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const rx = cy, rz = -sy;
    const ux = sy * sp, uy = cp, uz = cy * sp;
    return {
      x: origin.x + dir.x * 0.62 + rx * 0.16 - ux * 0.13,
      y: origin.y + dir.y * 0.62 - uy * 0.13,
      z: origin.z + dir.z * 0.62 + rz * 0.16 - uz * 0.13,
    };
  }

  tryPlayerFire() {
    const p = this.player;
    if (!this.canPlayerAct() || this.buyMenuOpen) return;
    if (p.equipTimer > 0 || p.fireTimer > 0) return;
    if (p.reloading) return;
    if (p.action && p.action.type === 'plant') return;
    if (p.activeSlot === 'grenade') return;
    if (p.activeSlot === 'knife') { this.playerKnife(); return; }
    const weapon = this.getPlayerActiveItem(), ammo = this.getPlayerActiveAmmo();
    if (!weapon || !ammo) return;
    if (weapon.boltTime && p.boltTimer > 0) return;
    if (ammo.mag <= 0) {
      this.audio.dryFire();
      p.fireTimer = 0.25;
      if (ammo.reserve > 0) this.startPlayerReload();
      return;
    }
    if (p.action && p.action.type === 'defuse') { this.cancelDefuse(p); p.action = null; }
    const eyeY = p.jumpY + p.eyeHeight;
    const origin = { x: p.x, y: eyeY, z: p.z };
    const cp = Math.cos(p.pitch), sp = Math.sin(p.pitch), sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
    const dir = { x: -sy * cp, y: sp, z: -cy * cp };
    let spread = (weapon.scope && !p.scoped) ? weapon.unscopedSpread : weapon.spread;
    const moveFrac = Math.min(1, p.speed / 4.6);
    spread += weapon.moveSpread * moveFrac;
    if (weapon.scope && p.scoped) spread += weapon.moveSpread * moveFrac * 0.6;
    if (!p.onGround) spread += 0.06;
    if (p.crouchHeld) spread *= 0.8;
    spread += p.spreadBloom;
    const pellets = weapon.pellets || 1;
    const muzzle = this.calcMuzzle(origin, dir, p.yaw, p.pitch);
    let anyHit = false;
    for (let i = 0; i < pellets; i++) {
      const dd = spreadDir(dir, spread);
      const res = this.fireHitscan(p, weapon, origin.x, origin.y, origin.z, dd.x, dd.y, dd.z);
      if (res.target) anyHit = true;
      if (i === 0 || (pellets > 1 && i % 3 === 1)) {
        this.effects.tracer(muzzle, res.endPoint, 0xffe2a8, pellets > 1 ? 0.008 : 0.013);
      }
    }
    if (anyHit) {
      p.roundHits = (p.roundHits || 0) + 1;
      p.stats.shotsHit++;
    }
    ammo.mag--;
    p.spreadBloom = Math.min(weapon.bloomMax, p.spreadBloom + weapon.bloom);
    const recoilMul = (p.crouchHeld ? 0.82 : 1) * (p.scoped ? 0.85 : 1);
    const up = weapon.recoilUp * recoilMul, side = (Math.random() * 2 - 1) * weapon.recoilSide;
    p.pitch = Math.min(1.45, p.pitch + up);
    p.yaw += side;
    p.recoilAccumPitch += up; p.recoilAccumYaw += side;
    p.fireTimer = 60 / weapon.rpm;
    p.lastShotTime = this.time;
    p.roundShots++;
    p.stats.shotsFired++;
    if (weapon.boltTime) {
      p.boltTimer = weapon.boltTime;
      p.scoped = false;
      this.viewmodel.onBolt(weapon.boltTime);
    }
    this.viewmodel.onFire(weapon.id);
    this.audio.shot(SOUND_KEY[weapon.id] || 'rifle', 0, 1, true);
    this.effects.muzzleFlash(muzzle, 0xffb866, (weapon.cls === 'sniper' || weapon.cls === 'shotgun') ? 0.95 : 0.65);
    this.emitNoise(p.x, p.z, weapon.noise * 1.8, p, 'shot');
  }

  playerKnife() {
    const p = this.player;
    const knife = WEAPONS.knife;
    p.fireTimer = 60 / knife.rpm;
    p.lastShotTime = this.time;
    this.viewmodel.onSwing();
    this.audio.shot('knife', 0, 0.85, true);
    const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw);
    let best = null, bestD = 2.35;
    for (const e of this.allAgents) {
      if (!e.alive || e.team === p.team) continue;
      const dx = e.x - p.x, dz = e.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > bestD) continue;
      if (d > 0.9 && (fx * dx + fz * dz) / d < 0.3) continue;
      const chest = e.isPlayer ? e.jumpY + Math.max(0.85, e.eyeHeight - 0.3) : 1.15;
      if (!Map.losClear(p.x, p.jumpY + p.eyeHeight, p.z, e.x, chest, e.z)) continue;
      bestD = d; best = e;
    }
    if (best) {
      this.damageAgent(best, knife.dmg, p, knife, { headshot: false, source: 'knife' });
      this.audio.knifeHit();
      this.hud?.onHitmarker(false, !best.alive);
      this.effects.impact({ x: best.x, y: 1.2, z: best.z }, { x: -fx, y: 0, z: -fz }, 'character', TEAMS[best.team].color);
    }
    this.emitNoise(p.x, p.z, 4, p, 'step');
  }

  throwPlayerGrenade() {
    const p = this.player;
    if (!this.canPlayerAct() || this.buyMenuOpen || p.equipTimer > 0 || p.grenadeCooldown > 0) return;
    const type = p.activeNade;
    if (!type || (p.nades[type] || 0) <= 0) return;
    const cp = Math.cos(p.pitch), sp = Math.sin(p.pitch), sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
    const fwd = { x: -sy * cp, y: sp, z: -cy * cp };
    const right = { x: cy, z: -sy };
    const eyeY = p.jumpY + p.eyeHeight;
    const origin = {
      x: p.x + fwd.x * 0.45 + right.x * 0.16, y: eyeY + fwd.y * 0.45 - 0.05, z: p.z + fwd.z * 0.45 + right.z * 0.16,
    };
    const vel = {
      x: fwd.x * 16.5 + p.vx * 0.35, y: fwd.y * 16.5 + 2.9, z: fwd.z * 16.5 + p.vz * 0.35,
    };
    this.spawnGrenade(p, type, origin, vel);
    p.nades[type]--;
    p.grenadeCooldown = 0.6;
    const backSlot = p.primary ? 'primary' : 'pistol';
    this.selectPlayerSlot(backSlot, null, {});
  }

  // ---------------------------------------------------------------- combat
  fireHitscan(shooter, weapon, ox, oy, oz, dx, dy, dz) {
    const range = weapon.range || 80;
    const wallHit = Map.raycastWorld(ox, oy, oz, dx, dy, dz, range);
    let maxD = wallHit.hit ? wallHit.t : range;
    let target = null, hit = null;
    for (const a of this.allAgents) {
      if (!a.alive || a.team === shooter.team) continue;
      const h = raycastCharacter(a, ox, oy, oz, dx, dy, dz, maxD);
      if (h && h.dist < maxD - 0.02) { maxD = h.dist; target = a; hit = h; }
    }
    let endPoint;
    if (target) {
      endPoint = hit.point;
      let dmg = weapon.dmg;
      const dist = hit.dist;
      if (dist > weapon.falloffStart) {
        const f = Math.min(1, (dist - weapon.falloffStart) / Math.max(0.01, weapon.falloffEnd - weapon.falloffStart));
        dmg *= 1 + (weapon.minDmgFactor - 1) * f;
      }
      if (hit.isHead) dmg *= weapon.headMult;
      this.damageAgent(target, dmg, shooter, weapon, { headshot: hit.isHead, source: 'bullet', point: hit.point });
      if (shooter.isPlayer) {
        const killed = !target.alive;
        this.hud?.onHitmarker(hit.isHead, killed);
        this.audio.hit(hit.isHead, killed);
      }
      this.effects.impact(hit.point, { x: -dx, y: 0, z: -dz }, 'character', TEAMS[target.team].color);
    } else if (wallHit.hit) {
      endPoint = { x: wallHit.x, y: wallHit.y, z: wallHit.z };
      this.effects.impact(endPoint, { x: wallHit.nx, y: wallHit.ny, z: wallHit.nz }, wallHit.kind === 'floor' ? 'floor' : 'wall');
    } else {
      endPoint = { x: ox + dx * range, y: oy + dy * range, z: oz + dz * range };
    }
    return { endPoint, target, hit, wallHit };
  }

  botFire(bot, dir, spread) {
    if (this.phase !== 'live' && this.phase !== 'planted') return false;
    const weapon = Bots.botGun(bot), ammo = Bots.botAmmo(bot);
    if (!weapon || !ammo || ammo.mag <= 0) return false;
    ammo.mag--;
    const ox = bot.x, oy = 1.5, oz = bot.z;
    // muzzle offset for visual tracer
    let rx = dir.y * 0 - dir.z * 1, rz = dir.x * 1 - dir.y * 0;
    const rl = Math.hypot(rx, rz);
    if (rl > 1e-4) { rx /= rl; rz /= rl; } else { rx = 0; rz = 0; }
    const muzzle = { x: ox + dir.x * 0.72 + rx * 0.14, y: oy + dir.y * 0.72 - 0.1, z: oz + dir.z * 0.72 + rz * 0.14 };
    const pellets = weapon.pellets || 1;
    const col = bot.team === 'blue' ? 0xbfe8ff : 0xffc49a;
    for (let i = 0; i < pellets; i++) {
      const dd = spreadDir(dir, spread);
      const res = this.fireHitscan(bot, weapon, ox, oy, oz, dd.x, dd.y, dd.z);
      if (i === 0 || (pellets > 1 && i % 3 === 0)) {
        this.effects.tracer(muzzle, res.endPoint, col, pellets > 1 ? 0.007 : 0.011);
      }
    }
    this.effects.muzzleFlash(muzzle, 0xffb866, (weapon.cls === 'sniper' || weapon.cls === 'shotgun') ? 0.8 : 0.55);
    const pv = this.panVol(bot.x, bot.z);
    this.audio.shot(SOUND_KEY[weapon.id] || 'rifle', pv.pan, pv.vol * 0.95, false);
    bot.lastShotTime = this.time;
    bot.roundShots = (bot.roundShots || 0) + 1;
    this.emitNoise(bot.x, bot.z, weapon.noise * 1.8, bot, 'shot');
    return true;
  }

  emitNoise(x, z, radius, source, kind) {
    for (const b of this.bots) {
      if (!b.alive || b === source || b.team === source.team) continue;
      const d = Math.hypot(b.x - x, b.z - z);
      if (d <= radius) Bots.hearNoise(b, x, z, this);
    }
  }

  damageAgent(target, raw, attacker, weapon, opts = {}) {
    if (!target || !target.alive) return 0;
    if (this.phase !== 'live' && this.phase !== 'planted') return 0;
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    // Defensive: never let negative or NaN hp leak into later checks.
    raw = Math.min(raw, MAX_HP * 4);
    let dmg = raw;
    const noArmor = opts.noArmor || opts.headshot;
    if (!noArmor && target.armor > 0) {
      const absorbed = Math.min(target.armor, dmg * 0.25);
      target.armor -= absorbed;
      dmg -= absorbed;
    }
    if (target.armor < 0) target.armor = 0;
    target.hp -= dmg;
    target.damageTakenThisRound = (target.damageTakenThisRound || 0) + dmg;
    if (target.stats) target.stats.damageTaken += dmg;
    if (attacker && attacker !== target) {
      attacker.roundDamage = (attacker.roundDamage || 0) + dmg;
      if (attacker.stats) attacker.stats.damageDealt += dmg;
    }
    if (target.isPlayer) {
      this.audio.hurt(dmg);
      const p = target;
      p.shake = Math.max(p.shake, Math.min(1.2, 0.16 + dmg * 0.012));
      if (opts.source === 'bullet') p.hitFlash = 0.35;
      const area = opts.source === 'he' || opts.source === 'fire';
      const sx = area && opts.point ? opts.point.x : (attacker ? attacker.x : p.x + Math.sin(p.yaw) * 5);
      const sz = area && opts.point ? opts.point.z : (attacker ? attacker.z : p.z + Math.cos(p.yaw) * 5);
      if (!opts.silent) this.hud?.onPlayerDamaged(dmg, sx, sz, opts.source || 'bullet');
      if (target.hp > 0) return dmg;
    } else if (target.ai && attacker && attacker !== target) {
      target.ai.hurtAt = this.time;
      target.ai.hurtFrom = { x: attacker.x, z: attacker.z, id: attacker.id };
    }
    if (target.hp <= 0) {
      target.hp = 0;
      this.kill(target, attacker, weapon, !!opts.headshot, opts.source || 'bullet');
    }
    return dmg;
  }

  kill(victim, killer, weapon, headshot, source) {
    if (!victim.alive) return;
    if (this.bomb.defuserId === victim.id) this.cancelDefuse(victim);
    victim.alive = false; victim.hp = 0; victim.deaths++;
    victim.action = null;
    if (victim.stats) victim.stats.deaths++;
    if (!victim.isPlayer) {
      if (victim.ai) {
        victim.ai.planting = false; victim.ai.plantTimer = 0;
        victim.ai.defusing = false;
        victim.ai.burstLeft = 0;
      }
      victim.model.die();
      victim.model.setLabelVisible(false);
    } else {
      const p = victim;
      p.fireHeld = false; p.scoped = false; p.speed = 0; p.reloading = false; p.action = null;
      p.spectateTarget = null; p.spectateDelay = 1.0; p.deathTime = this.time;
      this.audio.death();
      this.viewmodel.cancelReload();
    }
    // Track first blood / player death statistics for the round.
    const track = this._roundTrack;
    let weaponName = weapon ? weapon.short : (source === 'fire' ? '燃烧瓶' : source === 'he' ? '高爆手雷' : source === 'explosion' ? '炸弹' : '环境');
    let reward = 0;
    let firstBlood = false;
    let multikill = 0;
    let isAce = false;
    if (killer && killer !== victim) {
      killer.kills++;
      killer.roundKills = (killer.roundKills || 0) + 1;
      if (headshot && killer.stats) killer.stats.headshots++;
      reward = (source === 'fire' || source === 'he' || !weapon) ? 300 : weapon.killReward;
      killer.roundKillReward = (killer.roundKillReward || 0) + reward;
      killer.money = Math.min(ECONOMY.MAX_MONEY, killer.money + reward);
      if (killer.stats) {
        killer.stats.moneyEarned += reward;
        const wk = weapon ? weapon.id : (source === 'fire' ? 'molotov' : source === 'he' ? 'he' : 'other');
        killer.stats.killsByWeapon[wk] = (killer.stats.killsByWeapon[wk] || 0) + 1;
      }
      // First blood: first elimination of the round.
      if (!this._firstBloodDone) {
        this._firstBloodDone = true;
        firstBlood = true;
        killer.roundFirstBlood = true;
        if (killer.stats) killer.stats.firstBloods++;
      }
      // Multi-kill chain: kills within MULTIKILL_WINDOW seconds of each other.
      killer.roundKillTimes = pruneKillTimes(killer.roundKillTimes || [], this.time, MULTIKILL_WINDOW);
      killer.roundKillTimes.push(this.time);
      const chain = chainLength(killer.roundKillTimes, this.time, MULTIKILL_WINDOW);
      const prevBest = killer.roundMultikill || 0;
      if (chain > prevBest) {
        killer.roundMultikill = chain;
        if (chain >= 2 && killer.stats) killer.stats.multiKills++;
      }
      if (chain >= 2) {
        multikill = chain;
        if (killer.isPlayer) track.multiBest = Math.max(track.multiBest, chain);
      }
      // ACE: one player eliminates every enemy on the team in a round.
      if (killer.roundDistinctKills) {
        killer.roundDistinctKills.add(victim.id);
        const enemyCount = this.allAgents.filter(a => a.team === victim.team).length;
        if (killer.roundDistinctKills.size >= Math.min(ACE_KILLS, enemyCount)) {
          isAce = true;
          killer.stats.aces++;
        }
      }
    }
    if (victim.isPlayer) {
      track.playerDeaths++;
    } else if (killer && killer.isPlayer) {
      track.playerKills++;
      if (headshot) track.playerHeadshots++;
    }
    const entry = {
      killerName: killer && killer !== victim ? killer.name : '环境',
      killerTeam: killer && killer !== victim ? killer.team : null,
      killerId: killer ? killer.id : null,
      victimName: victim.name, victimTeam: victim.team, victimId: victim.id,
      weaponShort: weaponName, headshot: !!headshot,
      playerInvolved: victim.isPlayer || !!(killer && killer.isPlayer),
      playerKill: !!(killer && killer.isPlayer),
      playerDeath: victim.isPlayer,
      reward, t: this.time,
      firstBlood, multikill, multikillLabel: multikill ? (MULTIKILL_LABELS[multikill] || `${multikill} 连杀`) : null,
      ace: isAce,
    };
    this.hud?.onKill(entry);
    // Arm the clutch flag once the player becomes the last teammate standing
    // against two or more opponents (it stays armed until the round ends).
    if (this.player.alive && !this._clutchArmed &&
        this.aliveCount('blue') === 1 && this.aliveCount('red') >= 2) {
      this._clutchArmed = true;
    }
    // AI reactions to the death
    if (this.phase === 'planted' && !victim.isPlayer && victim.ai && victim.ai.isBotDefuser) {
      Bots.onBotDefuserLost(this, victim);
    }
    if (this.phase === 'live' || this.phase === 'planted') Bots.ensurePlanter(this);
    // If the bomb was planted and the last attacker died, the round continues
    // (defenders must still defuse). checkRoundState handles elimination.
  }

  // ---------------------------------------------------------------- bomb
  plantBomb(agent, site) {
    if (this.phase !== 'live') return;
    const p = agent;
    const realSite = Map.siteAt(p.x, p.z) || site || 'A';
    this.phase = 'planted';
    const b = this.bomb;
    b.planted = true; b.x = p.x; b.z = p.z; b.site = realSite;
    b.timer = BOMB_TIME; b.beepTimer = 0.05; b.plantedAt = this.time;
    b.planterName = agent.name; b.planterTeam = agent.team; b.planterId = agent.id;
    if (agent.stats) agent.stats.plants++;
    b.defuseProgress = 0; b.defuserId = null; b.defuserName = null;
    b.defuseTotal = DEFUSE_TIME;
    b.exploded = false; b.defused = false; b.ledTimer = 0; b.ledOn = false;
    this.world.bomb.visible = true;
    this.world.bomb.position.set(b.x, 0, b.z);
    this.world.bomb.rotation.y = Math.random() * Math.PI * 2;
    this.world.bombLedMat.color.setHex(0xff2b2b);
    this.world.bombGlowMat.color.setHex(0xff3322);
    this.world.bombGlowMat.opacity = 0.65;
    if (this.player.action) this.player.action = null;
    if (!agent.isPlayer) { agent.ai.planting = false; agent.ai.plantTimer = 0; }
    agent.action = null;
    const pv = this.panVol(b.x, b.z);
    this.audio.beep(1500, 0.11, Math.min(0.35, 0.12 + pv.vol * 0.25), pv.pan);
    Bots.onBombPlanted(this);
    this.hud?.onBombPlanted(realSite, agent);
    this.emitNoise(b.x, b.z, 22, { team: '__none__' }, 'plant');
  }

  startDefuse(agent) {
    const b = this.bomb;
    if (this.phase !== 'planted') return false;
    if (b.defuserId && b.defuserId !== agent.id) return false;
    if (b.defuserId === agent.id) return true;
    b.defuserId = agent.id;
    b.defuserName = agent.name;
    b.defuseTotal = agent.kit ? DEFUSE_KIT_TIME : DEFUSE_TIME;
    b.defuseProgress = 0;
    agent.defusing = true;
    agent._defuseTick = 0;
    return true;
  }
  cancelDefuse(agent) {
    if (this.phase !== 'planted') return;
    if (this.bomb.defuserId === agent.id) {
      this.bomb.defuserId = null; this.bomb.defuserName = null;
      this.bomb.defuseProgress = 0;
      agent.defusing = false;
    }
  }
  tickDefuse(agent, dt) {
    const b = this.bomb;
    if (this.phase !== 'planted' || b.defuserId !== agent.id) return b.defuseProgress;
    b.defuseProgress += dt;
    agent._defuseTick = (agent._defuseTick || 0) + dt;
    if (agent._defuseTick >= 0.4) {
      agent._defuseTick = 0;
      const pv = this.panVol(b.x, b.z);
      this.audio.beep(1050, 0.04, Math.min(0.28, 0.08 + pv.vol * 0.22), pv.pan);
    }
    if (b.defuseProgress >= b.defuseTotal) {
      b.defuseProgress = b.defuseTotal;
      b.defused = true;
      agent.defusing = false;
      if (agent.stats) agent.stats.defuses++;
      this.endRound(this.defendingTeam(), 'defuse', agent);
    }
    return b.defuseProgress;
  }

  updateBomb(dt) {
    const b = this.bomb;
    b.timer -= dt;
    if (b.timer <= 0) {
      b.timer = 0; b.exploded = true;
      this.effects.explosion({ x: b.x, y: 0.1, z: b.z });
      const pv = this.panVol(b.x, b.z);
      this.audio.explosion(pv.pan, Math.max(0.35, pv.vol));
      const dp = Math.hypot(this.player.x - b.x, this.player.z - b.z);
      this.player.shake = Math.max(this.player.shake, Math.max(0, Math.min(1.4, 1.5 - dp / 40)));
      this.world.bomb.visible = false;
      this.endRound(this.attackingTeam(), 'explosion');
      return;
    }
    const interval = Math.max(0.12, Math.min(0.95, b.timer / 40 + 0.06));
    b.beepTimer -= dt;
    if (b.beepTimer <= 0) {
      b.beepTimer = interval;
      const pv = this.panVol(b.x, b.z);
      this.audio.beep(1750, 0.06, Math.min(0.32, 0.07 + pv.vol * 0.26), pv.pan);
      b.ledOn = true; b.ledTimer = 0.08;
    }
    if (b.ledTimer > 0) { b.ledTimer -= dt; if (b.ledTimer <= 0) b.ledOn = false; }
    const wb = this.world;
    wb.bombLedMat.color.setHex(b.ledOn ? 0xff2b2b : 0x551010);
    wb.bombGlowMat.opacity = b.ledOn ? 0.9 : 0.28;
  }

  // ---------------------------------------------------------------- grenades
  spawnGrenade(owner, type, origin, velocity) {
    const mesh = makeGrenadeMesh(type);
    mesh.position.set(origin.x, origin.y, origin.z);
    this.scene.add(mesh);
    const cfg = GRENADES[type];
    this.grenades.push({
      type, ownerId: owner.id, owner, team: owner.team,
      x: origin.x, y: origin.y, z: origin.z,
      vx: velocity.x, vy: velocity.y, vz: velocity.z,
      fuse: cfg.fuse, age: 0, mesh, r: 0.11, bounceCd: 0,
      spinX: 2 + Math.random() * 5, spinZ: 1 + Math.random() * 4,
    });
  }

  throwGrenade(owner, type, origin, velocity) { this.spawnGrenade(owner, type, origin, velocity); }

  clearGrenades() {
    for (const g of this.grenades) { if (g.mesh) this.scene.remove(g.mesh); }
    this.grenades.length = 0;
  }

  updateGrenades(dt) {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      if (this.phase !== 'live' && this.phase !== 'planted') break;
      g.fuse -= dt; g.age += dt; g.bounceCd = Math.max(0, g.bounceCd - dt);
      g.vy -= 15 * dt;
      let nx = g.x + g.vx * dt;
      if (Map.collidesCircle(nx, g.z, g.r)) { g.vx = -g.vx * 0.42; nx = g.x; }
      let nz = g.z + g.vz * dt;
      if (Map.collidesCircle(nx, nz, g.r)) { g.vz = -g.vz * 0.42; nz = g.z; }
      g.x = nx; g.z = nz;
      g.y += g.vy * dt;
      if (g.y < g.r) {
        g.y = g.r;
        if (g.vy < -0.7) {
          const impact = -g.vy;
          g.vy = impact * 0.36;
          g.vx *= 0.65; g.vz *= 0.65;
          if (g.bounceCd <= 0) {
            g.bounceCd = 0.12;
            const pv = this.panVol(g.x, g.z);
            this.audio.grenadeBounce(pv.pan, Math.min(0.35, 0.05 + pv.vol * 0.3));
          }
        } else {
          g.vy = 0;
          g.vx *= Math.exp(-dt * 6); g.vz *= Math.exp(-dt * 6);
        }
      }
      if (g.y <= g.r + 0.002) { g.vx *= Math.exp(-dt * 1.1); g.vz *= Math.exp(-dt * 1.1); }
      if (g.mesh) {
        g.mesh.position.set(g.x, g.y, g.z);
        g.mesh.rotation.x += dt * g.spinX;
        g.mesh.rotation.z += dt * g.spinZ;
      }
      if (g.fuse <= 0) {
        if (g.mesh) this.scene.remove(g.mesh);
        this.grenades.splice(i, 1);
        this.explodeGrenade(g);
      }
    }
  }

  explodeGrenade(g) {
    const cfg = GRENADES[g.type];
    const pv = this.panVol(g.x, g.z);
    if (g.type === 'he') {
      this.effects.explosion({ x: g.x, y: g.y, z: g.z });
      this.audio.explosion(pv.pan, Math.max(0.3, pv.vol));
      const dp = Math.hypot(this.player.x - g.x, this.player.z - g.z);
      if (dp < 15) this.player.shake = Math.max(this.player.shake, Math.max(0, 0.95 * (1 - dp / 15)));
      for (const a of this.allAgents) {
        if (!a.alive || a.team === g.team) continue;
        const dist = Math.hypot(a.x - g.x, a.z - g.z);
        if (dist > cfg.radius) continue;
        const ty = a.isPlayer ? a.jumpY + Math.max(0.8, a.eyeHeight - 0.35) : 1.15;
        const los = Map.losClear(g.x, 0.45, g.z, a.x, ty, a.z);
        let raw = cfg.maxDamage * Math.pow(1 - dist / cfg.radius, 1.15);
        if (!los) raw *= 0.3;
        this.damageAgent(a, raw, g.owner, null, { source: 'he', point: { x: g.x, z: g.z } });
      }
    } else if (g.type === 'flash') {
      this.effects.bang({ x: g.x, y: g.y, z: g.z });
      this.audio.flashbang(pv.pan, Math.max(0.25, pv.vol));
      const p = this.player;
      let playerAmt = 0;
      for (const a of this.allAgents) {
        if (!a.alive || a.team === g.team) continue; // no friendly flash
        const eyeY = a.isPlayer ? a.jumpY + a.eyeHeight : 1.5;
        const dx = g.x - a.x, dy = (g.y + 0.25) - eyeY, dz = g.z - a.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist > cfg.radius) continue;
        if (!Map.losClear(a.x, eyeY, a.z, g.x, g.y + 0.25, g.z)) continue;
        const cp = Math.cos(a.pitch), sp = Math.sin(a.pitch), sy = Math.sin(a.yaw), cy = Math.cos(a.yaw);
        const fx = -sy * cp, fy = sp, fz = -cy * cp;
        const dot = (fx * dx + fy * dy + fz * dz) / Math.max(0.01, dist);
        const face = dist < 3.2 ? 1.0 : (dot < -0.1 ? 0.05 : Math.min(1, (dot + 0.35) / 1.1));
        const rangeF = Math.max(0, 1 - dist / cfg.radius);
        const amount = Math.max(0, Math.min(1, face * Math.pow(rangeF, 0.65) * 1.8));
        if (a.isPlayer) {
          playerAmt = amount;
          if (amount > p.flashAmount) {
            p.flashAmount = amount; p.flashDuration = 1.0 + 2.6 * amount; p.flashTimer = p.flashDuration;
          }
        } else if (amount > 0.03) {
          Bots.toggleBlind(a, amount, 1.0 + 2.9 * amount);
        }
      }
      if (playerAmt > 0.2) this.audio.flashbang(0, 0.35 + playerAmt * 0.55);
    } else if (g.type === 'smoke') {
      this.effects.spawnSmokeCloud(g.x, g.z, cfg.radius, cfg.duration);
      this.activeSmokes.push({ x: g.x, z: g.z, radius: cfg.radius, age: 0, duration: cfg.duration });
      this.audio.noise({ dur: 0.7, gain: Math.min(0.4, 0.15 + pv.vol * 0.28), type: 'lowpass', freq: 700, freqEnd: 220, pan: pv.pan });
    } else if (g.type === 'molotov') {
      this.effects.spawnFire(g.x, g.z, cfg.radius, cfg.duration);
      this.activeFires.push({
        x: g.x, z: g.z, radius: cfg.radius, age: 0, duration: cfg.duration,
        dps: cfg.dps, team: g.team, owner: g.owner, tick: 0.25,
      });
      this.audio.noise({ dur: 0.8, gain: Math.min(0.45, 0.18 + pv.vol * 0.3), type: 'lowpass', freq: 1000, freqEnd: 280, pan: pv.pan });
      this.audio.tone({ freq: 160, freqEnd: 70, dur: 0.3, gain: 0.25, pan: pv.pan });
    }
  }

  updateSmokes(dt) {
    for (let i = this.activeSmokes.length - 1; i >= 0; i--) {
      const s = this.activeSmokes[i];
      s.age += dt;
      if (s.age >= s.duration) this.activeSmokes.splice(i, 1);
    }
  }
  isSmokeBlocked(x0, z0, x1, z1) {
    for (const s of this.activeSmokes) {
      if (s.age < 0.35 || s.age > s.duration - 0.35) continue;
      const dx = x1 - x0, dz = z1 - z0;
      const l2 = dx * dx + dz * dz;
      if (l2 < 1e-4) continue;
      let t = ((s.x - x0) * dx + (s.z - z0) * dz) / l2;
      t = Math.max(0, Math.min(1, t));
      const px = x0 + dx * t, pz = z0 + dz * t;
      const r = s.radius * 0.85;
      if ((px - s.x) ** 2 + (pz - s.z) ** 2 < r * r) return true;
    }
    return false;
  }

  updateFires(dt) {
    const p = this.player;
    if (p.burning > 0) p.burning = Math.max(0, p.burning - dt);
    for (let i = this.activeFires.length - 1; i >= 0; i--) {
      const f = this.activeFires[i];
      f.age += dt;
      if (f.age >= f.duration) { this.activeFires.splice(i, 1); continue; }
      f.tick += dt;
      if (f.tick >= 0.25) {
        f.tick -= 0.25;
        for (const a of this.allAgents) {
          if (!a.alive || a.team === f.team) continue;
          const d = Math.hypot(a.x - f.x, a.z - f.z);
          if (d > f.radius) continue;
          if (a.isPlayer) p.burning = 0.35;
          this.damageAgent(a, f.dps * 0.25, f.owner, null, { source: 'fire', noArmor: true, point: { x: f.x, z: f.z }, silent: a.isPlayer && this._fireSilent });
        }
      }
    }
  }

  // ---------------------------------------------------------------- input helpers
  onKeySlot(slot, nadeType = null) {
    if (this.buyMenuOpen) return;
    this.selectPlayerSlot(slot, nadeType);
  }

  onUseHeld(held) { this.player.input.use = held; }

  skipRoundEnd() {
    if (this.phase === 'roundEnd' && this.roundEndTimer < 4.25) this.roundEndTimer = 0;
  }

  // ---------------------------------------------------------------- spectate
  pickSpectateTarget(after) {
    const allies = this.bots.filter(b => b.team === 'blue' && b.alive);
    if (!allies.length) return null;
    if (after) {
      const idx = allies.indexOf(after);
      return allies[(idx + 1) % allies.length];
    }
    let best = allies[0], bestD = Infinity;
    const tx = this.phase === 'planted' ? this.bomb.x : this.player.x;
    const tz = this.phase === 'planted' ? this.bomb.z : this.player.z;
    for (const b of allies) {
      const d = Math.hypot(b.x - tx, b.z - tz);
      if (d < bestD) { bestD = d; best = b; }
    }
    return best;
  }
  cycleSpectate() {
    if (this.player.alive) return;
    const next = this.pickSpectateTarget(this.player.spectateTarget);
    if (next) { this.player.spectateTarget = next; this.player.spectateDelay = 0; }
  }
  updateSpectate(dt) {
    const p = this.player;
    if (p.alive) { p.spectateTarget = null; return; }
    if (this.phase !== 'live' && this.phase !== 'planted') { return; }
    p.spectateDelay = Math.max(0, (p.spectateDelay || 0) - dt);
    if (p.spectateDelay > 0) return;
    if (!p.spectateTarget || !p.spectateTarget.alive) p.spectateTarget = this.pickSpectateTarget(null);
  }

  // ---------------------------------------------------------------- per-frame update
  update(dt) {
    if (this.phase === 'menu' || this.phase === 'matchEnd') return;
    if (this.phase === 'roundEnd') {
      this.time += dt;
      this.roundEndTimer -= dt;
      for (const b of this.bots) Bots.updateBot(b, this, dt);
      // keep player camera effects decaying
      this.player.shake *= Math.exp(-6 * dt);
      if (this.roundEndTimer <= 0) this.advanceRound();
      return;
    }
    this.time += dt;
    if (this.phase === 'buy') {
      this.buyElapsed = BUY_TIME - this.timer;
      this.timer = Math.max(0, this.timer - dt);
      this.updatePlayer(dt);
      for (const b of this.bots) Bots.updateBot(b, this, dt);
      if (this.timer <= 0) this.startLivePhase();
      return;
    }
    // live / planted
    if (this.phase === 'live') {
      this.timer = Math.max(0, this.timer - dt);
      if (this.timer <= 0) {
        this.endRound(this.defendingTeam(), 'time');
        for (const b of this.bots) Bots.updateBot(b, this, dt);
        return;
      }
    }
    if (this.phase === 'planted') {
      this.updateBomb(dt);
      if (this.phase !== 'planted') {
        for (const b of this.bots) Bots.updateBot(b, this, dt);
        return;
      }
    }
    // Update grenades BEFORE bot perception so explosions, flashbangs and
    // smoke clouds that detonate on this frame are visible to AI immediately
    // rather than one tick late.
    this.updateSmokes(dt);
    this.updateFires(dt);
    if (this.phase !== 'live' && this.phase !== 'planted') {
      for (const b of this.bots) Bots.updateBot(b, this, dt);
      return;
    }
    this.updateGrenades(dt);
    if (this.phase !== 'live' && this.phase !== 'planted') {
      for (const b of this.bots) Bots.updateBot(b, this, dt);
      return;
    }
    this.updatePlayer(dt);
    if (this.phase !== 'live' && this.phase !== 'planted') {
      for (const b of this.bots) Bots.updateBot(b, this, dt);
      return;
    }
    for (const b of this.bots) {
      Bots.updateBot(b, this, dt);
      if (this.phase !== 'live' && this.phase !== 'planted') break;
    }
    if (this.phase === 'live' || this.phase === 'planted') {
      this.updateSpectate(dt);
      this.checkRoundState();
    }
    if (this.phase === 'roundEnd') {
      for (const b of this.bots) Bots.updateBot(b, this, dt);
    }
  }

  updatePlayer(dt) {
    const p = this.player;
    const inp = p.input;
    p.fireTimer = Math.max(0, p.fireTimer - dt);
    p.equipTimer = Math.max(0, p.equipTimer - dt);
    p.boltTimer = Math.max(0, p.boltTimer - dt);
    p.grenadeCooldown = Math.max(0, p.grenadeCooldown - dt);
    p.shake *= Math.exp(-6.5 * dt);
    if (p.shake < 0.002) p.shake = 0;
    if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);
    if (p.flashTimer > 0) {
      p.flashTimer -= dt;
      if (p.flashTimer <= 0) { p.flashTimer = 0; p.flashAmount = 0; }
    }
    if (this.time - p.lastShotTime > 0.14) {
      const k = Math.min(1, 1 - Math.exp(-dt / 0.075));
      const dp = p.recoilAccumPitch * k; p.pitch -= dp; p.recoilAccumPitch -= dp;
      const dy = p.recoilAccumYaw * k; p.yaw -= dy; p.recoilAccumYaw -= dy;
    }
    p.spreadBloom *= Math.exp(-dt * 3.8);
    if (p.spreadBloom < 0.0003) p.spreadBloom = 0;

    if (p.reloading) {
      p.reloadTimer -= dt;
      if (p.reloadTimer <= 0) this.finishPlayerReload();
    }

    if (!p.alive) {
      this.updateSpectate(dt);
      return;
    }
    if (this.buyMenuOpen) {
      p.speed = 0; p.vx = 0; p.vz = 0;
      return;
    }

    // crouch / eye height
    const wantCrouch = inp.crouch && p.onGround;
    p.crouchHeld = wantCrouch;
    const targetEye = wantCrouch ? CROUCH_EYE_HEIGHT : EYE_HEIGHT;
    p.eyeHeight += (targetEye - p.eyeHeight) * Math.min(1, dt * 12);
    if (Math.abs(targetEye - p.eyeHeight) < 0.004) p.eyeHeight = targetEye;

    // movement
    const f = (inp.forward ? 1 : 0) - (inp.back ? 1 : 0);
    const s = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
    let wx = -sy * f + cy * s;
    let wz = -cy * f + (-sy) * s;
    const wl = Math.hypot(wx, wz);
    if (wl > 1e-4) { wx /= wl; wz /= wl; }
    const item = this.getPlayerActiveItem();
    let speedBase = 5.25;
    if (item) {
      speedBase *= item.moveSpeed || 1;
      if (p.scoped && item.scope) speedBase *= (item.scopedMoveSpeed || 0.6);
    } else if (p.activeSlot === 'grenade') speedBase *= 1.02;
    if (inp.walk) speedBase *= 0.52;
    if (p.crouchHeld) speedBase *= 0.56;
    if (p.reloading) speedBase *= 0.92;
    if (this.phase === 'buy') speedBase = 5.4 * (inp.walk ? 0.52 : 1) * (p.crouchHeld ? 0.56 : 1);

    if (inp.jump) {
      inp.jump = false;
      if (p.onGround && !p.crouchHeld && (this.phase === 'buy' || this.phase === 'live' || this.phase === 'planted')) {
        p.vy = 4.9; p.onGround = false;
      }
    }
    if (!p.onGround) {
      p.vy -= 16 * dt;
      p.jumpY += p.vy * dt;
      if (p.jumpY <= 0) {
        p.jumpY = 0; p.vy = 0; p.onGround = true;
        this.audio.step(0, 0.12);
      }
    }
    const bx = p.x, bz = p.z;
    if (wl > 1e-4) Map.moveCircle(p, wx * speedBase * dt, wz * speedBase * dt, CHAR_RADIUS);
    if (this.phase === 'buy') Map.clampToSpawn(p, this.blueSide, CHAR_RADIUS);
    p.vx = (p.x - bx) / Math.max(dt, 1e-4);
    p.vz = (p.z - bz) / Math.max(dt, 1e-4);
    p.speed = Math.hypot(p.vx, p.vz);

    // footsteps
    if (p.onGround && p.speed > 1.8 && (this.phase === 'live' || this.phase === 'planted')) {
      p.stepTimer += dt;
      const interval = inp.walk ? 0.56 : 0.36;
      if (p.stepTimer >= interval) {
        p.stepTimer = 0;
        this.audio.step(0, inp.walk ? 0.08 : 0.2);
        if (!inp.walk) this.emitNoise(p.x, p.z, 10, p, 'step');
      }
    } else {
      p.stepTimer = Math.min(p.stepTimer, 0.18);
    }

    this.updatePlayerUse(dt);
    if (this.phase !== 'live' && this.phase !== 'planted') return;

    // automatic fire
    const active = this.getPlayerActiveItem();
    if (p.fireHeld && active && active.auto) this.tryPlayerFire();
  }

  updatePlayerUse(dt) {
    const p = this.player;
    const side = this.sideOf(p.team);
    const holdingStill = p.input.use && p.onGround && p.speed < 0.6;

    // planting
    if (this.phase === 'live' && side === 'attack') {
      const site = Map.siteAt(p.x, p.z);
      if (site && holdingStill) {
        if (!p.action || p.action.type !== 'plant') {
          if (p.reloading) { p.reloading = false; p.reloadTimer = 0; this.viewmodel.cancelReload(); }
          p.scoped = false;
          p.action = { type: 'plant', progress: 0, total: PLANT_TIME, site };
          p._plantTick = 0;
        }
        p.action.progress += dt;
        p._plantTick = (p._plantTick || 0) + dt;
        if (p._plantTick >= 0.34) { p._plantTick = 0; this.audio.tick(); }
        if (p.action.progress >= p.action.total) {
          const act = p.action; p.action = null;
          this.plantBomb(p, act.site);
        }
      } else if (p.action && p.action.type === 'plant') {
        p.action = null;
      }
    } else if (p.action && p.action.type === 'plant') {
      p.action = null;
    }

    // defusing
    if (this.phase === 'planted' && side === 'defend') {
      const b = this.bomb;
      const near = Math.hypot(p.x - b.x, p.z - b.z) <= DEFUSE_RANGE;
      if (near && holdingStill) {
        if (!p.action || p.action.type !== 'defuse') {
          if (p.reloading) { p.reloading = false; p.reloadTimer = 0; this.viewmodel.cancelReload(); }
          p.scoped = false;
          if (this.startDefuse(p)) p.action = { type: 'defuse' };
          else return;
        }
        if (this.phase === 'planted' && p.action && p.action.type === 'defuse') {
          this.tickDefuse(p, dt);
        }
      } else if (p.action && p.action.type === 'defuse') {
        this.cancelDefuse(p);
        p.action = null;
      }
    } else if (p.action && p.action.type === 'defuse') {
      this.cancelDefuse(p);
      p.action = null;
    }
  }

  checkRoundState() {
    if (this.phase === 'live') {
      const blue = this.aliveCount('blue'), red = this.aliveCount('red');
      if (blue === 0 && red === 0) this.endRound(this.defendingTeam(), 'elimination');
      else if (red === 0) this.endRound('blue', 'elimination');
      else if (blue === 0) this.endRound('red', 'elimination');
    } else if (this.phase === 'planted') {
      const def = this.defendingTeam();
      if (this.aliveCount(def) === 0) this.endRound(this.attackingTeam(), 'elimination');
    }
  }

  // MVP of the round: winning team player with the highest score (kills*2 +
  // damage/100 + plants/defuses + objective bonus). Returns the agent or null.
  _computeRoundMvp(winnerTeam, extraAgent, reason) {
    return pickMvp(this.allAgents, winnerTeam, { reason, extraAgent, bomb: this.bomb });
  }

  endRound(winnerTeam, reason, extraAgent = null) {
    if (this.phase !== 'live' && this.phase !== 'planted') return;
    const attackerTeam = this.attackingTeam(), defenderTeam = this.defendingTeam();
    const wasPlanted = this.bomb.planted;
    this.phase = 'roundEnd';
    const loser = otherTeam(winnerTeam);
    this.scores[winnerTeam]++;
    this.lossStreak[winnerTeam] = 0;
    this.lossStreak[loser] = Math.min(8, this.lossStreak[loser] + 1);

    // Track player round stats (damage / shots / hits) for the summary card.
    const track = this._roundTrack;
    const player = this.player;
    track.playerDamage = player.roundDamage || 0;
    track.playerShots = player.roundShots || 0;
    track.playerHits = player.roundHits || 0;
    const mvp = this._computeRoundMvp(winnerTeam, extraAgent, reason);
    if (mvp && mvp.stats) mvp.stats.mvps++;
    // Clutch: the player won the round as the last surviving member of their
    // team while at least two opponents were still alive at that moment.
    const playerClutch = isClutch({ playerTeam: this.player.team, winnerTeam, playerAlive: this.player.alive, armed: this._clutchArmed });
    if (playerClutch && this.player.stats) this.player.stats.clutches++;
    for (const a of this.allAgents) {
      if (a.stats) {
        if (a.team === winnerTeam) a.stats.roundWins++; else a.stats.roundLosses++;
      }
    }

    // Economy
    for (const a of this.allAgents) {
      const lines = [];
      if (a.team === winnerTeam) {
        lines.push({ label: '回合胜利奖励', amount: ECONOMY.WIN_REWARD });
      } else {
        const idx = Math.min(4, Math.max(0, this.lossStreak[a.team] - 1));
        const streak = this.lossStreak[a.team];
        lines.push({ label: streak > 1 ? `失败补偿（连败 ${streak}）` : '失败补偿', amount: ECONOMY.LOSS_BONUS[idx] });
        if (a.team === attackerTeam && wasPlanted) lines.push({ label: '安放炸弹补偿', amount: ECONOMY.PLANT_LOSS_BONUS });
      }
      if (reason === 'defuse' && extraAgent === a) lines.push({ label: '拆除炸弹奖励', amount: ECONOMY.DEFUSE_BONUS });
      const total = lines.reduce((s, l) => s + l.amount, 0);
      a.money = Math.min(ECONOMY.MAX_MONEY, a.money + total);
      a.roundIncomeSummary = lines; a.roundIncomeTotal = total;
      if (!a.isPlayer && a.ai) { a.ai.planting = false; a.ai.plantTimer = 0; a.ai.defusing = false; }
    }
    // cleanup
    this.buyMenuOpen = false; this.buyNotice = null; this.buyPhaseEnded = true;
    const p = this.player;
    p.input.fireHeld = false; p.input.use = false; p.fireHeld = false;
    p.action = null; p.scoped = false;
    if (p.reloading) { p.reloading = false; p.reloadTimer = 0; this.viewmodel.cancelReload(); }
    this.clearGrenades();
    this.activeSmokes = []; this.activeFires = [];

    let reasonTitle, reasonText;
    if (reason === 'explosion') { reasonTitle = '炸弹爆炸'; reasonText = '进攻方获胜'; }
    else if (reason === 'defuse') { reasonTitle = '炸弹已拆除'; reasonText = `${extraAgent ? extraAgent.name : '防守方'} 完成拆弹 · 防守方获胜`; }
    else if (reason === 'time') { reasonTitle = '时间耗尽'; reasonText = '炸弹未安放 · 防守方获胜'; }
    else {
      if (wasPlanted) { reasonTitle = '防守方全灭'; reasonText = '炸弹已安放 · 进攻方获胜'; }
      else { reasonTitle = '全员歼灭'; reasonText = winnerTeam === attackerTeam ? '防守方全灭 · 进攻方获胜' : '进攻方全灭 · 防守方获胜'; }
    }
    const wb = this.world;
    if (reason === 'defuse') {
      wb.bomb.visible = true;
      wb.bombLedMat.color.setHex(0x33ff77);
      wb.bombGlowMat.color.setHex(0x33ff77); wb.bombGlowMat.opacity = 0.35;
    } else {
      wb.bomb.visible = false;
    }

    const playerWon = p.team === winnerTeam;
    const matchOver = this.scores.blue >= SCORE_TO_WIN || this.scores.red >= SCORE_TO_WIN;
    const summary = {
      roundNumber: this.roundNumber, winnerTeam, playerWon, reason, reasonTitle, reasonText,
      scoreBlue: this.scores.blue, scoreRed: this.scores.red,
      blueSide: this.blueSide, playerSide: this.blueSide,
      lines: p.roundIncomeSummary, totalIncome: p.roundIncomeTotal,
      killReward: p.roundKillReward, kills: p.roundKills,
      matchOver, matchPoint: this.scores[winnerTeam] >= SCORE_TO_WIN - 1,
      scoreToWin: SCORE_TO_WIN,
      mvp: mvp ? { id: mvp.id, name: mvp.name, team: mvp.team, kills: mvp.roundKills, damage: Math.round(mvp.roundDamage || 0) } : null,
      playerClutch,
      playerStats: {
        kills: track.playerKills, deaths: track.playerDeaths, damage: Math.round(track.playerDamage),
        headshots: track.playerHeadshots, multiBest: track.multiBest,
        shots: track.playerShots, hits: track.playerHits,
      },
      firstBlood: this._firstBloodDone === true && this.player.roundFirstBlood === true,
      planted: wasPlanted, site: this.bomb.site,
    };
    this.roundHistory.push({
      roundNumber: this.roundNumber, winnerTeam, reason, blueSide: this.blueSide,
      scores: { blue: this.scores.blue, red: this.scores.red },
      mvp: summary.mvp ? summary.mvp.name : null,
      playerKills: track.playerKills, playerDeaths: track.playerDeaths,
      playerWon, planted: wasPlanted, site: this.bomb.site,
    });
    this.roundEndTimer = 5.6;
    this.roundEndInfo = summary;
    this.lastRoundSummary = summary;
    this.hud?.onRoundEnd(summary);
    if (playerWon) this.audio.roundWin(); else this.audio.roundLose();
  }

  advanceRound() {
    if (this.phase !== 'roundEnd') return;
    if (this.scores.blue >= SCORE_TO_WIN || this.scores.red >= SCORE_TO_WIN) {
      this.finishMatch();
      return;
    }
    if (this.roundNumber === HALF_ROUNDS) {
      this.blueSide = otherSide(this.blueSide);
      this.halfSwapFlag = true;
    }
    this.roundNumber++;
    this.startRound();
  }

  finishMatch() {
    this.phase = 'matchEnd';
    const winnerTeam = this.scores.blue >= SCORE_TO_WIN ? 'blue' : 'red';
    this.world.setBarriersVisible(false);
    this.clearGrenades();
    const scoreboard = this.getScoreboard();
    const playerRow = scoreboard.find(r => r.id === this.player.id);
    const info = {
      winnerTeam, playerWon: winnerTeam === 'blue',
      scoreBlue: this.scores.blue, scoreRed: this.scores.red,
      playerKills: this.player.kills, playerDeaths: this.player.deaths,
      roundsPlayed: this.roundNumber,
      scoreToWin: SCORE_TO_WIN,
      difficulty: this.difficulty,
      playerStats: playerRow ? { ...playerRow } : null,
      mvp: scoreboard.length ? { ...scoreboard[0] } : null,
      scoreboard,
      history: this.roundHistory.slice(),
    };
    this.matchEndInfo = info;
    this.hud?.onMatchEnd(info);
    this.audio.matchEnd(info.playerWon);
  }

  // Aggregated per-agent scoreboard sorted by impact score. Used by the match
  // end overlay and available to tests / tooling.
  getScoreboard() {
    const rows = this.allAgents.map((a) => {
      const s = a.stats || this._blankStats();
      const score = impactScore(s);
      return {
        id: a.id, name: a.name, team: a.team, isPlayer: !!a.isPlayer,
        kills: a.kills, deaths: a.deaths, assists: 0,
        kd: kdRatio(a.kills, a.deaths),
        headshots: s.headshots, damageDealt: Math.round(s.damageDealt), damageTaken: Math.round(s.damageTaken),
        shotsFired: s.shotsFired, shotsHit: s.shotsHit,
        accuracy: accuracyPct(s.shotsHit, s.shotsFired),
        plants: s.plants, defuses: s.defuses, firstBloods: s.firstBloods, clutches: s.clutches,
        aces: s.aces, multiKills: s.multiKills, mvps: s.mvps,
        moneyEarned: s.moneyEarned, score,
        killsByWeapon: { ...s.killsByWeapon },
      };
    });
    rows.sort((x, y) => y.score - x.score || y.kills - x.kills || x.deaths - y.deaths);
    return rows;
  }
}

function _resetPerRoundExtras(b) {
  b.speed = 0; b.lastShotTime = -99; b.defusing = false;
}

// re-export for convenience in main
export { spreadDir };
