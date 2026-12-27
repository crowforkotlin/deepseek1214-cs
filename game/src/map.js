// ---------------------------------------------------------------------------
// Map layout, collision, hitscan ray casting and A* navigation.
// Grid coordinates: cx grows east (+x), cz grows south (+z). North is -z.
// ---------------------------------------------------------------------------
import { CELL, WALL_HEIGHT } from './config.js';

export const COLS = 36;
export const ROWS = 28;

export const T = { FLOOR: 0, WALL: 1, CRATE: 2, CONTAINER: 3, LOW: 4, STACK: 5 };

export const grid = new Uint8Array(COLS * ROWS).fill(T.WALL);
export const floorType = new Array(COLS * ROWS).fill(null);

export function idx(cx, cz) { return cz * COLS + cx; }
export function inGrid(cx, cz) { return cx >= 0 && cz >= 0 && cx < COLS && cz < ROWS; }
export function cellCenter(cx, cz) { return { x: (cx + 0.5) * CELL, z: (cz + 0.5) * CELL }; }
export function cellOf(x, z) { return { cx: Math.floor(x / CELL), cz: Math.floor(z / CELL) }; }

const FLOOR_RECTS = [
  // id, cx0, cz0, cx1, cz1, floorType
  ['ct_spawn', 15, 1, 20, 4, 'ct'],
  ['ct_b', 11, 3, 14, 4, 'corridor'],
  ['b_site', 4, 3, 10, 8, 'siteB'],
  ['ct_a', 21, 3, 24, 4, 'corridor'],
  ['a_site', 25, 3, 31, 8, 'siteA'],
  ['a_long', 29, 9, 32, 24, 'laneA'],
  ['a_alcove', 33, 16, 34, 18, 'laneA'],
  ['b_lane_upper', 3, 9, 6, 14, 'laneB'],
  ['b_lane_lower', 3, 20, 6, 24, 'laneB'],
  ['b_hall', 2, 15, 6, 19, 'hallB'],
  ['mid', 14, 12, 21, 19, 'mid'],
  ['mid_ct', 17, 5, 18, 11, 'corridor'],
  ['mid_t', 17, 20, 18, 21, 'corridor'],
  ['a_short_h', 22, 13, 27, 14, 'corridor'],
  ['a_short_v', 25, 9, 26, 12, 'corridor'],
  ['b_mid', 7, 14, 13, 15, 'corridor'],
  ['t_spawn', 14, 22, 21, 25, 't'],
  ['t_left', 7, 22, 13, 23, 't'],
  ['t_right', 22, 23, 28, 24, 't'],
];

function carve(x0, z0, x1, z1, type) {
  for (let cz = z0; cz <= z1; cz++) {
    for (let cx = x0; cx <= x1; cx++) {
      if (cx <= 0 || cz <= 0 || cx >= COLS - 1 || cz >= ROWS - 1) continue;
      grid[idx(cx, cz)] = T.FLOOR;
      if (type) floorType[idx(cx, cz)] = type;
    }
  }
}
for (const [, x0, z0, x1, z1, type] of FLOOR_RECTS) carve(x0, z0, x1, z1, type);

// Roofed areas: ceiling slabs, indoor zones, hanging lamps.
export const ROOFS = [
  { id: 'mid', x0: 14, z0: 12, x1: 21, z1: 19, h: 3.95, style: 'wood' },
  { id: 'mid_ct', x0: 17, z0: 5, x1: 18, z1: 11, h: 3.6, style: 'concrete' },
  { id: 'mid_t', x0: 17, z0: 20, x1: 18, z1: 21, h: 3.6, style: 'concrete' },
  { id: 'b_mid', x0: 7, z0: 14, x1: 13, z1: 15, h: 3.6, style: 'concrete' },
  { id: 'a_short_h', x0: 22, z0: 13, x1: 27, z1: 14, h: 3.6, style: 'concrete' },
  { id: 'a_short_v', x0: 25, z0: 9, x1: 26, z1: 12, h: 3.6, style: 'concrete' },
  { id: 'b_hall', x0: 2, z0: 15, x1: 6, z1: 19, h: 4.1, style: 'metal' },
  { id: 'ct_b', x0: 11, z0: 3, x1: 14, z1: 4, h: 3.7, style: 'concrete' },
  { id: 'ct_a', x0: 21, z0: 3, x1: 24, z1: 4, h: 3.7, style: 'concrete' },
  { id: 'b_tunnel', x0: 3, z0: 9, x1: 6, z1: 12, h: 3.75, style: 'metal' },
  { id: 'a_underpass', x0: 29, z0: 9, x1: 32, z1: 13, h: 3.95, style: 'metal' },
];

