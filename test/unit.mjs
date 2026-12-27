// ---------------------------------------------------------------------------
// Pure-logic unit tests (Node only, no browser): seeded RNG determinism and
// scoring / achievement helpers. Run with `node test/unit.mjs`.
// ---------------------------------------------------------------------------
import assert from 'node:assert/strict';
import { makeRng, hashSeed, installSeededRandom } from '../game/src/rng.js';
import {
  chainLength, pruneKillTimes, mvpScore, pickMvp, impactScore, kdRatio, accuracyPct, isClutch,
  MULTIKILL_WINDOW_DEFAULT,
} from '../game/src/scoring.js';
import { difficultyPreset, DIFFICULTY_PRESETS, DIFFICULTY_ORDER, fmtMoney, fmtTime, otherSide, otherTeam } from '../game/src/config.js';

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log(`PASS  ${name}`); }
  catch (e) { fail++; console.log(`FAIL  ${name}  [${e.message}]`); }
}

// ------------------------------------------------------------------ RNG
test('makeRng is deterministic for the same seed', () => {
  const a = makeRng(12345), b = makeRng(12345);
  for (let i = 0; i < 50; i++) assert.equal(a(), b());
});
test('makeRng produces values in [0,1)', () => {
  const r = makeRng('dustline');
  for (let i = 0; i < 1000; i++) { const v = r(); assert.ok(v >= 0 && v < 1, `out of range ${v}`); }
});
test('makeRng different seeds diverge', () => {
  const a = makeRng(1), b = makeRng(2);
  let diff = 0;
  for (let i = 0; i < 20; i++) if (a() !== b()) diff++;
  assert.ok(diff > 15);
});
test('makeRng helpers range/int/pick work', () => {
  const r = makeRng('helpers');
  for (let i = 0; i < 200; i++) {
    const v = r.range(2, 5); assert.ok(v >= 2 && v < 5);
    const n = r.int(1, 3); assert.ok(n >= 1 && n <= 3 && Number.isInteger(n));
  }
  assert.equal(r.pick(['x']), 'x');
});
test('hashSeed is stable and uint32', () => {
  const h = hashSeed('abc');
  assert.equal(h, hashSeed('abc'));
  assert.ok(Number.isInteger(h) && h >= 0 && h <= 0xffffffff);
  assert.notEqual(hashSeed('abc'), hashSeed('abd'));
});
test('installSeededRandom replaces and restores Math.random', () => {
  const original = Math.random;
  const h = installSeededRandom('seed-x');
  assert.notEqual(Math.random, original);
  const first = Math.random();
  h.restore();
  assert.equal(Math.random, original);
  const h2 = installSeededRandom('seed-x');
  assert.equal(Math.random(), first);
  h2.restore();
});
test('makeRng distribution is roughly uniform', () => {
  const r = makeRng('uniform');
  const buckets = new Array(10).fill(0);
  const N = 10000;
  for (let i = 0; i < N; i++) buckets[Math.floor(r() * 10)]++;
  for (const b of buckets) assert.ok(b > N / 10 * 0.8 && b < N / 10 * 1.2, `bucket ${b}`);
});

