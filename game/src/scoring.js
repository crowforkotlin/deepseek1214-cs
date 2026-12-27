// ---------------------------------------------------------------------------
// Pure scoring / achievement helpers shared by Game and HUD. Keeping these
// functions free of scene or DOM state makes them easy to unit test and reuse.
// ---------------------------------------------------------------------------

export const MULTIKILL_WINDOW_DEFAULT = 4.0;

// Number of consecutive kills inside `window` seconds, ending at `now`.
// `times` is expected to be sorted ascending (kill order).
export function chainLength(times, now, window = MULTIKILL_WINDOW_DEFAULT) {
  if (!Array.isArray(times) || !times.length) return 0;
  let n = 0;
  for (let i = times.length - 1; i >= 0; i--) {
    if (now - times[i] > window) break;
    n++;
  }
  return n;
}

// Trim a kill-time list to the active chain window (returns a new array).
export function pruneKillTimes(times, now, window = MULTIKILL_WINDOW_DEFAULT) {
  if (!Array.isArray(times) || !times.length) return [];
  let start = 0;
  while (start < times.length && now - times[start] > window) start++;
  return times.slice(start);
}

// Round MVP: highest score on the winning team. Score rewards kills, damage,
// objective actions and surviving the round.
export function mvpScore(agent, { reason = 'elimination', extraAgent = null, bomb = null } = {}) {
  if (!agent) return -Infinity;
  let score = (agent.roundKills || 0) * 2 + (agent.roundDamage || 0) / 100;
  if (reason === 'defuse' && extraAgent === agent) score += 3;
  if (bomb && bomb.planterId === agent.id) {
    if (reason === 'explosion') score += 2;
    else if (reason === 'elimination' && bomb.planted) score += 1.5;
  }
  if (agent.alive) score += 0.5;
  return score;
}

export function pickMvp(agents, winnerTeam, opts = {}) {
  let best = null, bestScore = -Infinity;
  for (const a of agents) {
    if (a.team !== winnerTeam) continue;
    const s = mvpScore(a, opts);
    if (s > bestScore) { bestScore = s; best = a; }
  }
  return best;
}

// Clutch: the player (blue team) wins the round after having been the last
// surviving teammate against at least two opponents (`armed` is set by the
// game the moment that condition becomes true).
export function isClutch({ playerTeam, winnerTeam, playerAlive, armed }) {
  return playerTeam === 'blue' && winnerTeam === playerTeam && !!playerAlive && !!armed;
}

// Composite impact score used for scoreboard ordering.
export function impactScore(stats) {
  if (!stats) return 0;
  return Math.round(
    (stats.kills || 0) * 2 +
    (stats.damageDealt || 0) / 100 +
    (stats.firstBloods || 0) * 0.5 +
    (stats.clutches || 0) * 2 +
    (stats.aces || 0) * 2 +
    (stats.plants || 0) +
    (stats.defuses || 0) +
    (stats.mvps || 0),
  );
}

// K/D ratio rounded to two decimals; deaths=0 returns kills (not Infinity).
export function kdRatio(kills, deaths) {
  const k = Math.max(0, kills || 0), d = Math.max(0, deaths || 0);
  return d > 0 ? Math.round((k / d) * 100) / 100 : k;
}

// Accuracy percentage rounded to one decimal.
export function accuracyPct(hits, shots) {
  const s = Math.max(0, shots || 0), h = Math.max(0, Math.min(s, hits || 0));
  return s > 0 ? Math.round((h / s) * 1000) / 10 : 0;
}