// Cover props. Every prop blocks a whole cell for movement; LOW props
// (barriers / barrels) are only ~1.2m tall, so bullets can pass over them.
const PROP_CELL = { crate: T.CRATE, stack: T.STACK, container: T.CONTAINER, barrier: T.LOW, barrels: T.LOW };
export const props = [];

function addProp(kind, cx, cz, w = 1, d = 1, variant = 0) {
  const code = PROP_CELL[kind];
  for (let z = cz; z < cz + d; z++) {
    for (let x = cx; x < cx + w; x++) {
      if (grid[idx(x, z)] !== T.FLOOR) {
        throw new Error(`Prop ${kind} at ${cx},${cz} (${w}x${d}) overlaps non-floor cell ${x},${z}`);
      }
      grid[idx(x, z)] = code;
    }
  }
  props.push({ kind, cx, cz, w, d, variant });
}

// B site cover
addProp('crate', 6, 5, 1, 1, 0);
addProp('barrels', 9, 4, 1, 1, 0);
addProp('barrier', 9, 6, 1, 1, 0);
addProp('stack', 5, 7, 1, 1, 0);
// A site cover
addProp('crate', 28, 4, 1, 1, 1);
addProp('crate', 30, 5, 1, 1, 0);
addProp('barrels', 31, 6, 1, 1, 1);
addProp('barrier', 27, 7, 1, 1, 1);
// Mid warehouse cover
addProp('container', 17, 15, 2, 1, 0);
addProp('crate', 15, 17, 1, 1, 2);
addProp('crate', 20, 16, 1, 1, 1);
// A long
addProp('container', 31, 11, 1, 2, 1);
addProp('barrier', 30, 14, 1, 1, 0);
addProp('crate', 30, 17, 1, 1, 2);
addProp('crate', 32, 20, 1, 1, 0);
addProp('crate', 34, 17, 1, 1, 1);
// B lane / hall
addProp('crate', 5, 11, 1, 1, 0);
addProp('barrier', 4, 14, 1, 1, 1);
addProp('container', 2, 17, 1, 2, 2);
addProp('crate', 5, 18, 1, 1, 2);

const HEIGHT_BY_TYPE = {
  [T.FLOOR]: 0,
  [T.WALL]: WALL_HEIGHT,
  [T.CRATE]: 2.2,
  [T.CONTAINER]: 2.65,
  [T.LOW]: 1.16,
  [T.STACK]: 2.6,
};
export function cellHeight(type) { return HEIGHT_BY_TYPE[type] ?? 0; }
export function isSolidCell(cx, cz) {
  if (!inGrid(cx, cz)) return true;
  return grid[idx(cx, cz)] !== T.FLOOR;
}
export function isBlockedForMove(cx, cz) { return isSolidCell(cx, cz); }
export function cellTypeAt(cx, cz) { return inGrid(cx, cz) ? grid[idx(cx, cz)] : T.WALL; }