// ------------------------------------------------------------------ scoring
test('chainLength counts kills inside the window', () => {
  assert.equal(chainLength([1, 2, 3], 4, 4), 3);
  assert.equal(chainLength([1, 2, 3], 6.5, 4), 1); // only 3 is within 4s of 6.5
  assert.equal(chainLength([1, 2, 3], 5.5, 4), 2); // 2 and 3 are within 4s of 5.5
  assert.equal(chainLength([1, 2, 3], 8, 4), 0);   // chain fully expired
});
test('chainLength boundary: exactly window counts, beyond does not', () => {
  assert.equal(chainLength([0, 4], 4, 4), 2);
  assert.equal(chainLength([0, 4.01], 4.01, 4), 1);
  assert.equal(chainLength([], 5), 0);
  assert.equal(chainLength(null, 5), 0);
});
test('chainLength default window matches constant', () => {
  assert.equal(chainLength([0, MULTIKILL_WINDOW_DEFAULT], MULTIKILL_WINDOW_DEFAULT), 2);
});
test('pruneKillTimes drops expired entries and returns a new array', () => {
  const src = [0, 1, 2, 8];
  const out = pruneKillTimes(src, 10, 4);
  assert.deepEqual(out, [8]);
  assert.deepEqual(src, [0, 1, 2, 8]);
  assert.deepEqual(pruneKillTimes([], 3), []);
});
test('mvpScore rewards kills, damage, objective and survival', () => {
  const a = { id: 'a', team: 'blue', roundKills: 2, roundDamage: 150, alive: true };
  assert.equal(mvpScore(a), 2 * 2 + 1.5 + 0.5);
  assert.equal(mvpScore({ ...a, alive: false }), 2 * 2 + 1.5);
  const defuser = { id: 'd', team: 'blue', roundKills: 0, roundDamage: 0, alive: true };
  assert.equal(mvpScore(defuser, { reason: 'defuse', extraAgent: defuser }), 3.5);
  const planter = { id: 'p', team: 'blue', roundKills: 0, roundDamage: 0, alive: false };
  assert.equal(mvpScore(planter, { reason: 'explosion', bomb: { planted: true, planterId: 'p' } }), 2);
  assert.equal(mvpScore(planter, { reason: 'elimination', bomb: { planted: true, planterId: 'p' } }), 1.5);
  assert.equal(mvpScore(null), -Infinity);
});
test('pickMvp only considers the winning team', () => {
  const agents = [
    { id: 'a', team: 'red', roundKills: 5, roundDamage: 500, alive: true },
    { id: 'b', team: 'blue', roundKills: 1, roundDamage: 100, alive: true },
    { id: 'c', team: 'blue', roundKills: 3, roundDamage: 200, alive: true },
  ];
  const mvp = pickMvp(agents, 'blue');
  assert.equal(mvp.id, 'c');
  assert.equal(pickMvp([], 'blue'), null);
});
test('impactScore sums weighted stats and handles missing fields', () => {
  assert.equal(impactScore({}), 0);
  assert.equal(impactScore(null), 0);
  const s = { kills: 4, damageDealt: 400, firstBloods: 1, clutches: 1, aces: 0, plants: 1, defuses: 0, mvps: 1 };
  assert.equal(impactScore(s), Math.round(4 * 2 + 4 + 0.5 + 2 + 0 + 1 + 0 + 1));
});
test('kdRatio avoids division by zero and clamps negatives', () => {
  assert.equal(kdRatio(3, 0), 3);
  assert.equal(kdRatio(5, 2), 2.5);
  assert.equal(kdRatio(1, 3), 0.33);
  assert.equal(kdRatio(-1, -2), 0);
});
test('accuracyPct clamps hits to shots and rounds', () => {
  assert.equal(accuracyPct(0, 0), 0);
  assert.equal(accuracyPct(1, 3), 33.3);
  assert.equal(accuracyPct(9, 4), 100);
  assert.equal(accuracyPct(-1, 4), 0);
});
test('isClutch requires blue win, player alive and armed flag', () => {
  assert.equal(isClutch({ playerTeam: 'blue', winnerTeam: 'blue', playerAlive: true, armed: true }), true);
  assert.equal(isClutch({ playerTeam: 'blue', winnerTeam: 'blue', playerAlive: false, armed: true }), false);
  assert.equal(isClutch({ playerTeam: 'blue', winnerTeam: 'red', playerAlive: true, armed: true }), false);
  assert.equal(isClutch({ playerTeam: 'blue', winnerTeam: 'blue', playerAlive: true, armed: false }), false);
  assert.equal(isClutch({ playerTeam: 'red', winnerTeam: 'red', playerAlive: true, armed: true }), false);
});

// ------------------------------------------------------------------ config helpers
test('difficultyPreset returns presets and falls back to veteran', () => {
  assert.equal(difficultyPreset('elite').id, 'elite');
  assert.equal(difficultyPreset('bogus').id, 'veteran');
  assert.equal(difficultyPreset(undefined).id, 'veteran');
  assert.deepEqual(DIFFICULTY_ORDER, ['recruit', 'veteran', 'elite']);
  for (const id of DIFFICULTY_ORDER) assert.ok(DIFFICULTY_PRESETS[id]);
});
test('difficulty ordering: recruit gentler, elite sharper', () => {
  const r = DIFFICULTY_PRESETS.recruit, v = DIFFICULTY_PRESETS.veteran, e = DIFFICULTY_PRESETS.elite;
  assert.ok(r.reactionMul > v.reactionMul && v.reactionMul > e.reactionMul);
  assert.ok(r.aimErrMul > v.aimErrMul && v.aimErrMul > e.aimErrMul);
  assert.ok(r.turnMul < v.turnMul && v.turnMul < e.turnMul);
});
test('fmtMoney / fmtTime / side helpers', () => {
  assert.equal(fmtMoney(1234), '$1,234');
  assert.equal(fmtMoney(-5), '$0');
  assert.equal(fmtTime(65), '1:05');
  assert.equal(fmtTime(9), '0:09');
  assert.equal(fmtTime(-3), '0:00');
  assert.equal(otherSide('attack'), 'defend');
  assert.equal(otherSide('defend'), 'attack');
  assert.equal(otherTeam('blue'), 'red');
  assert.equal(otherTeam('red'), 'blue');
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
