// ---------------------------------------------------------------------------
// Bot AI: perception (FOV, LOS, smoke, flashes), aiming with reaction delay
// and smoothing, burst fire, objective play (plant / retake / defuse), path
// following via A*, purchasing, grenades and fire avoidance.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { WEAPONS, GRENADES, DIFFICULTY, PLANT_TIME, CHAR_RADIUS } from './config.js';
import {
  findPath, findSpotNear, losClear, moveCircle, siteAt, faceYaw, SITES,
  DEFEND_POSTS, SPAWN_BOUNDS, collidesCircle, raycastWorld,
} from './map.js';

// Difficulty preset for the active match (falls back to veteran defaults so
// unit tests that construct bots without a Game still work).
function presetOf(game) {
  return (game && typeof game.getDifficulty === 'function' && game.getDifficulty()) || null;
}
const DEFAULT_PRESET = { reactionMul: 1, aimErrMul: 1, turnMul: 1, settleMul: 1, burstMul: 1, nadeChance: 0.8 };

const DEFEND_FLEX = { x: 35, z: 15, yaw: Math.PI, name: '中路' };
// Planned approach routes (cell centres) so attackers use the map's real lanes
// instead of every route collapsing into the shortest mid path.
const ATTACK_ROUTES = {
  A: [
    [{ x: 61, z: 45 }, { x: 61, z: 25 }],       // A long
    [{ x: 35, z: 29 }, { x: 51, z: 29 }],       // mid -> A short
  ],
  B: [
    [{ x: 11, z: 47 }, { x: 11, z: 35 }, { x: 9, z: 21 }], // B lane
    [{ x: 35, z: 35 }, { x: 21, z: 31 }],                  // mid -> B doors
  ],
};
const SITE_ENTRANCES = {
  A: [{ x: 60, z: 19 }, { x: 51, z: 19 }],
  B: [{ x: 11, z: 19 }, { x: 20, z: 17 }],
};

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
function turnToward(cur, target, maxStep) {
  const d = wrapAngle(target - cur);
  if (Math.abs(d) <= maxStep) return target;
  return cur + Math.sign(d) * maxStep;
}
function forwardVec(yaw, pitch, out) {
  const cp = Math.cos(pitch);
  out.x = -Math.sin(yaw) * cp; out.y = Math.sin(pitch); out.z = -Math.cos(yaw) * cp;
  return out;
}
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function botGunId(bot) { return bot.primary || bot.pistol || 'p9'; }
export function botGun(bot) { return WEAPONS[botGunId(bot)]; }
export function botAmmo(bot) { return bot.primary ? bot.ammo.primary : bot.ammo.pistol; }

// ---------------------------------------------------------------------------
// Round setup & plans
// ---------------------------------------------------------------------------
export function setupRoundAgent(bot, game) {
  const side = game.sideOf(bot.team);
  const ai = {
    side,
    buyAt: 0.5 + Math.random() * 2.0,
    bought: false,
    firstLive: true,
    state: 'buy',
    attackSite: null,
    isPlanter: false,
    plantSpot: null,
    escortSpot: null,
    route: [],
    routeIdx: 0,
    finalGoal: null,
    defendPost: null,
    holdYaw: 0,
    goal: { x: bot.x, z: bot.z },
    path: [],
    pathIdx: 0,
    repathTimer: 0,
    stuckTimer: 0,
    visibleTargetId: null,
    targetId: null,
    lastSeen: null,
    lastSeenTime: -99,
    reactionTimer: 0,
    reactionDelay: 0.45,
    settleT: 0,
    trackId: null, trackX: 0, trackZ: 0, trackY: 1.1,
    noisePhase: Math.random() * 20,
    aimKick: 0,
    fireTimer: 0,
    burstLeft: 0,
    burstCooldown: 0,
    reloadTimer: 0,
    strafeDir: Math.random() > 0.5 ? 1 : -1,
    strafeTimer: 0.3 + Math.random() * 0.6,
    planting: false,
    plantTimer: 0,
    defusing: false,
    isBotDefuser: false,
    bombReacted: false,
    heardPos: null,
    heardTime: -99,
    hurtAt: -99,
    hurtFrom: null,
    nadeCooldown: 3.5 + Math.random() * 5,
    blindTimer: 0,
    scanPhase: Math.random() * 10,
    speed: 0,
    postArrived: false,
    escapeTimer: 0,
    retreatTimer: 0,
    retreatCooldown: 0,
    retreatFrom: null,
    retreatSpot: null,
    retreatPrevGoal: null,
    retreatPrevState: 'advance',
  };
  bot.ai = ai;
  bot.yaw = SPAWN_BOUNDS[side].yaw;
  bot.pitch = 0;
  bot.speed = 0;
  bot.gunId = 'p9';
}

function pickPostForBot(teamBots, idx, n) {
  // 2 anchors per site + flex for the fifth bot
  const order = [
    DEFEND_POSTS.A[0], DEFEND_POSTS.B[0], DEFEND_POSTS.A[1], DEFEND_POSTS.B[1], DEFEND_FLEX,
  ];
  return order[idx % order.length];
}

export function assignRoundPlan(game) {
  for (const team of ['blue', 'red']) {
    const teamBots = game.bots.filter(b => b.team === team);
    const side = game.sideOf(team);
    if (side === 'attack') {
      const n = teamBots.length;
      let pattern;
      const r = Math.random();
      if (n <= 4) {
        if (r < 0.42) pattern = ['A', 'A', 'B', 'B'];
        else if (r < 0.66) pattern = ['A', 'A', 'A', 'B'];
        else if (r < 0.90) pattern = ['A', 'B', 'B', 'B'];
        else pattern = Math.random() < 0.5 ? ['A', 'A', 'A', 'A'] : ['B', 'B', 'B', 'B'];
      } else {
        if (r < 0.42) pattern = ['A', 'A', 'A', 'B', 'B'];
        else if (r < 0.84) pattern = ['A', 'A', 'B', 'B', 'B'];
        else if (r < 0.92) pattern = ['A', 'A', 'A', 'A', 'B'];
        else pattern = ['A', 'B', 'B', 'B', 'B'];
      }
      shuffle(pattern);
      const siteCount = { A: 0, B: 0 };
      teamBots.forEach((bot, i) => {
        const ai = bot.ai;
        const site = pattern[i] || 'A';
        const siteDef = SITES[site];
        // Spread plant spots across groups, preferring the primary spot.
        const spot = siteDef.plantSpots[siteCount[site] === 0 ? (Math.random() < 0.55 ? 0 : 1 + Math.floor(Math.random() * 2)) : 0];
        siteCount[site]++;
        ai.attackSite = site;
        ai.plantSpot = { x: spot.x, z: spot.z };
        ai.isPlanter = false;
        ai.escortSpot = null;
      });
      // Pick one planter per site among bots assigned to it.
      for (const s of ['A', 'B']) {
        const group = teamBots.filter(b => b.ai.attackSite === s);
        if (!group.length) continue;
        const planter = group[0];
        planter.ai.isPlanter = true;
        planter.ai.plantSpot = { ...SITES[s].plantSpots[Math.floor(Math.random() * 3)] };
        group.slice(1).forEach((b, k) => {
          const spot = findSpotNear(planter.ai.plantSpot.x, planter.ai.plantSpot.z, 3.0, 6.2, b.seed + k * 3 + game.roundNumber);
          b.ai.escortSpot = spot;
        });
        // Approach routes: A uses A long / A short, B uses B lane / B doors.
        const rts = ATTACK_ROUTES[s];
        const planterRoute = s === 'A' ? (Math.random() < 0.5 ? 0 : 1) : (Math.random() < 0.72 ? 0 : 1);
        group.forEach((b, gi) => {
          let ri;
          if (gi === 0) ri = planterRoute;
          else ri = Math.random() < 0.65 ? 1 - planterRoute : planterRoute;
          b.ai.route = rts[ri].map(p => ({ x: p.x, z: p.z }));
          b.ai.routeIdx = 0;
        });
        planter.ai.finalGoal = { x: planter.ai.plantSpot.x, z: planter.ai.plantSpot.z };
        group.slice(1).forEach(b => { b.ai.finalGoal = { x: b.ai.escortSpot.x, z: b.ai.escortSpot.z }; });
      }
    } else {
      teamBots.forEach((bot, i) => {
        const post = pickPostForBot(teamBots, i, teamBots.length);
        bot.ai.defendPost = { x: post.x, z: post.z, yaw: post.yaw, name: post.name };
        bot.ai.holdYaw = post.yaw;
        bot.ai.finalGoal = { x: post.x, z: post.z };
        bot.ai.route = []; bot.ai.routeIdx = 0;
      });
    }
  }
}