// ---------------------------------------------------------------------------
// Named gameplay zones
// ---------------------------------------------------------------------------
export const SPAWN_BOUNDS = {
  attack: { x0: 28, z0: 44, x1: 44, z1: 52, yaw: 0 },
  defend: { x0: 30, z0: 2, x1: 42, z1: 10, yaw: Math.PI },
};
export const SPAWN_POINTS = {
  attack: [
    { x: 36.0, z: 48.6 }, { x: 31.6, z: 50.0 }, { x: 33.4, z: 46.6 }, { x: 38.6, z: 46.6 }, { x: 40.4, z: 50.0 },
  ],
  defend: [
    { x: 36.0, z: 5.2 }, { x: 31.6, z: 4.6 }, { x: 33.4, z: 7.8 }, { x: 38.6, z: 7.8 }, { x: 40.4, z: 4.6 },
  ],
};

export function faceYaw(fromX, fromZ, toX, toZ) {
  return Math.atan2(-(toX - fromX), -(toZ - fromZ));
}

export const SITES = {
  A: {
    id: 'A', name: 'A 点', x0: 50, z0: 6, x1: 64, z1: 18, center: { x: 57, z: 12 },
    plantSpots: [{ x: 57, z: 13 }, { x: 59, z: 9 }, { x: 53, z: 13 }],
    decal: { x: 57, z: 13 }, css: '#ffb454',
  },
  B: {
    id: 'B', name: 'B 点', x0: 8, z0: 6, x1: 22, z1: 18, center: { x: 15, z: 12 },
    plantSpots: [{ x: 15, z: 13 }, { x: 17, z: 11 }, { x: 13, z: 13 }],
    decal: { x: 15, z: 13 }, css: '#55e0d2',
  },
};

export function siteAt(x, z) {
  if (x >= SITES.A.x0 && x <= SITES.A.x1 && z >= SITES.A.z0 && z <= SITES.A.z1) return 'A';
  if (x >= SITES.B.x0 && x <= SITES.B.x1 && z >= SITES.B.z0 && z <= SITES.B.z1) return 'B';
  return null;
}

// Defender initial hold posts (one main entrance guard + one short/anchor per site).
export const DEFEND_POSTS = {
  A: [
    { x: 62.6, z: 9.2, yaw: Math.PI, name: 'A 长道' },
    { x: 51.0, z: 11.2, yaw: faceYaw(51.0, 11.2, 52.0, 18.0), name: 'A 小道' },
  ],
  B: [
    { x: 13.0, z: 27.0, yaw: Math.PI, name: 'B 通道' },
    { x: 17.0, z: 11.2, yaw: faceYaw(17.0, 11.2, 11.5, 19.0), name: 'B 包点' },
  ],
};

// Named callout areas for radio / kill feed / radar (optional flavor).
export const CALLOUTS = [
  { name: 'A 点', x0: 50, z0: 6, x1: 64, z1: 18 },
  { name: 'B 点', x0: 8, z0: 6, x1: 22, z1: 18 },
  { name: 'A 长道', x0: 58, z0: 18, x1: 68, z1: 50 },
  { name: 'A 小道', x0: 50, z0: 18, x1: 56, z1: 28 },
  { name: '中庭仓库', x0: 28, z0: 24, x1: 44, z1: 40 },
  { name: 'B 通道', x0: 6, z0: 18, x1: 14, z1: 40 },
  { name: 'B 大厅', x0: 4, z0: 30, x1: 14, z1: 40 },
  { name: '进攻方出生区', x0: 28, z0: 44, x1: 44, z1: 52 },
  { name: '防守方出生区', x0: 30, z0: 2, x1: 42, z1: 10 },
];
export function calloutAt(x, z) {
  for (const c of CALLOUTS) if (x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1) return c.name;
  return '连接通道';
}

// ---------------------------------------------------------------------------
// Collision
// ---------------------------------------------------------------------------
// Circle-vs-grid test. Any part of the circle outside the grid counts as solid,
// so the bounding-box fast reject below is exact.
export function collidesCircle(x, z, r) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !(r > 0)) return true;
  refreshLuts();
  const cx0 = Math.floor((x - r) / CELL), cx1 = Math.floor((x + r) / CELL);
  const cz0 = Math.floor((z - r) / CELL), cz1 = Math.floor((z + r) / CELL);
  if (cx0 < 0 || cz0 < 0 || cx1 >= COLS || cz1 >= ROWS) return true;
  const r2 = r * r;
  for (let cz = cz0; cz <= cz1; cz++) {
    const rowBase = cz * COLS;
    const zmin = cz * CELL, zmax = zmin + CELL;
    const qz = z < zmin ? zmin : z > zmax ? zmax : z;
    const dz = z - qz, dz2 = dz * dz;
    for (let cx = cx0; cx <= cx1; cx++) {
      if (!_solidLut[rowBase + cx]) continue;
      const xmin = cx * CELL, xmax = xmin + CELL;
      const qx = x < xmin ? xmin : x > xmax ? xmax : x;
      const dx = x - qx;
      if (dx * dx + dz2 < r2) return true;
    }
  }
  return false;
}

// Move a circle with axis-separated sliding. Mutates pos {x,z}.
export function moveCircle(pos, dx, dz, r) {
  let moved = false;
  if (dx !== 0) {
    const nx = pos.x + dx;
    if (!collidesCircle(nx, pos.z, r)) { pos.x = nx; moved = true; }
  }
  if (dz !== 0) {
    const nz = pos.z + dz;
    if (!collidesCircle(pos.x, nz, r)) { pos.z = nz; moved = true; }
  }
  return moved;
}

export function clampToSpawn(pos, side, r = 0.42) {
  const b = SPAWN_BOUNDS[side];
  if (pos.x < b.x0 + r) pos.x = b.x0 + r;
  if (pos.x > b.x1 - r) pos.x = b.x1 - r;
  if (pos.z < b.z0 + r) pos.z = b.z0 + r;
  if (pos.z > b.z1 - r) pos.z = b.z1 - r;
}

export function inSpawnBounds(x, z, side, margin = 0) {
  const b = SPAWN_BOUNDS[side];
  return x >= b.x0 - margin && x <= b.x1 + margin && z >= b.z0 - margin && z <= b.z1 + margin;
}

// ---------------------------------------------------------------------------
// 3D hitscan ray casting against grid cells + floor
// ---------------------------------------------------------------------------
// Precomputed per-cell lookup tables keep the hot loop branch-light. The grid
// is static after module load; `invalidateGridCache()` exists for tooling.
let _solidLut = null, _heightLut = null;
function refreshLuts() {
  if (_solidLut) return;
  _solidLut = new Uint8Array(COLS * ROWS);
  _heightLut = new Float32Array(COLS * ROWS);
  for (let i = 0; i < COLS * ROWS; i++) {
    const t = grid[i];
    _solidLut[i] = t === T.FLOOR ? 0 : 1;
    _heightLut[i] = HEIGHT_BY_TYPE[t] ?? 0;
  }
}
export function invalidateGridCache() { _solidLut = null; _heightLut = null; }