export function syncBotModelWeapon(bot) {
  bot.model.setWeapon(bot.primary || bot.pistol || 'p9');
}

// ---------------------------------------------------------------------------
// Purchasing
// ---------------------------------------------------------------------------
export function botBuy(bot, game) {
  const side = game.sideOf(bot.team);
  const buy = (id) => game.buyItem(bot, id).ok;
  if (bot.prefSniper && bot.money < 4750) {
    // Designated marksman saves for the Longbow instead of forcing a buy.
    bot.model.setWeapon(bot.primary || bot.pistol || 'p9');
    game.syncBotModelWeapon(bot);
    return;
  }
  // primary weapon
  if (bot.prefSniper && bot.money >= 4750) buy('longbow');
  else if (bot.prefShotgun && bot.money >= 1100 && bot.money < 2350) buy('breacher');
  else if (bot.money >= 3100 + 650) buy('ranger');
  else if (bot.money >= 2700 + 650) buy('vandal');
  else if (bot.money >= 1500 + 650) buy('viper');
  else if (bot.money >= 3100) buy('ranger');
  else if (bot.money >= 2700) buy('vandal');
  else if (bot.money >= 1500) buy('viper');
  else if (bot.prefShotgun && bot.money >= 1100) buy('breacher');
  else if (bot.money >= 700 && Math.random() < 0.3) buy('deagle');
  // armor
  if (bot.armor <= 0 && bot.money >= 650) buy('armor');
  // defuse kit for defenders
  if (side === 'defend' && !bot.kit && bot.money >= 400) buy('kit');
  // grenades
  for (const n of ['smoke', 'flash', 'he', 'molotov']) {
    if ((bot.nades[n] || 0) < 1 && bot.money >= GRENADES[n].price && Math.random() < 0.8) buy(n);
  }
  bot.gunId = botGunId(bot);
  game.syncBotModelWeapon(bot);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function setGoal(bot, game, x, z, state = 'advance') {
  const ai = bot.ai;
  ai.goal = { x, z };
  ai.path = findPath(bot.x, bot.z, x, z, CHAR_RADIUS);
  ai.pathIdx = 0;
  ai.state = state;
  ai.repathTimer = 0;
}

function distTo(bot, x, z) { return Math.hypot(x - bot.x, z - bot.z); }

function botEye(bot) { return { x: bot.x, y: 1.5, z: bot.z }; }

function setRouteGoal(bot, game) {
  const ai = bot.ai;
  if (ai.route && ai.routeIdx < ai.route.length) {
    const wp = ai.route[ai.routeIdx];
    setGoal(bot, game, wp.x, wp.z, 'advance');
  } else {
    const fg = ai.finalGoal || ai.goal;
    setGoal(bot, game, fg.x, fg.z, 'advance');
  }
}

function onLiveStart(bot, game) {
  const ai = bot.ai;
  ai.firstLive = false;
  const side = ai.side;
  if (side === 'attack') {
    ai.routeIdx = 0;
    setRouteGoal(bot, game);
  } else {
    ai.route = []; ai.routeIdx = 0;
    setGoal(bot, game, ai.defendPost.x, ai.defendPost.z, 'advance');
    ai.postArrived = false;
  }
  ai.state = 'advance';
}

// Reassign planters if the original planter died, per site group.
export function ensurePlanter(game) {
  if (game.phase !== 'live') return;
  const side = game.sideOf('blue'); // unused
  void side;
  for (const team of ['blue', 'red']) {
    if (game.sideOf(team) !== 'attack') continue;
    const teamBots = game.bots.filter(b => b.team === team && b.alive);
    if (!teamBots.length) continue;
    for (const s of ['A', 'B']) {
      const group = teamBots.filter(b => b.ai.attackSite === s);
      if (!group.length) continue;
      if (group.some(b => b.ai.isPlanter)) continue;
      // Choose the member closest to the site.
      let best = group[0], bestD = Infinity;
      for (const b of group) {
        const d = distTo(b, SITES[s].center.x, SITES[s].center.z);
        if (d < bestD) { bestD = d; best = b; }
      }
      best.ai.isPlanter = true;
      best.ai.planting = false; best.ai.plantTimer = 0;
      // Use nearest free plant spot.
      let spot = SITES[s].plantSpots[0], sd = Infinity;
      for (const p of SITES[s].plantSpots) {
        const d = distTo(best, p.x, p.z);
        if (d < sd) { sd = d; spot = p; }
      }
      best.ai.plantSpot = { x: spot.x, z: spot.z };
      best.ai.finalGoal = { x: spot.x, z: spot.z };
      best.ai.escortSpot = null;
      best.ai.route = []; best.ai.routeIdx = 0;
      if (best.ai.state !== 'advance' || Math.hypot(best.ai.goal.x - spot.x, best.ai.goal.z - spot.z) > 1.2) {
        setGoal(best, game, spot.x, spot.z, 'advance');
      }
    }
  }
}

function pickDefuser(game) {
  const defTeam = game.defendingTeam();
  const cands = game.bots.filter(b => b.alive && b.team === defTeam);
  if (!cands.length) return;
  if (cands.some(b => b.ai.isBotDefuser)) return;
  let best = null, bestScore = Infinity;
  for (const b of cands) {
    const d = distTo(b, game.bomb.x, game.bomb.z);
    const score = d - (b.kit ? 8 : 0);
    if (score < bestScore) { bestScore = score; best = b; }
  }
  if (!best) return;
  for (const b of cands) b.ai.isBotDefuser = (b === best);
  // Send the defuser straight to the bomb.
  if (!best.ai.defusing) {
    best.ai.route = []; best.ai.routeIdx = 0;
    best.ai.finalGoal = { x: game.bomb.x, z: game.bomb.z };
    setGoal(best, game, game.bomb.x, game.bomb.z, 'advance');
  }
}

export function onBotDefuserLost(game, deadBot) {
  if (game.phase !== 'planted') return;
  deadBot.ai.isBotDefuser = false;
  pickDefuser(game);
}

function reactToBomb(bot, game) {
  const ai = bot.ai;
  ai.bombReacted = true;
  ai.route = []; ai.routeIdx = 0;
  ai.planting = false; ai.plantTimer = 0;
  if (ai.defusing) { game.cancelDefuse(bot); ai.defusing = false; }
  const b = game.bomb;
  const siteDef = SITES[b.site] || SITES.A;
  if (ai.side === 'attack') {
    // Defend the bomb: take a spot around it and watch the bomb itself.
    const spot = findSpotNear(b.x, b.z, 2.8, 5.6, bot.seed + Math.floor(game.time), (px, pz) => game.isPointInFire(px, pz));
    ai.holdYaw = faceYaw(spot.x, spot.z, b.x, b.z);
    ai.escortSpot = spot;
    ai.finalGoal = { x: spot.x, z: spot.z };
    setGoal(bot, game, spot.x, spot.z, 'advance');
  } else {
    if (ai.isBotDefuser) {
      ai.finalGoal = { x: b.x, z: b.z };
      setGoal(bot, game, b.x, b.z, 'advance');
    } else {
      const spot = findSpotNear(b.x, b.z, 2.6, 5.2, bot.seed + Math.floor(game.time), (px, pz) => game.isPointInFire(px, pz));
      ai.holdYaw = faceYaw(spot.x, spot.z, b.x, b.z);
      ai.escortSpot = spot;
      ai.finalGoal = { x: spot.x, z: spot.z };
      setGoal(bot, game, spot.x, spot.z, 'advance');
    }
  }
}

function nearestEntrance(site, x, z) {
  const list = SITE_ENTRANCES[site] || SITE_ENTRANCES.A;
  let best = list[0], bd = Infinity;
  for (const e of list) {
    const d = (e.x - x) ** 2 + (e.z - z) ** 2;
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

export function onBombPlanted(game) {
  for (const bot of game.bots) {
    if (!bot.alive) continue;
    bot.ai.bombReacted = false;
  }
  pickDefuser(game);
  for (const bot of game.bots) {
    if (!bot.alive) continue;
    reactToBomb(bot, game);
  }
}

// ---------------------------------------------------------------------------
// Movement helpers
// ---------------------------------------------------------------------------
function moveWithSeparation(bot, game, dirX, dirZ, speed, dt) {
  let mx = dirX, mz = dirZ;
  const dl = Math.hypot(mx, mz);
  if (dl < 1e-4) return 0;
  mx /= dl; mz /= dl;
  // soft separation from other characters
  let sx = 0, sz = 0;
  for (const o of game.allAgents) {
    if (o === bot || !o.alive) continue;
    const dx = bot.x - o.x, dz = bot.z - o.z;
    const d = Math.hypot(dx, dz);
    if (d < 1.15 && d > 0.001) {
      const w = (1.15 - d) / 1.15;
      sx += (dx / d) * w; sz += (dz / d) * w;
    }
  }
  let tx = mx + sx * 0.85, tz = mz + sz * 0.85;
  const tl = Math.hypot(tx, tz);
  if (tl > 1e-4) { tx /= tl; tz /= tl; } else { tx = mx; tz = mz; }
  const align = tx * mx + tz * mz;
  const scale = align > 0 ? Math.max(0.35, align) : 0.55;
  const step = speed * dt * scale;
  const bx = bot.x, bz = bot.z;
  moveCircle(bot, tx * step, tz * step, CHAR_RADIUS);
  const moved = Math.hypot(bot.x - bx, bot.z - bz);
  // stuck detection
  if (step > 0.01) {
    if (moved < step * 0.35) bot.ai.stuckTimer += dt;
    else bot.ai.stuckTimer = Math.max(0, bot.ai.stuckTimer - dt * 1.5);
    if (bot.ai.stuckTimer > 0.65) {
      bot.ai.stuckTimer = 0;
      const g = bot.ai.goal;
      if (g) {
        bot.ai.path = findPath(bot.x, bot.z, g.x, g.z, CHAR_RADIUS);
        bot.ai.pathIdx = 0;
      }
      // nudge perpendicular
      const px = -tz, pz = tx;
      moveCircle(bot, px * 0.2 * (Math.random() > 0.5 ? 1 : -1), pz * 0.2 * (Math.random() > 0.5 ? 1 : -1), CHAR_RADIUS);
    }
  }
  return moved / Math.max(dt, 1e-4);
}

function followPath(bot, game, dt, speed) {
  const ai = bot.ai;
  const g = ai.goal;
  if (!g) return 0;
  // skip reached waypoints
  while (ai.pathIdx < ai.path.length) {
    const wp = ai.path[ai.pathIdx];
    if (Math.hypot(wp.x - bot.x, wp.z - bot.z) < 0.55) ai.pathIdx++;
    else break;
  }
  // repath if finished but still far
  ai.repathTimer -= dt;
  if (ai.pathIdx >= ai.path.length) {
    const dGoal = distTo(bot, g.x, g.z);
    if (dGoal > 0.9 && ai.repathTimer <= 0) {
      ai.path = findPath(bot.x, bot.z, g.x, g.z, CHAR_RADIUS);
      ai.pathIdx = 0; ai.repathTimer = 0.6;
    }
    if (ai.pathIdx >= ai.path.length) return 0;
  }
  const wp = ai.path[ai.pathIdx];
  const dx = wp.x - bot.x, dz = wp.z - bot.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-4) return 0;
  return moveWithSeparation(bot, game, dx / d, dz / d, speed, dt);
}

function botLookDir(bot) {
  return { x: -Math.sin(bot.yaw), z: -Math.cos(bot.yaw) };
}

// Direction toward the next waypoint on the bot's current path, advancing
// past waypoints that have been reached. Returns null when no path remains.
function steerAlongPath(bot, game, dt) {
  const ai = bot.ai;
  if (!ai.goal) return null;
  ai.repathTimer -= dt;
  // Skip reached waypoints, then repath if the list is exhausted but the
  // goal has not actually been reached (mirrors followPath's behaviour so a
  // bot steering during combat never stalls on a consumed path).
  while (ai.pathIdx < ai.path.length) {
    const wp = ai.path[ai.pathIdx];
    if (Math.hypot(wp.x - bot.x, wp.z - bot.z) < 0.55) { ai.pathIdx++; continue; }
    break;
  }
  if (ai.pathIdx >= ai.path.length) {
    const dGoal = distTo(bot, ai.goal.x, ai.goal.z);
    if (dGoal <= 0.9) return null;
    // Throttle repaths: a bot steering through combat re-evaluates its route
    // at most every 0.6s so an unreachable goal cannot trigger A* every tick.
    if (ai.repathTimer <= 0) {
      ai.path = findPath(bot.x, bot.z, ai.goal.x, ai.goal.z, CHAR_RADIUS);
      ai.pathIdx = 0; ai.repathTimer = 0.6;
    }
    if (ai.pathIdx >= ai.path.length) return null;
  }
  const wp = ai.path[ai.pathIdx];
  const dx = wp.x - bot.x, dz = wp.z - bot.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-4) return null;
  return { x: dx / d, z: dz / d };
}

// ---------------------------------------------------------------------------
// Cover-aware combat helpers
// ---------------------------------------------------------------------------
// A spot (x,z) gives cover from an enemy at (ex,ez) when a ray at chest height
// from the enemy to the spot is blocked by world geometry.
function isCoveredFrom(x, z, ex, ez) {
  const dx = x - ex, dz = z - ez;
  const len = Math.hypot(dx, dz);
  if (len < 1.5) return false;
  const r = raycastWorld(ex, 1.45, ez, dx / len, 0, dz / len, len);
  return r.hit && r.t < len - 0.25;
}

// Choose a strafe direction (+1 = right of the enemy->bot axis, -1 = left)
// that moves toward a position with cover from the enemy. Returns 0 if
// neither side looks better.
function pickCoverStrafeSide(bot, target) {
  const dx = target.x - bot.x, dz = target.z - bot.z;
  const d = Math.hypot(dx, dz) || 1;
  const px = -dz / d, pz = dx / d;
  const probe = 2.6;
  // A probe point inside a wall is not useful cover: the bot cannot walk there.
  const rx = bot.x + px * probe, rz = bot.z + pz * probe;
  const lx = bot.x - px * probe, lz = bot.z - pz * probe;
  const rightCovered = !collidesCircle(rx, rz, CHAR_RADIUS) && isCoveredFrom(rx, rz, target.x, target.z);
  const leftCovered = !collidesCircle(lx, lz, CHAR_RADIUS) && isCoveredFrom(lx, lz, target.x, target.z);
  if (rightCovered && !leftCovered) return 1;
  if (leftCovered && !rightCovered) return -1;
  return 0;
}

// Find a nearby spot that breaks line of sight from a threat direction and is
// reachable on foot. Returns { x, z } or null.
function findRetreatSpot(bot, game, threatX, threatZ) {
  let best = null, bestScore = -Infinity;
  for (let k = 0; k < 12; k++) {
    const ang = (k / 12) * Math.PI * 2 + bot.seed * 0.7;
    for (const dist of [2.6, 4.2]) {
      const x = bot.x + Math.cos(ang) * dist;
      const z = bot.z + Math.sin(ang) * dist;
      if (collidesCircle(x, z, CHAR_RADIUS + 0.05)) continue;
      if (game.isPointInFire && game.isPointInFire(x, z)) continue;
      // The spot must not be visible from the threat position.
      const dx = threatX - x, dz = threatZ - z;
      const len = Math.hypot(dx, dz);
      if (len < 2) continue;
      const hit = raycastWorld(x, 1.2, z, dx / len, 0, dz / len, len);
      const covered = hit.hit && hit.t < len - 0.4;
      if (!covered) continue;
      // Prefer cover that is close and away from the threat.
      const away = (x - bot.x) * (bot.x - threatX) + (z - bot.z) * (bot.z - threatZ);
      const score = -dist * 0.6 + away * 0.05;
      if (score > bestScore) { bestScore = score; best = { x, z }; }
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Perception & aiming
// ---------------------------------------------------------------------------
function updatePerception(bot, game, dt) {
  const ai = bot.ai;
  ai.blindTimer = Math.max(0, ai.blindTimer - dt);
  let best = null, bestScore = Infinity;
  if (ai.blindTimer <= 0) {
    const look = botLookDir(bot);
    for (const e of game.allAgents) {
      if (!e.alive || e.team === bot.team) continue;
      const dx = e.x - bot.x, dz = e.z - bot.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 75) continue;
      if (dist > 3.4) {
        const dot = (look.x * dx + look.z * dz) / Math.max(0.001, dist);
        if (dot < 0.0) continue; // ~180° total field of view
      }
      // Line of sight to chest (or head)
      const chestY = e.isPlayer ? (e.jumpY + Math.max(0.85, e.eyeHeight - 0.32)) : 1.15;
      let clear = losClear(bot.x, 1.5, bot.z, e.x, chestY, e.z);
      if (!clear) clear = losClear(bot.x, 1.5, bot.z, e.x, e.isPlayer ? e.jumpY + e.eyeHeight : 1.62, e.z);
      if (!clear) continue;
      if (game.isSmokeBlocked(bot.x, bot.z, e.x, e.z)) continue;
      const score = dist + (ai.targetId === e.id ? -2.5 : 0);
      if (score < bestScore) { bestScore = score; best = e; }
    }
  }
  if (best) {
    if (ai.visibleTargetId !== best.id) {
      ai.visibleTargetId = best.id;
      const preset = presetOf(game) || DEFAULT_PRESET;
      ai.reactionDelay = (DIFFICULTY.reactionMin + Math.random() * (DIFFICULTY.reactionMax - DIFFICULTY.reactionMin)) * (bot.reactionMul || 1);
      ai.reactionTimer = ai.reactionDelay;
      ai.settleT = 0;
      ai.burstLeft = 0;
      ai.burstCooldown = (0.32 + Math.random() * 0.3) * preset.settleMul; // extra beat to settle before the first burst
      ai.noisePhase = Math.random() * 20;
      ai.trackId = null;
    }
    ai.targetId = best.id;
    ai.lastSeen = { x: best.x, z: best.z };
    ai.lastSeenTime = game.time;
    ai.reactionTimer = Math.max(0, ai.reactionTimer - dt);
    ai.settleT += dt;
  } else {
    ai.visibleTargetId = null;
    if (ai.targetId && game.time - ai.lastSeenTime > 4.5) ai.targetId = null;
  }
  // being hit reveals a rough direction
  if (ai.hurtAt > 0 && game.time - ai.hurtAt < 0.4 && ai.hurtFrom) {
    if (game.time - ai.lastSeenTime > 1.2) {
      ai.lastSeen = { x: ai.hurtFrom.x + (Math.random() - 0.5) * 1.5, z: ai.hurtFrom.z + (Math.random() - 0.5) * 1.5 };
      ai.lastSeenTime = Math.min(game.time, ai.hurtAt + 0.25);
      if (!ai.targetId) ai.targetId = ai.hurtFrom.id;
    }
  }
}

function updateAimAtTarget(bot, game, target, dt) {
  const ai = bot.ai;
  const eyeTarget = target.isPlayer
    ? target.jumpY + Math.max(0.8, target.eyeHeight - 0.33) + (bot.aimHeightBias || 0)
    : 1.02 + (bot.aimHeightBias || 0);
  // Track a slightly lagged copy of the target position, so strafing makes
  // bots trail behind; jumping/crouching also takes a moment to follow.
  if (ai.trackId !== target.id) {
    ai.trackId = target.id; ai.trackX = target.x; ai.trackZ = target.z; ai.trackY = eyeTarget;
  } else {
    const k = Math.min(1, dt * 5.2);
    ai.trackX += (target.x - ai.trackX) * k;
    ai.trackZ += (target.z - ai.trackZ) * k;
    ai.trackY += (eyeTarget - ai.trackY) * Math.min(1, dt * 3.5);
  }
  const dx = ai.trackX - bot.x, dz = ai.trackZ - bot.z;
  const dist = Math.hypot(dx, dz);
  const trueYaw = Math.atan2(-dx, -dz);
  const truePitch = Math.atan2(ai.trackY - 1.5, Math.max(0.4, dist));
  // smooth noise wobble (decays as the bot settles on target)
  const preset = presetOf(game) || DEFAULT_PRESET;
  let amp = DIFFICULTY.aimErrorSettle + (DIFFICULTY.aimErrorStart - DIFFICULTY.aimErrorSettle) * Math.exp(-DIFFICULTY.aimErrorDecay * ai.settleT * preset.settleMul);
  const weapon = botGun(bot);
  if (weapon.cls === 'sniper') amp *= 0.55;
  // bot.aimErrMul already includes the difficulty preset scaling applied in
  // Game._applyDifficultyToBot, so it is not multiplied again here.
  amp *= (bot.aimErrMul || 1);
  ai.noisePhase += dt * (2.3 + (bot.seed % 5) * 0.11);
  const ph = ai.noisePhase;
  const errYaw = amp * (Math.sin(ph * 1.7 + bot.seed) * 0.62 + Math.sin(ph * 3.3 + 1.4) * 0.38);
  const errPitch = amp * 0.5 * (Math.sin(ph * 2.3 + 0.6) * 0.6 + Math.sin(ph * 4.1 + bot.seed) * 0.4);
  ai.aimKick = Math.max(0, ai.aimKick - dt * 0.11);
  const wantYaw = trueYaw + errYaw;
  const wantPitch = truePitch + errPitch + ai.aimKick;
  const tr = (bot.turnRate || 5.2) * dt;
  bot.yaw = turnToward(bot.yaw, wantYaw, tr);
  bot.pitch = turnToward(bot.pitch, Math.max(-1.2, Math.min(1.2, wantPitch)), tr * 0.9);
  return { trueYaw, truePitch, dist };
}

function aimAtPoint(bot, x, y, z, dt, rateMul = 1) {
  const dx = x - bot.x, dz = z - bot.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.05) return;
  const wantYaw = Math.atan2(-dx, -dz);
  const wantPitch = Math.atan2(y - 1.5, Math.max(0.4, dist));
  const tr = (bot.turnRate || 5.2) * dt * rateMul;
  bot.yaw = turnToward(bot.yaw, wantYaw, tr);
  bot.pitch = turnToward(bot.pitch, Math.max(-1.1, Math.min(1.1, wantPitch)), tr * 0.9);
}

function tryReload(bot, game) {
  const ai = bot.ai;
  if (ai.reloadTimer > 0) return;
  const weapon = botGun(bot);
  const ammo = botAmmo(bot);
  if (!ammo || weapon.cls === 'knife') return;
  if (ammo.mag >= weapon.mag || ammo.reserve <= 0) return;
  ai.reloadTimer = weapon.reload;
  ai.reloadTotal = weapon.reload;
  ai.reloading = true;
  ai.planting = false; ai.plantTimer = 0;
}

function finishReload(bot) {
  const ai = bot.ai;
  const weapon = botGun(bot);
  const ammo = botAmmo(bot);
  const need = weapon.mag - ammo.mag;
  const take = Math.min(need, ammo.reserve);
  ammo.mag += take; ammo.reserve -= take;
  ai.reloadTimer = 0; ai.reloading = false;
}

function handleAmmoEmpty(bot) {
  // drop empty primary and fall back to pistol
  if (bot.primary && bot.ammo.primary && bot.ammo.primary.mag <= 0 && bot.ammo.primary.reserve <= 0) {
    bot.primary = null;
    bot.model.setWeapon(bot.pistol || 'p9');
    bot.ai.burstLeft = 0;
  }
}

// ---------------------------------------------------------------------------
// Grenade use
// ---------------------------------------------------------------------------
function maybeThrowGrenade(bot, game) {
  const ai = bot.ai;
  if (ai.nadeCooldown > 0 || ai.blindTimer > 0 || ai.planting || ai.defusing) return;
  if (game.time - ai.lastSeenTime > 2.4 || !ai.lastSeen) return;
  if (ai.visibleTargetId) return; // only lob when target is behind cover / lost
  const d = Math.hypot(ai.lastSeen.x - bot.x, ai.lastSeen.z - bot.z);
  if (d < 6.5 || d > 24) return;
  // Don't nade through a clear line (visible target would be shot instead)
  const tx = ai.lastSeen.x, tz = ai.lastSeen.z;
  // Pick a grenade
  const owned = ['flash', 'he', 'molotov', 'smoke'].filter(n => (bot.nades?.[n] || 0) > 0);
  if (!owned.length) return;
  const preset = presetOf(game) || DEFAULT_PRESET;
  if (Math.random() > preset.nadeChance) return;
  // teammate safety for flash & HE
  let allyNear = false;
  for (const a of game.allAgents) {
    if (a === bot || !a.alive || a.team !== bot.team) continue;
    if (Math.hypot(a.x - tx, a.z - tz) < 7.5) { allyNear = true; break; }
  }
  // Smoke is the right tool to break a defender's sightline on the bomb or
  // when holding a choke point; avoid dropping smoke on top of a fire.
  const inFireAtTarget = game.activeFires && game.activeFires.some(f => Math.hypot(f.x - tx, f.z - tz) < f.radius + 1.0);
  const smokeUseful = !inFireAtTarget && (ai.side === 'defend' || game.phase === 'planted' || d >= 12);
  let type = null;
  for (const n of owned) {
    if (n === 'flash' && !allyNear && d >= 7 && d <= 18) { type = n; break; }
    if (n === 'he' && !allyNear && d >= 7.5 && d <= 21) { type = n; break; }
    if (n === 'molotov' && !allyNear && d >= 8 && d <= 20) { type = n; break; }
    if (n === 'smoke' && smokeUseful && d >= 9 && d <= 26) { type = n; break; }
  }
  if (!type) return;
  const look = botLookDir(bot);
  const ox = bot.x + look.x * 0.55, oz = bot.z + look.z * 0.55;
  if (collidesCircle(ox, oz, 0.12)) return;
  const oy = 1.55;
  // ballistic solve with a little scatter
  const g = 15;
  const ex = tx + (Math.random() - 0.5) * 1.6, ez = tz + (Math.random() - 0.5) * 1.6;
  const T = Math.max(0.75, Math.min(1.8, d / 15));
  const vx = (ex - ox) / T;
  const vz = (ez - oz) / T;
  const vy = (0.08 - oy + 0.5 * g * T * T) / T;
  game.throwGrenade(bot, type, { x: ox, y: oy, z: oz }, { x: vx, y: vy, z: vz });
  bot.nades[type]--;
  ai.nadeCooldown = (6.5 + Math.random() * 5) / Math.max(0.6, preset.nadeChance);
}

// ---------------------------------------------------------------------------
// Main per-bot update
// ---------------------------------------------------------------------------
const _dir = { x: 0, y: 0, z: 0 };

export function updateBot(bot, game, dt) {
  const ai = bot.ai;
  const model = bot.model;
  if (!bot.alive) {
    model.update(dt, { x: bot.x, z: bot.z, yaw: bot.yaw, pitch: 0, speed: 0, dead: true });
    return;
  }
  if (game.phase === 'buy') {
    if (!ai.bought && game.buyElapsed >= ai.buyAt) {
      ai.bought = true;
      botBuy(bot, game);
    }
    ai.scanPhase += dt;
    const side = game.sideOf(bot.team);
    bot.yaw = SPAWN_BOUNDS[side].yaw + Math.sin(ai.scanPhase * 0.75 + bot.seed) * 0.32;
    bot.pitch = 0;
    bot.speed = 0;
    model.update(dt, { x: bot.x, z: bot.z, yaw: bot.yaw, pitch: 0, speed: 0 });
    return;
  }
  if (game.phase === 'roundEnd' || game.phase === 'matchEnd') {
    bot.speed = 0;
    model.update(dt, { x: bot.x, z: bot.z, yaw: bot.yaw, pitch: 0, speed: 0 });
    return;
  }
  if (ai.firstLive) onLiveStart(bot, game);

  // timers
  ai.fireTimer = Math.max(0, ai.fireTimer - dt);
  ai.burstCooldown = Math.max(0, ai.burstCooldown - dt);
  ai.nadeCooldown = Math.max(0, ai.nadeCooldown - dt);
  ai.escapeTimer = Math.max(0, ai.escapeTimer - dt);
  if (ai.reloading) {
    ai.reloadTimer -= dt;
    if (ai.reloadTimer <= 0) finishReload(bot);
  }

  // Attackers can hear the rhythmic defuse beeps and turn toward the bomb.
  if (game.phase === 'planted' && ai.side === 'attack' && game.bomb.defuserId) {
    ai.heardPos = { x: game.bomb.x, z: game.bomb.z };
    ai.heardTime = game.time;
  }
  updatePerception(bot, game, dt);
  const target = ai.visibleTargetId ? game.getAgent(ai.visibleTargetId) : null;
  const hasVisible = !!(target && target.alive);
  const targetRecent = !!(ai.targetId && game.time - ai.lastSeenTime < 4.5);
  // A far-away target that is merely visible (e.g. across the map) must not
  // abort planting / defusing: only a close threat or fresh incoming fire
  // should break the action. Otherwise a distant peek makes bots oscillate
  // between planting and fighting until the round times out.
  const targetDist = hasVisible ? Math.hypot(target.x - bot.x, target.z - bot.z) : Infinity;
  const threatNear = (hasVisible && targetDist < 14) ||
    (game.time - ai.hurtAt < 0.6 && ai.hurtFrom && Math.hypot(ai.hurtFrom.x - bot.x, ai.hurtFrom.z - bot.z) < 22);

  // React to a fresh bomb plant
  if (game.phase === 'planted' && !ai.bombReacted) {
    reactToBomb(bot, game);
  }

  // ---- fire escape: drop everything and step out of flames
  let inFire = null;
  for (const f of game.activeFires) {
    if (Math.hypot(bot.x - f.x, bot.z - f.z) < f.radius + 0.25) { inFire = f; break; }
  }
  if (inFire) {
    if (ai.planting) { ai.planting = false; ai.plantTimer = 0; }
    if (ai.defusing) { game.cancelDefuse(bot); ai.defusing = false; }
    const dx = bot.x - inFire.x, dz = bot.z - inFire.z;
    const d = Math.hypot(dx, dz) || 1;
    let ex = dx / d, ez = dz / d;
    // If the direct escape is blocked by a wall, try routing around it.
    if (collidesCircle(bot.x + ex * 0.85, bot.z + ez * 0.85, CHAR_RADIUS)) {
      for (const ang of [Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2, Math.PI * 0.75, -Math.PI * 0.75]) {
        const c = Math.cos(ang), sn = Math.sin(ang);
        const nx = ex * c - ez * sn, nz = ex * sn + ez * c;
        if (!collidesCircle(bot.x + nx * 0.85, bot.z + nz * 0.85, CHAR_RADIUS)) { ex = nx; ez = nz; break; }
      }
    }
    ai.escapeTimer = 0.55;
    const sp = 5.2;
    // face where we run unless shooting
    const moved = moveWithSeparation(bot, game, ex, ez, sp, dt);
    bot.speed = moved;
    if (!hasVisible) {
      aimMoveDir(bot, ex, ez, dt);
      bot.pitch = 0;
    } else if (target) {
      updateAimAtTarget(bot, game, target, dt);
      botFight(bot, game, target, dt, ai._aimInfo);
    }
    simBotTimersExtras(bot, game, dt);
    model.update(dt, { x: bot.x, z: bot.z, yaw: bot.yaw, pitch: bot.pitch, speed: bot.speed });
    return;
  }

  const weapon = botGun(bot);
  const ammo = botAmmo(bot);
  ai._aimInfo = null;
  let handled = false;

  // ---- Defusing (defenders)
  if (game.phase === 'planted' && ai.side === 'defend' && ai.isBotDefuser) {
    const b = game.bomb;
    const dBomb = distTo(bot, b.x, b.z);
    if (ai.defusing) {
      if (threatNear || dBomb > 1.9) {
        game.cancelDefuse(bot); ai.defusing = false;
      } else {
        bot.speed = 0; bot.pitch = -0.55;
        const res = game.tickDefuse(bot, dt);
        if (game.phase === 'planted') {
          // stay kneeling
          const moved = moveWithSeparation(bot, game, 0, 0, 0, dt);
          void moved;
          model.update(dt, { x: bot.x, z: bot.z, yaw: bot.yaw, pitch: bot.pitch, speed: 0, planting: true });
          return;
        }
        return;
      }
    } else if (dBomb <= 1.4 && !threatNear) {
      if (game.startDefuse(bot)) {
        ai.defusing = true;
        bot.speed = 0; bot.pitch = -0.55;
        game.tickDefuse(bot, dt);
        if (game.phase === 'planted') {
          model.update(dt, { x: bot.x, z: bot.z, yaw: bot.yaw, pitch: bot.pitch, speed: 0, planting: true });
          return;
        }
        return;
      }
    }
  }

  // ---- Planting (attackers)
  if (game.phase === 'live' && ai.side === 'attack' && ai.isPlanter) {
    if (ai.planting) {
      if (threatNear) {
        ai.planting = false; ai.plantTimer = 0;
      } else {
        ai.plantTimer += dt;
        bot.speed = 0; bot.pitch = -0.48;
        if (Math.floor(ai.plantTimer * 4) !== Math.floor((ai.plantTimer - dt) * 4)) {
          // faint tick only if player is nearby
          const dp = Math.hypot(bot.x - game.player.x, bot.z - game.player.z);
          if (dp < 12) game.audio.tick();
        }
        if (ai.plantTimer >= PLANT_TIME) {
          ai.planting = false; ai.plantTimer = 0;
          const site = siteAt(bot.x, bot.z) || ai.attackSite || 'A';
          game.plantBomb(bot, site);
          bot.speed = 0;
          model.update(dt, { x: bot.x, z: bot.z, yaw: bot.yaw, pitch: 0, speed: 0 });
          return;
        }
        model.update(dt, { x: bot.x, z: bot.z, yaw: bot.yaw, pitch: bot.pitch, speed: 0, planting: true });
        return;
      }
    } else if (!threatNear && siteAt(bot.x, bot.z) && distTo(bot, ai.plantSpot.x, ai.plantSpot.z) <= 1.25) {
      ai.planting = true; ai.plantTimer = 0;
      bot.speed = 0; bot.pitch = -0.48;
      model.update(dt, { x: bot.x, z: bot.z, yaw: bot.yaw, pitch: bot.pitch, speed: 0, planting: true });
      return;
    }
  }

  // ---- Combat
  // A far-away visible enemy does not stop an attacker that is still on its
  // route: the bot keeps advancing along its path and only engages at close
  // range. Without this, a bot could strafe forever at the edge of its range
  // against a distant target (e.g. an idle player in spawn) and never reach
  // the site before the round clock expires.
  const farTargetWhileAdvancing = hasVisible && target && ai.side === 'attack' &&
    ai.state === 'advance' && (targetDist > 24 || (ai.isPlanter && game.phase === 'live' && targetDist > 14));
  if (hasVisible && target && !farTargetWhileAdvancing) {
    // Aim first
    const aimInfo = updateAimAtTarget(bot, game, target, dt);
    // Movement while fighting: strafe / keep range, biased toward cover.
    let speed = 0;
    const dx = target.x - bot.x, dz = target.z - bot.z;
    const d = Math.max(0.01, Math.hypot(dx, dz));
    const ux = dx / d, uz = dz / d;
    const cls = weapon.cls;
    const wantMin = cls === 'shotgun' ? 3.5 : cls === 'smg' ? 6 : cls === 'sniper' ? 11 : 7;
    const wantMax = cls === 'shotgun' ? 11 : cls === 'smg' ? 20 : cls === 'sniper' ? 48 : 30;
    ai.strafeTimer -= dt;
    if (ai.strafeTimer <= 0) {
      ai.strafeTimer = 0.45 + Math.random() * 0.75;
      // Prefer the side that puts a solid object between us and the enemy.
      const wantSide = pickCoverStrafeSide(bot, target);
      const r = Math.random();
      if (wantSide !== 0 && r < 0.62) ai.strafeDir = wantSide;
      else ai.strafeDir = r < 0.42 ? 1 : r < 0.84 ? -1 : 0;
    }
    const reloading = ai.reloading;
    // `escapeTimer` is set while fleeing fire and is NOT cleared when the
    // bot leaves the fire; if the bot is still in fire, the escape block
    // above already handles movement, so this branch must not freeze it.
    if (cls === 'sniper' && !reloading && d > 10 && d < 52) {
      // snipers plant their feet
      speed = 0;
    } else if (ai.escapeTimer > 0) {
      speed = 0;
    } else {
      const px = -uz, pz = ux;
      const strafe = reloading ? 0 : ai.strafeDir;
      let fx = 0, fz = 0;
      if (d > wantMax) { fx += ux; fz += uz; }
      else if (d < wantMin) { fx -= ux; fz -= uz; }
      fx += px * strafe * 0.95; fz += pz * strafe * 0.95;
      // Anti-stall: an attacker still advancing along its route keeps pushing
      // toward the next waypoint while trading fire, instead of standing in
      // place strafing forever against a far target. The same applies to the
      // designated defuser once the bomb is planted: the clock is ticking, so
      // pushing toward the bomb beats a prolonged long-range duel.
      let pushing = false;
      const mustPush = ai.side === 'attack'
        ? (ai.isPlanter && game.phase === 'live' && distTo(bot, ai.plantSpot.x, ai.plantSpot.z) > 1.25) ||
          (ai.state === 'advance' && ai.goal && (d > wantMax * 0.7 || (ai.isPlanter && game.phase === 'live')))
        : (game.phase === 'planted' && ai.isBotDefuser && d > 6);
      if (mustPush) {
        if (!ai.goal && ai.plantSpot) ai.goal = { x: ai.plantSpot.x, z: ai.plantSpot.z };
        const steer = steerAlongPath(bot, game, dt);
        if (steer) { fx += steer.x * 1.15; fz += steer.z * 1.15; pushing = true; }
      }
      const fl = Math.hypot(fx, fz);
      if (fl > 0.05) {
        fx /= fl; fz /= fl;
        const spd = (reloading ? 3.6 : (cls === 'pistol' ? 3.4 : 2.9)) * weapon.moveSpeed * (pushing ? 1.25 : 1);
        // avoid stepping into walls: test candidate
        const step = spd * dt;
        const moved = moveWithSeparation(bot, game, fx, fz, spd, dt);
        if (moved < step * 0.3) ai.strafeDir = -ai.strafeDir || 1;
        bot.speed = moved;
      } else bot.speed = 0;
    }
    if (speed === 0 && (cls === 'sniper' || ai.escapeTimer > 0)) bot.speed = 0;
    // shooting logic
    botFight(bot, game, target, dt, aimInfo, reloading);
    simBotTimersExtras(bot, game, dt);
    model.update(dt, { x: bot.x, z: bot.z, yaw: bot.yaw, pitch: bot.pitch, speed: bot.speed });
    return;
  }

  // ---- Reload if safe and low. A retreating bot that is low on health
  // breaks line of sight first and reloads behind cover instead of in the open.
  const hpFrac = bot.hp / 100;
  if (!ai.reloading && (ammo.mag <= 0 || (ammo.mag < Math.ceil(weapon.mag * 0.25) && !targetRecent))) {
    tryReload(bot, game);
  }
  handleAmmoEmpty(bot);
  if (ai.reloading && hasVisible) {
    // cancel reloading when an enemy pops up? better to finish/fight; keep reloading and retreat handled above
  }

  // If no visible target, aim at last seen / heard position or where we walk
  if (targetRecent && ai.lastSeen) {
    aimAtPoint(bot, ai.lastSeen.x, 1.15, ai.lastSeen.z, dt);
  } else if (ai.heardPos && game.time - ai.heardTime < 1.6) {
    aimAtPoint(bot, ai.heardPos.x, 1.3, ai.heardPos.z, dt, 0.8);
  }

  // ---- Low-health retreat: when hurt badly and no enemy is visible, fall
  // back to a nearby spot that breaks the attacker's line of sight, then
  // resume the objective after a short recovery window. A cooldown after each
  // retreat prevents ping-ponging between advance and retreat in place.
  ai.retreatCooldown = Math.max(0, ai.retreatCooldown - dt);
  if (hpFrac < 0.32 && ai.blindTimer <= 0 && ai.retreatTimer <= 0 && ai.retreatCooldown <= 0 &&
      !ai.planting && !ai.defusing && (game.phase === 'live' || game.phase === 'planted')) {
    if (ai.hurtFrom && game.time - ai.hurtAt < 3.0) {
      const cover = findRetreatSpot(bot, game, ai.hurtFrom.x, ai.hurtFrom.z);
      if (cover) {
        ai.retreatTimer = 3.0;
        ai.retreatFrom = { x: ai.hurtFrom.x, z: ai.hurtFrom.z };
        ai.retreatSpot = cover;
        ai.retreatPrevGoal = ai.goal ? { ...ai.goal } : null;
        ai.retreatPrevState = ai.state;
        setGoal(bot, game, cover.x, cover.z, 'retreat');
      }
    }
  }
  if (ai.retreatTimer > 0) {
    ai.retreatTimer -= dt;
    if (ai.state === 'retreat') {
      followPath(bot, game, dt, DIFFICULTY.moveSpeed * weapon.moveSpeed * 1.05);
      const spot = ai.retreatSpot;
      if (spot && distTo(bot, spot.x, spot.z) <= 0.8) {
        // Reached cover: hold until recovered, then resume the previous plan.
        ai.retreatTimer = Math.min(ai.retreatTimer, 1.2);
      }
      if (ai.retreatTimer <= 0) {
        ai.retreatTimer = 0;
        ai.retreatCooldown = 5.0;
        ai.state = ai.retreatPrevState || 'advance';
        if (ai.retreatPrevGoal) {
          setGoal(bot, game, ai.retreatPrevGoal.x, ai.retreatPrevGoal.z, ai.state);
        } else {
          ai.state = 'advance';
        }
      }
      simBotTimersExtras(bot, game, dt);
      model.update(dt, { x: bot.x, z: bot.z, yaw: bot.yaw, pitch: bot.pitch, speed: bot.speed });
      return;
    }
    // Timer running but state was changed by something else (e.g. bomb
    // reaction) — drop the stale retreat marker instead of blocking new ones.
    ai.retreatTimer = 0;
    ai.retreatCooldown = 5.0;
  }

  // ---- Objective movement
  const g = ai.goal;
  const dGoal = g ? distTo(bot, g.x, g.z) : 0;

  // Attack: drop planting intent if we were displaced (safety)
  let moveSpeed = DIFFICULTY.moveSpeed * weapon.moveSpeed * (ai.blindTimer > 0 ? 0.65 : 1) * (ai.reloading ? 0.9 : 1);

  if (ai.state === 'advance' && g) {
    const moved = followPath(bot, game, dt, moveSpeed);
    bot.speed = moved;
    // Face travel direction unless aiming at recent threat
    if (!targetRecent && !(ai.heardPos && game.time - ai.heardTime < 1.2)) {
      const wp = ai.path[ai.pathIdx] || g;
      const dx = wp.x - bot.x, dz = wp.z - bot.z;
      if (Math.hypot(dx, dz) > 0.2) {
        const wantYaw = Math.atan2(-dx, -dz);
        bot.yaw = turnToward(bot.yaw, wantYaw, 7.5 * dt);
        bot.pitch = turnToward(bot.pitch, 0, 5 * dt);
      }
    }
    if (dGoal <= 1.05) {
      if (ai.route && ai.routeIdx < ai.route.length) {
        // reached an approach waypoint -> continue along the planned route
        ai.routeIdx++;
        setRouteGoal(bot, game);
      } else if (ai.side === 'defend') {
        ai.state = 'hold';
        ai.postArrived = true;
        ai.holdYaw = ai.defendPost ? ai.defendPost.yaw : bot.yaw;
      } else if (ai.planting) {
        // handled above
      } else {
        ai.state = 'hold';
        // Face the likely enemy entry while holding on site
        if (ai.side === 'attack' && game.phase === 'live') {
          const s = ai.attackSite;
          const ent = nearestEntrance(s, bot.x, bot.z);
          ai.holdYaw = faceYaw(bot.x, bot.z, ent.x, ent.z);
        }
      }
    }
  } else if (ai.state === 'hold') {
    bot.speed = 0;
    // Scan slowly around hold direction; check heard/last-seen above already moved aim
    if (!targetRecent && !(ai.heardPos && game.time - ai.heardTime < 1.6)) {
      ai.scanPhase += dt;
      const scanAmp = game.phase === 'planted' ? 0.2 : 0.42;
      const wantYaw = ai.holdYaw + Math.sin(ai.scanPhase * 0.65 + bot.seed) * scanAmp;
      bot.yaw = turnToward(bot.yaw, wrapAngle(wantYaw), 2.2 * dt);
      bot.pitch = turnToward(bot.pitch, 0, 3 * dt);
    }
    // Defenders: if goal drifted? nothing. Defuser in hold state must go to bomb
    if (game.phase === 'planted' && ai.side === 'defend' && ai.isBotDefuser && !ai.defusing) {
      setGoal(bot, game, game.bomb.x, game.bomb.z, 'advance');
    }
    // Attackers holding at site during live, waiting for planter (escort)
  } else {
    bot.speed = 0;
  }

  // periodic planter maintenance: if we are the planter & live & not at goal, make sure path exists
  if (game.phase === 'live' && ai.side === 'attack' && ai.isPlanter && ai.state === 'hold' && !ai.planting) {
    // if holding at plant spot, plant should have triggered above; otherwise re-path to plant spot
    if (distTo(bot, ai.plantSpot.x, ai.plantSpot.z) > 1.15) { ai.route = []; ai.routeIdx = 0; setGoal(bot, game, ai.plantSpot.x, ai.plantSpot.z, 'advance'); }
  }

  maybeThrowGrenade(bot, game);
  simBotTimersExtras(bot, game, dt);
  model.update(dt, { x: bot.x, z: bot.z, yaw: bot.yaw, pitch: bot.pitch, speed: bot.speed });
}

function simBotTimersExtras(bot, game, dt) {
  // naturally recover from flash
  const ai = bot.ai;
  if (ai.blindTimer > 0) {
    bot.speed *= 0.9;
  }
}

function aimMoveDir(bot, dx, dz, dt) {
  const wantYaw = Math.atan2(-dx, -dz);
  bot.yaw = turnToward(bot.yaw, wantYaw, 7.5 * dt);
}

function botFight(bot, game, target, dt, aimInfo, reloading) {
  const ai = bot.ai;
  const weapon = botGun(bot);
  const ammo = botAmmo(bot);
  if (reloading || ai.reloadTimer > 0) return;
  if (ai.blindTimer > 0) return;
  if (ai.reactionTimer > 0) return;
  if (!ammo) return;
  if (ammo.mag <= 0) {
    if (ammo.reserve > 0) tryReload(bot, game);
    else { handleAmmoEmpty(bot); if (!bot.primary) tryReload(bot, game); }
    return;
  }
  if (!aimInfo) return;
  // angular error between actual view direction and true target point
  const f = forwardVec(bot.yaw, bot.pitch, _dir);
  const dx = target.x - bot.x, dz = target.z - bot.z;
  const dist2d = Math.hypot(dx, dz);
  const ty = target.isPlayer ? target.jumpY + Math.max(0.8, target.eyeHeight - 0.33) : 1.1;
  const dy = ty - 1.5;
  const dl = Math.hypot(dx, dy, dz) || 1;
  const dot = (f.x * dx + f.y * dy + f.z * dz) / dl;
  const angleErr = Math.acos(Math.max(-1, Math.min(1, dot)));
  const cls = weapon.cls;
  const thr = cls === 'sniper' ? 0.045 : cls === 'shotgun' ? 0.16 : cls === 'pistol' ? 0.15 : 0.16;
  if (angleErr > thr) return;
  const maxRange = cls === 'shotgun' ? 17 : cls === 'pistol' ? 42 : cls === 'smg' ? 34 : 80;
  if (dist2d > maxRange) return;
  // start a burst if idle
  if (ai.burstLeft <= 0) {
    if (ai.burstCooldown > 0) return;
    ai.burstLeft = weapon.auto ? (DIFFICULTY.fireBurstMin + Math.floor(Math.random() * (DIFFICULTY.fireBurstMax - DIFFICULTY.fireBurstMin + 1))) : 1;
  }
  if (ai.fireTimer > 0) return;
  // fire
  let extraSpread;
  if (cls === 'sniper') extraSpread = bot.speed < 1.2 ? 0.006 : 0.06;
  else if (cls === 'shotgun') extraSpread = 0.018 + Math.min(0.032, bot.speed * 0.005);
  else extraSpread = 0.024 + Math.min(0.032, bot.speed * 0.006) + (ai.blindTimer > 0 ? 0.1 : 0);
  const dir = forwardVec(bot.yaw, bot.pitch, { x: 0, y: 0, z: 0 });
  const fired = game.botFire(bot, dir, weapon.spread + extraSpread);
  if (!fired) return;
  ai.fireTimer = 60 / weapon.rpm + (weapon.auto ? 0.015 : 0.04 + Math.random() * 0.07);
  ai.burstLeft--;
  if (ai.burstLeft <= 0) {
    ai.aimKick *= 0.55;
    const preset = presetOf(game) || DEFAULT_PRESET;
    ai.burstCooldown = (weapon.auto ? (0.36 + Math.random() * 0.4)
      : cls === 'sniper' ? 0.35 + Math.random() * 0.45
      : 0.3 + Math.random() * 0.4) * preset.burstMul;
  }
  ai.aimKick = Math.min(0.022, ai.aimKick + (cls === 'sniper' ? 0.003 : weapon.auto ? 0.0015 : 0.0035));
}

export function toggleBlind(bot, amount, duration) {
  const ai = bot.ai;
  if (amount <= 0.02) return;
  if (amount >= (ai.blindFactor || 0) * (ai.blindTimer > 0 ? 1 : 0)) {
    ai.blindTimer = Math.max(ai.blindTimer, duration);
    ai.blindFactor = amount;
  }
  ai.burstLeft = 0;
}

// Called by game when a sound happens near the bot.
export function hearNoise(bot, x, z, game) {
  const ai = bot.ai;
  if (!bot.alive || game.phase !== 'live' && game.phase !== 'planted') return;
  ai.heardPos = { x, z };
  ai.heardTime = game.time;
}