export function raycastWorld(ox, oy, oz, dx, dy, dz, maxDist = 160) {
  // Defensive guards: non-finite inputs or zero-length rays report a clean miss.
  if (!Number.isFinite(ox + oy + oz + dx + dy + dz + maxDist)) {
    return { hit: false, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, type: -1, kind: 'none' };
  }
  if (dx * dx + dy * dy + dz * dz < 1e-12 || maxDist <= 0) {
    return { hit: false, t: 0, x: ox, y: oy, z: oz, nx: 0, ny: 0, nz: 0, type: -1, kind: 'none' };
  }
  refreshLuts();
  let cx = Math.floor(ox / CELL), cz = Math.floor(oz / CELL);
  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;
  const tDeltaX = stepX !== 0 ? Math.abs(CELL / dx) : Infinity;
  const tDeltaZ = stepZ !== 0 ? Math.abs(CELL / dz) : Infinity;
  let tMaxX = stepX > 0 ? ((cx + 1) * CELL - ox) / dx : stepX < 0 ? (cx * CELL - ox) / dx : Infinity;
  let tMaxZ = stepZ > 0 ? ((cz + 1) * CELL - oz) / dz : stepZ < 0 ? (cz * CELL - oz) / dz : Infinity;

  let best = null;
  if (dy < -1e-7) {
    const tf = -oy / dy;
    if (tf >= 0 && tf <= maxDist) best = { hit: true, t: tf, x: ox + dx * tf, y: 0, z: oz + dz * tf, nx: 0, ny: 1, nz: 0, type: -1, kind: 'floor' };
  } else if (oy < 0) {
    return { hit: true, t: 0, x: ox, y: 0, z: oz, nx: 0, ny: 1, nz: 0, type: -1, kind: 'floor' };
  }

  // Starting cell safety (e.g. camera pushed inside a low prop is still above it).
  const type0 = cellTypeAt(cx, cz);
  if (type0 !== T.FLOOR && oy <= HEIGHT_BY_TYPE[type0]) {
    best = { hit: true, t: 0, x: ox, y: oy, z: oz, nx: -Math.sign(dx), ny: 0, nz: -Math.sign(dz), type: type0, kind: 'wall' };
  }

  // Upper bound on grid traversal: a 36x28 grid can cross at most COLS+ROWS
  // cells, so 512 iterations is ample (kept as a hard safety cap).
  for (let iter = 0; iter < 512; iter++) {
    let tNext, axis;
    if (tMaxX < tMaxZ) { tNext = tMaxX; axis = 0; } else { tNext = tMaxZ; axis = 1; }
    if (tNext > maxDist) break;
    if (best && tNext >= best.t) break;
    let nx = 0, nz = 0;
    if (axis === 0) { cx += stepX; tMaxX += tDeltaX; nx = -stepX; } else { cz += stepZ; tMaxZ += tDeltaZ; nz = -stepZ; }
    const t = tNext;
    if (!inGrid(cx, cz)) {
      return { hit: true, t, x: ox + dx * t, y: oy + dy * t, z: oz + dz * t, nx, ny: 0, nz, type: T.WALL, kind: 'wall' };
    }
    const ci = idx(cx, cz);
    if (!_solidLut[ci]) continue;
    const h = _heightLut[ci];
    const type = grid[ci];
    const yAt = oy + dy * t;
    if (yAt <= h) {
      return { hit: true, t, x: ox + dx * t, y: yAt, z: oz + dz * t, nx, ny: 0, nz, type, kind: 'wall' };
    }
    if (dy < -1e-7) {
      const tTop = (h - oy) / dy;
      const tExit = Math.min(tMaxX, tMaxZ);
      if (tTop >= t && tTop <= tExit) {
        if (!best || tTop < best.t) {
          return { hit: true, t: tTop, x: ox + dx * tTop, y: h, z: oz + dz * tTop, nx: 0, ny: 1, nz: 0, type, kind: 'wall' };
        }
      }
    }
  }
  return best || { hit: false, t: maxDist, x: ox + dx * maxDist, y: oy + dy * maxDist, z: oz + dz * maxDist, nx: 0, ny: 0, nz: 0, type: -1, kind: 'none' };
}

export function losClear(x0, y0, z0, x1, y1, z1) {
  let dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
  const dist = Math.hypot(dx, dy, dz);
  if (dist < 1e-5) return true;
  dx /= dist; dy /= dist; dz /= dist;
  const hit = raycastWorld(x0, y0, z0, dx, dy, dz, dist);
  return !hit.hit || hit.t >= dist - 0.08;
}

// 2D walkability test for a circle (used for path smoothing).
// Early-outs on the first blocked sample and reuses a fixed step budget.
export function walkableLine(x0, z0, x1, z1, r = 0.44) {
  const dx = x1 - x0, dz = z1 - z0;
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-6) return !collidesCircle(x0, z0, r);
  const steps = Math.max(1, Math.ceil(dist / 0.25));
  const sx = dx / steps, sz = dz / steps;
  let x = x0, z = z0;
  for (let i = 0; i <= steps; i++) {
    if (collidesCircle(x, z, r)) return false;
    x += sx; z += sz;
  }
  return true;
}

// ---------------------------------------------------------------------------
// A* navigation on the 8-connected cell grid
// ---------------------------------------------------------------------------
const NEIGHBORS = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
];

// Binary min-heap over cell indices ordered by f-score. Replaces the linear
// open-list scan (O(n) per pop) with O(log n) pushes/pops, which matters
// during long repaths across the 36x28 grid.
class MinHeap {
  constructor(cap) { this.a = new Int32Array(cap); this.size = 0; }
  clear() { this.size = 0; }
  push(v, f) {
    if (this.size >= this.a.length) {
      // Grow geometrically: stale duplicates can push past the grid size.
      const next = new Int32Array(this.a.length * 2);
      next.set(this.a);
      this.a = next;
    }
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (f[this.a[p]] <= f[v]) break;
      this.a[i] = this.a[p]; i = p;
    }
    this.a[i] = v;
  }
  pop(f) {
    const top = this.a[0];
    const last = this.a[--this.size];
    if (this.size > 0) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= this.size) break;
        if (c + 1 < this.size && f[this.a[c + 1]] < f[this.a[c]]) c++;
        if (f[last] <= f[this.a[c]]) break;
        this.a[i] = this.a[c]; i = c;
      }
      this.a[i] = last;
    }
    return top;
  }
}
// Module-level scratch buffers: A* is single-threaded and non-reentrant.
const _heap = new MinHeap(COLS * ROWS * 2);
const _gScore = new Float32Array(COLS * ROWS);
const _fScore = new Float32Array(COLS * ROWS);
const _came = new Int32Array(COLS * ROWS);
const _closed = new Uint8Array(COLS * ROWS);

export function nearestWalkableCell(cx, cz, maxRing = 8) {
  cx = Math.max(0, Math.min(COLS - 1, Math.round(cx)));
  cz = Math.max(0, Math.min(ROWS - 1, Math.round(cz)));
  if (!isSolidCell(cx, cz)) return { cx, cz };
  for (let ring = 1; ring <= maxRing; ring++) {
    let best = null, bestD = Infinity;
    for (let dz = -ring; dz <= ring; dz++) {
      for (let dx = -ring; dx <= ring; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== ring) continue;
        const x = cx + dx, z = cz + dz;
        if (!inGrid(x, z) || isSolidCell(x, z)) continue;
        const d = dx * dx + dz * dz;
        if (d < bestD) { bestD = d; best = { cx: x, cz: z }; }
      }
    }
    if (best) return best;
  }
  return null;
}

export function nearestWalkablePoint(x, z, maxRing = 8) {
  const c = cellOf(x, z);
  const w = nearestWalkableCell(c.cx, c.cz, maxRing);
  if (!w) return { x, z };
  return cellCenter(w.cx, w.cz);
}

export function findPath(sx, sz, gx, gz, radius = 0.44) {
  const sc = cellOf(sx, sz);
  const sCell = nearestWalkableCell(sc.cx, sc.cz, 3);
  const gc = cellOf(gx, gz);
  const gCell = nearestWalkableCell(gc.cx, gc.cz, 8);
  if (!sCell || !gCell) return [];
  refreshLuts();
  const startI = idx(sCell.cx, sCell.cz), goalI = idx(gCell.cx, gCell.cz);
  if (startI === goalI) {
    return walkableLine(sx, sz, gx, gz, radius) ? [{ x: gx, z: gz }] : [];
  }
  _heap.clear();
  _gScore.fill(Infinity); _fScore.fill(Infinity); _came.fill(-1); _closed.fill(0);
  _gScore[startI] = 0;
  const gx0 = gCell.cx, gz0 = gCell.cz;
  const h = (i) => {
    const x = i % COLS, z = (i / COLS) | 0;
    const ax = Math.abs(x - gx0), az = Math.abs(z - gz0);
    return Math.max(ax, az) + (Math.SQRT2 - 1) * Math.min(ax, az);
  };
  _fScore[startI] = h(startI);
  _heap.push(startI, _fScore);
  let found = false;
  while (_heap.size > 0) {
    const cur = _heap.pop(_fScore);
    if (_closed[cur]) continue;
    if (cur === goalI) { found = true; break; }
    _closed[cur] = 1;
    const cx = cur % COLS, cz = (cur / COLS) | 0;
    for (const [dx, dz, cost] of NEIGHBORS) {
      const nx = cx + dx, nz = cz + dz;
      if (!inGrid(nx, nz) || isSolidCell(nx, nz)) continue;
      if (dx !== 0 && dz !== 0) {
        if (isSolidCell(cx + dx, cz) || isSolidCell(cx, cz + dz)) continue;
      }
      const ni = idx(nx, nz);
      if (_closed[ni]) continue;
      const tentative = _gScore[cur] + cost;
      if (tentative < _gScore[ni] - 1e-6) {
        _came[ni] = cur;
        _gScore[ni] = tentative;
        _fScore[ni] = tentative + h(ni);
        _heap.push(ni, _fScore);
      }
    }
  }
  if (!found) return [];
  const cells = [];
  let cur = goalI;
  let guard = 0;
  while (cur !== startI && cur !== -1 && guard++ <= COLS * ROWS) {
    cells.push(cur);
    cur = _came[cur];
  }
  if (cur !== startI) return [];
  cells.reverse();
  const raw = cells.map(i => cellCenter(i % COLS, (i / COLS) | 0));

  // If the exact goal point is walkable, replace the last waypoint with it
  // when there is a straight walkable line from the previous waypoint.
  const goalExact = (!collidesCircle(gx, gz, radius)) ? { x: gx, z: gz } : null;
  if (goalExact) {
    if (raw.length === 0) raw.push(goalExact);
    else {
      const prev = raw.length >= 2 ? raw[raw.length - 2] : { x: sx, z: sz };
      if (walkableLine(prev.x, prev.z, goalExact.x, goalExact.z, radius)) raw[raw.length - 1] = goalExact;
    }
  } else if (raw.length === 0 && gCell) {
    raw.push(cellCenter(gCell.cx, gCell.cz));
  }

  // String pulling: skip waypoints when a direct walkable line exists.
  // Scans from the farthest candidate downward so each jump skips as many
  // intermediate cells as possible (same result as before, fewer allocations).
  const pts = [{ x: sx, z: sz }, ...raw];
  const out = [];
  let i = 0;
  while (i < pts.length - 1) {
    let j = pts.length - 1;
    while (j > i + 1 && !walkableLine(pts[i].x, pts[i].z, pts[j].x, pts[j].z, radius)) j--;
    out.push(pts[j]);
    i = j;
  }
  // Drop a final waypoint that is essentially where we already are.
  return out.filter(p => Math.hypot(p.x - sx, p.z - sz) > 0.15);
}

// Pick a walkable standing spot around (x,z) at distance [minR,maxR].
export function findSpotNear(x, z, minR, maxR, seed = 1, avoidFire = null) {
  const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
  const R = Math.ceil(maxR / CELL) + 1;
  const cands = [];
  for (let dz = -R; dz <= R; dz++) {
    for (let dx = -R; dx <= R; dx++) {
      const cx = gx + dx, cz = gz + dz;
      if (!inGrid(cx, cz) || isSolidCell(cx, cz)) continue;
      const p = cellCenter(cx, cz);
      const dist = Math.hypot(p.x - x, p.z - z);
      if (dist < minR || dist > maxR) continue;
      if (avoidFire && avoidFire(p.x, p.z)) continue;
      cands.push({ x: p.x, z: p.z, score: dist * 0.35 + ((cx * 73 + cz * 151 + seed * 37) % 11) * 0.08 });
    }
  }
  if (!cands.length) return nearestWalkablePoint(x, z);
  cands.sort((a, b) => a.score - b.score);
  // Choose among the best third for variety.
  const pickIdx = Math.abs(Math.floor(seed)) % Math.max(1, Math.min(6, cands.length));
  const pick = cands[Math.max(0, Math.min(cands.length - 1, pickIdx))];
  return { x: pick.x, z: pick.z };
}
