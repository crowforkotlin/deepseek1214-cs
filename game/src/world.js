// ---------------------------------------------------------------------------
// Static environment: sky, lighting, merged map geometry, props, decals, FX
// anchors. Everything is procedural; no external files are loaded.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { CELL, WALL_HEIGHT, TEAMS } from './config.js';
import {
  COLS, ROWS, grid, floorType, idx, cellTypeAt, T, props, ROOFS, SITES,
  inGrid, isSolidCell,
} from './map.js';

const SUN_DIR = new THREE.Vector3(-0.68, 0.4, 0.2).normalize();

function scaleBoxUV(geo, w, h, d, tile = 2) {
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, uv.getX(k) * dims[f][0] / tile, uv.getY(k) * dims[f][1] / tile);
    }
  }
  uv.needsUpdate = true;
}

function boxGeo(w, h, d, x, y, z, { tile = 2, rotY = 0, rotX = 0, rotZ = 0, uv = true } = {}) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (uv) scaleBoxUV(g, w, h, d, tile);
  if (rotX) g.rotateX(rotX);
  if (rotZ) g.rotateZ(rotZ);
  if (rotY) g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
}

function floorQuad(x, z, rot = 0, size = CELL, y = 0) {
  const g = new THREE.PlaneGeometry(size, size);
  g.rotateX(-Math.PI / 2);
  if (rot) g.rotateY(rot);
  g.translate(x, y, z);
  return g;
}

function mergeToMesh(geos, material, { shadow = true, receive = true, name = '' } = {}) {
  if (!geos.length) return null;
  const merged = BufferGeometryUtils.mergeGeometries(geos, false);
  for (const g of geos) g.dispose();
  const mesh = new THREE.Mesh(merged, material);
  mesh.castShadow = shadow;
  mesh.receiveShadow = receive;
  mesh.name = name;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return mesh;
}

function makeBarrierTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 256);
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, 'rgba(255,255,255,0.0)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0.35)');
  gr.addColorStop(1, 'rgba(255,255,255,0.0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 3;
  for (let i = -8; i < 12; i++) {
    g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32 + 128, 256); g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,0.55)';
  for (const y of [30, 226]) g.fillRect(0, y, 256, 5);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeLabelSprite(text, accent) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 256, 64);
  g.fillStyle = accent; g.globalAlpha = 0.95;
  g.beginPath(); g.moveTo(24, 14); g.lineTo(54, 14); g.lineTo(46, 56); g.lineTo(16, 56); g.closePath(); g.fill();
  g.globalAlpha = 1;
  g.fillStyle = '#0c1118'; g.font = '900 26px "Arial Black", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('!', 35, 36);
  g.fillStyle = '#f2efe6'; g.font = '800 30px "Noto Sans CJK SC", "Microsoft YaHei", sans-serif'; g.textAlign = 'left';
  g.fillText(text, 66, 36);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false });
  const s = new THREE.Sprite(m);
  s.scale.set(2.2, 0.55, 1);
  s.renderOrder = 20;
  return s;
}

export function buildWorld(scene, renderer, tex) {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  for (const k in tex) {
    const v = tex[k];
    if (Array.isArray(v)) v.forEach(t => { t.anisotropy = maxAniso; });
    else if (v && v.isTexture) v.anisotropy = maxAniso;
  }

  // ------------------------------------------------------------------ sky
  // Pre-baked equirectangular dusk sky (cheap full-screen texture sample,
  // no per-pixel analytic shader).
  const skyTex = (() => {
    const W = 1024, H = 512;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    // vertical gradient: canvas top = zenith, y=H/2 = horizon
    const grd = g.createLinearGradient(0, 0, 0, H);
    grd.addColorStop(0.0, '#0c163a');
    grd.addColorStop(0.22, '#1b2352');
    grd.addColorStop(0.36, '#4b3666');
    grd.addColorStop(0.45, '#a85a60');
    grd.addColorStop(0.495, '#ee9a62');
    grd.addColorStop(0.512, '#f4ab6f');
    grd.addColorStop(0.60, '#8f5c4a');
    grd.addColorStop(1.0, '#3a2a2a');
    g.fillStyle = grd; g.fillRect(0, 0, W, H);
    // sun position in equirect coordinates
    const sd = SUN_DIR;
    const u = Math.atan2(sd.z, sd.x) / (Math.PI * 2) + 0.5;
    const v = Math.asin(Math.max(-1, Math.min(1, sd.y))) / Math.PI + 0.5;
    const sx = u * W, sy = (1 - v) * H;
    // warm halo + core
    let halo = g.createRadialGradient(sx, sy, 0, sx, sy, 230);
    halo.addColorStop(0, 'rgba(255, 210, 150, 0.75)'); halo.addColorStop(0.35, 'rgba(255, 150, 90, 0.32)'); halo.addColorStop(1, 'rgba(255, 120, 60, 0)');
    g.fillStyle = halo; g.fillRect(sx - 240, sy - 240, 480, 480);
    halo = g.createRadialGradient(sx, sy, 0, sx, sy, 70);
    halo.addColorStop(0, 'rgba(255, 250, 230, 1)'); halo.addColorStop(0.22, 'rgba(255, 230, 180, 0.95)'); halo.addColorStop(0.55, 'rgba(255, 180, 110, 0.35)'); halo.addColorStop(1, 'rgba(255, 150, 90, 0)');
    g.fillStyle = halo; g.fillRect(sx - 80, sy - 80, 160, 160);
    // horizon dust glow, strongest around sun azimuth
    const hz = g.createRadialGradient(sx, H * 0.51, 0, sx, H * 0.51, 420);
    hz.addColorStop(0, 'rgba(255, 170, 100, 0.5)'); hz.addColorStop(0.5, 'rgba(255, 140, 85, 0.15)'); hz.addColorStop(1, 'rgba(255, 130, 80, 0)');
    g.save(); g.translate(0, H * 0.51); g.scale(1, 0.16); g.translate(0, -H * 0.51);
    g.fillStyle = hz; g.fillRect(0, H * 0.51 - 430, W, 860); g.restore();
    // wispy high clouds
    let seed = 991;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < 26; i++) {
      const cx = rnd() * W, cy = H * (0.27 + rnd() * 0.2), rx = 40 + rnd() * 110, ry = 4 + rnd() * 9;
      const cg = g.createRadialGradient(cx, cy, 0, cx, cy, rx);
      cg.addColorStop(0, `rgba(${rnd() > 0.5 ? '255, 160, 130' : '120, 80, 140'}, ${0.10 + rnd() * 0.12})`);
      cg.addColorStop(1, 'rgba(0,0,0,0)');
      g.save(); g.translate(cx, cy); g.scale(1, ry / rx); g.translate(-cx, -cy);
      g.fillStyle = cg; g.beginPath(); g.arc(cx, cy, rx, 0, Math.PI * 2); g.fill(); g.restore();
    }
    // faint stars near zenith
    for (let i = 0; i < 46; i++) {
      const x = rnd() * W, y = rnd() * H * 0.24;
      g.fillStyle = `rgba(230, 235, 255, ${0.25 + rnd() * 0.45})`;
      g.fillRect(x, y, 1.6, 1.6);
    }
    // seam blend: wrap-lite horizontal darkening no; texture wraps horizontally via RepeatWrapping
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  })();
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(320, 32, 20),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false })
  );
  sky.position.set(36, -6, 28);
  sky.frustumCulled = false;
  scene.add(sky);

  // ------------------------------------------------------------------ lights
  const hemi = new THREE.HemisphereLight(0xaabfff, 0x7a5843, 1.3);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffd0a0, 3.25);
  const target = new THREE.Vector3(36, 0, 28);
  sun.position.copy(target).addScaledVector(SUN_DIR, 85);
  sun.target.position.copy(target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -40; sun.shadow.camera.right = 40;
  sun.shadow.camera.top = 35; sun.shadow.camera.bottom = -35;
  sun.shadow.camera.near = 8; sun.shadow.camera.far = 190;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  scene.add(sun); scene.add(sun.target);
  const fill = new THREE.DirectionalLight(0x86a2ff, 0.52);
  fill.position.set(70, 30, 70);
  fill.target.position.copy(target);
  scene.add(fill); scene.add(fill.target);

  // ------------------------------------------------------------------ materials
  const M = {};
  const std = (map, o = {}) => new THREE.MeshStandardMaterial({ map, roughness: 0.9, metalness: 0.0, ...o });
  // Matte architectural surfaces use Lambert shading (much cheaper per pixel
  // on integrated GPUs); PBR stays on props, containers, weapons and characters.
  const lam = (map, o = {}) => new THREE.MeshLambertMaterial({ map, ...o });
  M.wallSand = lam(tex.wallSand, { color: 0xf4efe8 });
  M.wallPlaster = lam(tex.wallPlaster, { color: 0xf2ede4 });
  M.wallConcrete = lam(tex.wallConcrete, { color: 0xe6e9ee });
  M.wallBrickDark = lam(tex.wallBrickDark, { color: 0xece4e0 });
  M.floorCt = lam(tex.floorCt);
  M.floorT = lam(tex.floorT);
  M.floorSiteA = lam(tex.floorSiteA);
  M.floorSiteB = lam(tex.floorSiteB);
  M.floorMid = lam(tex.floorMid);
  M.floorCorridor = lam(tex.floorCorridor);
  M.floorLaneA = lam(tex.floorLaneA);
  M.floorLaneB = lam(tex.floorLaneB);
  M.floorHallB = lam(tex.floorHallB);
  M.crate = std(tex.crate, { roughness: 0.82, bumpMap: tex.crate, bumpScale: 1.8 });
  M.crateDark = std(tex.crateDark, { roughness: 0.84, bumpMap: tex.crateDark, bumpScale: 1.8 });
  M.metal = std(tex.metalDark, { roughness: 0.48, metalness: 0.55, color: 0xb5b9bf });
  M.metalDark = std(tex.metalDark, { roughness: 0.5, metalness: 0.5, color: 0x777c85 });
  M.containerTeal = std(tex.corrugated, { roughness: 0.58, metalness: 0.32, color: 0x3aa39c });
  M.containerRust = std(tex.corrugated, { roughness: 0.62, metalness: 0.28, color: 0xb6522f });
  M.containerBlue = std(tex.corrugated, { roughness: 0.58, metalness: 0.32, color: 0x3f6fb5 });
  M.barrelOrange = std(tex.metalDark, { roughness: 0.5, metalness: 0.4, color: 0xcc5a2e });
  M.barrelTeal = std(tex.metalDark, { roughness: 0.5, metalness: 0.4, color: 0x2f8d8c });
  M.barrelCream = std(tex.metalDark, { roughness: 0.55, metalness: 0.3, color: 0xc9b58d });
  M.sandbag = std(tex.floorLaneA, { roughness: 0.98, color: 0x9a9078, bumpScale: 1.2 });
  M.concreteProp = std(tex.wallConcrete, { roughness: 0.9, color: 0xc9c3b6 });
  M.roofWood = lam(tex.roofWood, { color: 0xd8d0c8 });
  M.roofConcrete = lam(tex.roofConcrete, { color: 0xd8dde4 });
  M.roofMetal = lam(tex.roofMetal, { color: 0xcfd6de });
  M.beamWood = lam(tex.roofWood, { color: 0xa98c70 });
  M.lampGlow = new THREE.MeshBasicMaterial({ color: 0xffe3b0, toneMapped: false });
  M.lampBody = new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.6, metalness: 0.5 });

  // ------------------------------------------------------------------ floors
  const floorGroups = {};
  const addFloor = (type, geo) => { (floorGroups[type] ||= []).push(geo); };
  for (let cz = 0; cz < ROWS; cz++) {
    for (let cx = 0; cx < COLS; cx++) {
      const ft = floorType[idx(cx, cz)];
      if (!ft) continue;
      const rot = ((cx * 7 + cz * 13) % 4) * (Math.PI / 2);
      addFloor(ft, floorQuad(cx * CELL + 1, cz * CELL + 1, rot));
    }
  }
  const floorMatByType = {
    ct: M.floorCt, t: M.floorT, siteA: M.floorSiteA, siteB: M.floorSiteB, mid: M.floorMid,
    corridor: M.floorCorridor, laneA: M.floorLaneA, laneB: M.floorLaneB, hallB: M.floorHallB,
  };
  for (const [ft, list] of Object.entries(floorGroups)) {
    const mesh = mergeToMesh(list, floorMatByType[ft], { shadow: false, receive: true, name: 'floor_' + ft });
    if (mesh) scene.add(mesh);
  }

  // Outer desert floor
  const desertTex = tex.floorLaneA.clone();
  desertTex.needsUpdate = true; desertTex.repeat.set(18, 18); desertTex.wrapS = desertTex.wrapT = THREE.RepeatWrapping;
  const desertMat = new THREE.MeshLambertMaterial({ map: desertTex, color: 0x9b7f63 });
  const desert = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), desertMat);
  desert.rotation.x = -Math.PI / 2; desert.position.set(36, -0.06, 28); desert.receiveShadow = true;
  scene.add(desert);

  // ------------------------------------------------------------------ walls
  const wallLists = { sand: [], plaster: [], concrete: [], brick: [] };
  for (let cz = 0; cz < ROWS; cz++) {
    for (let cx = 0; cx < COLS; cx++) {
      if (grid[idx(cx, cz)] !== T.WALL) continue;
      const x = cx * CELL + 1, z = cz * CELL + 1;
      const h = WALL_HEIGHT + (((cx * 5 + cz * 11) % 3) - 1) * 0.06;
      const g = boxGeo(CELL, h, CELL, x, h / 2, z, { tile: 2 });
      // Wall material by neighbourhood.
      let key;
      if (cx <= 10) key = 'sand';
      else if (cx >= 25) key = 'plaster';
      else {
        // Mid warehouse & halls read as dark brick, spawns/corridors as concrete.
        const nearMid = cx >= 13 && cx <= 22 && cz >= 11 && cz <= 20;
        key = nearMid ? 'brick' : 'concrete';
      }
      // External boundary cells on south/east edges get sunset-warmed concrete/plaster.
      wallLists[key].push(g);
    }
  }
  scene.add(mergeToMesh(wallLists.sand, M.wallSand, { name: 'walls_sand' }));
  scene.add(mergeToMesh(wallLists.plaster, M.wallPlaster, { name: 'walls_plaster' }));
  scene.add(mergeToMesh(wallLists.concrete, M.wallConcrete, { name: 'walls_concrete' }));
  scene.add(mergeToMesh(wallLists.brick, M.wallBrickDark, { name: 'walls_brick' }));

  // Wall cap trims along room-facing wall tops (just a skyline accent for outer walls).
  const trimGeos = [];
  for (let cz = 1; cz < ROWS - 1; cz++) {
    for (let cx = 1; cx < COLS - 1; cx++) {
      if (grid[idx(cx, cz)] !== T.WALL) continue;
      // only cells adjacent to a floor cell get a cap, cheap and enough
      let adj = false;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, nz = cz + dz;
        if (inGrid(nx, nz) && floorType[idx(nx, nz)]) { adj = true; break; }
      }
      if (!adj) continue;
      trimGeos.push(boxGeo(2.06, 0.16, 2.06, cx * 2 + 1, WALL_HEIGHT + 0.08, cz * 2 + 1, { tile: 4 }));
    }
  }
  M.wallTrim = lam(tex.wallPlaster, { color: 0xb8aa96 });
  scene.add(mergeToMesh(trimGeos, M.wallTrim, { name: 'wall_trim' }));

  // ------------------------------------------------------------------ roofs & ceilings
  const roofGeos = { wood: [], concrete: [], metal: [] };
  const trimRoof = { wood: [], metal: [], concrete: [] };
  const lampPositions = [];
  for (const r of ROOFS) {
    const w = (r.x1 - r.x0 + 1) * CELL, d = (r.z1 - r.z0 + 1) * CELL;
    const x = (r.x0 + r.x1 + 1) * CELL / 2, z = (r.z0 + r.z1 + 1) * CELL / 2;
    roofGeos[r.style].push(boxGeo(w + 0.4, 0.18, d + 0.4, x, r.h + 0.09, z, { tile: 2.5 }));
    if (r.style === 'wood') {
      // exposed wooden cross beams
      for (let bx = r.x0 * CELL + 1.2; bx < (r.x1 + 1) * CELL; bx += 2.6) {
        trimRoof.wood.push(boxGeo(0.2, 0.26, d + 0.2, bx, r.h - 0.12, z, { tile: 2 }));
      }
      trimRoof.wood.push(boxGeo(0.16, 0.2, d, x - w * 0.25, r.h - 0.34, z, { tile: 2 }));
      trimRoof.wood.push(boxGeo(0.16, 0.2, d, x + w * 0.25, r.h - 0.34, z, { tile: 2 }));
    } else {
      // perimeter beams for concrete / metal ceilings
      const mat = r.style === 'metal' ? 'metal' : 'concrete';
      trimRoof[mat].push(boxGeo(w, 0.22, 0.24, x, r.h - 0.11, r.z0 * CELL + 0.25, { tile: 2 }));
      trimRoof[mat].push(boxGeo(w, 0.22, 0.24, x, r.h - 0.11, (r.z1 + 1) * CELL - 0.25, { tile: 2 }));
      if (r.style === 'metal') {
        for (let bz = r.z0 * CELL + 1.5; bz < (r.z1 + 1) * CELL; bz += 2.0) {
          trimRoof.metal.push(boxGeo(w, 0.18, 0.16, x, r.h - 0.10, bz, { tile: 2 }));
        }
      }
    }
  }
  scene.add(mergeToMesh(roofGeos.wood, M.roofWood, { name: 'roof_wood' }));
  scene.add(mergeToMesh(roofGeos.concrete, M.roofConcrete, { name: 'roof_concrete' }));
  scene.add(mergeToMesh(roofGeos.metal, M.roofMetal, { name: 'roof_metal' }));
  scene.add(mergeToMesh(trimRoof.wood, M.beamWood, { name: 'beams_wood' }));
  scene.add(mergeToMesh(trimRoof.metal, M.metal, { name: 'beams_metal' }));
  const roofTrimConcrete = mergeToMesh(trimRoof.concrete, M.roofConcrete, { name: 'beams_concrete' });
  if (roofTrimConcrete) scene.add(roofTrimConcrete);

  // Interior lamps: emissive fixture + a few warm point lights.
  const lampFixtures = [];
  const lampGlowGeos = [];
  function addLamp(x, y, z, { light = true, intensity = 42, color = 0xffc98e, size = 1.0, hang = 0, distance = 18 } = {}) {
    if (hang > 0) {
      lampFixtures.push(boxGeo(0.05, hang, 0.05, x, y + hang / 2 + 0.08, z, { tile: 1 }));
    }
    const body = boxGeo(size * 0.5, 0.14, size * 0.5, x, y + 0.06, z, { tile: 1 });
    lampFixtures.push(body);
    lampGlowGeos.push(boxGeo(size * 0.42, 0.06, size * 0.42, x, y - 0.03, z, { tile: 1 }));
    if (light) {
      const pl = new THREE.PointLight(color, intensity, distance, 1.7);
      pl.position.set(x, y - 0.25, z);
      scene.add(pl);
      lampPositions.push({ light: pl, base: intensity, phase: lampPositions.length * 1.7 });
    }
  }
  // Mid warehouse (world x 28..44, z 24..40, ceiling 3.95)
  addLamp(36, 3.3, 32.5, { intensity: 62, hang: 0.42, size: 1.5, distance: 26 });
  addLamp(32.5, 3.35, 28.5, { light: false, size: 1.4 });
  addLamp(39.5, 3.35, 35.5, { light: false, size: 1.4 });
  // B hall (center 9, 35; ceiling 4.1)
  addLamp(9, 3.5, 33, { light: false });
  addLamp(9, 3.5, 37.2, { light: false });
  // B tunnel (center 10, 22; ceiling 3.75)
  addLamp(10, 3.25, 22.5, { light: false });
  // A underpass (center 62, 23; ceiling 3.95)
  addLamp(62, 3.35, 22.5, { light: false });
  // A short horizontal (center 50, 28; ceiling 3.6)
  addLamp(50, 3.15, 28, { light: false });
  // A short vertical (center 52, 22; ceiling 3.6) - fixture only, fill from neighboring lights
  addLamp(52, 3.15, 21.5, { light: false });
  // CT->mid corridor (x 36, z 10..24, ceiling 3.6)
  addLamp(36, 3.15, 14, { light: false });
  addLamp(36, 3.15, 20, { light: false });
  // B mid tunnel (x 16..26? center 20, z 28..32? corridor cells x7..13 -> x14..28, center 21, z30)
  addLamp(21, 3.15, 30, { light: false });
  // CT links
  addLamp(26, 3.25, 8, { light: false });
  addLamp(46, 3.25, 8, { light: false });
  scene.add(mergeToMesh(lampFixtures, M.lampBody, { shadow: false, name: 'lamp_bodies' }));
  scene.add(mergeToMesh(lampGlowGeos, M.lampGlow, { shadow: false, receive: false, name: 'lamp_glows' }));

  // ------------------------------------------------------------------ props
  const G = {
    crate: [], crateDark: [], crateMetal: [],
    contTeal: [], contTealMetal: [], contRust: [], contRustMetal: [], contBlue: [], contBlueMetal: [],
    barrier: [], sandbag: [], barrelOrange: [], barrelTeal: [], barrelCream: [], barrelTrim: [],
  };
  const contColor = { 0: 'Teal', 1: 'Rust', 2: 'Blue' };

  for (const p of props) {
    const cxw = (p.cx + p.w / 2) * CELL, czw = (p.cz + p.d / 2) * CELL;
    if (p.kind === 'crate' || p.kind === 'stack') {
      const dark = p.variant === 1 || (p.variant === 2);
      const list = dark ? G.crateDark : G.crate;
      const rot = ((p.cx * 3 + p.cz * 5) % 3 - 1) * 0.035;
      const baseH = p.kind === 'stack' ? 1.86 : 2.04;
      const baseW = 1.78;
      list.push(boxGeo(baseW, baseH, baseW, cxw, baseH / 2, czw, { tile: 1.78, rotY: rot }));
      // iron straps / edge guards
      const strapped = [-0.62, 0.62];
      for (const off of strapped) {
        G.crateMetal.push(boxGeo(0.10, baseH + 0.02, 0.08, cxw + off, baseH / 2, czw - baseW / 2 - 0.02, { tile: 1 }));
        G.crateMetal.push(boxGeo(0.10, baseH + 0.02, 0.08, cxw + off, baseH / 2, czw + baseW / 2 + 0.02, { tile: 1 }));
        G.crateMetal.push(boxGeo(0.08, baseH + 0.02, 0.10, cxw - baseW / 2 - 0.02, baseH / 2, czw + off, { tile: 1 }));
        G.crateMetal.push(boxGeo(0.08, baseH + 0.02, 0.10, cxw + baseW / 2 + 0.02, baseH / 2, czw + off, { tile: 1 }));
      }
      if (p.kind === 'stack') {
        const topW = 1.36, topH = 0.62;
        G.crate.push(boxGeo(topW, topH, topW, cxw + 0.1, baseH + topH / 2, czw - 0.06, { tile: 1.36, rotY: -rot * 1.6 }));
        G.crateMetal.push(boxGeo(topW + 0.04, 0.07, topW + 0.04, cxw + 0.1, baseH + topH + 0.02, czw - 0.06, { tile: 1 }));
      }
      // top lid lip
      G.crateMetal.push(boxGeo(baseW + 0.06, 0.08, baseW + 0.06, cxw, baseH + 0.01, czw, { tile: 1 }));
    } else if (p.kind === 'container') {
      const horiz = p.w >= p.d;
      const w = horiz ? 3.86 : 1.86, d = horiz ? 1.86 : 3.86;
      const cn = contColor[p.variant % 3];
      const list = G['cont' + cn], metal = G['cont' + cn + 'Metal'];
      const h = 2.56;
      list.push(boxGeo(w, h, d, cxw, h / 2 + 0.04, czw, { tile: 1.8 }));
      // corner posts and rails
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        metal.push(boxGeo(0.13, h + 0.1, 0.13, cxw + sx * (w / 2 - 0.05), (h + 0.1) / 2, czw + sz * (d / 2 - 0.05), { tile: 1 }));
      }
      metal.push(boxGeo(w + 0.04, 0.12, 0.12, cxw, h + 0.02, czw - d / 2 + 0.05, { tile: 1 }));
      metal.push(boxGeo(w + 0.04, 0.12, 0.12, cxw, h + 0.02, czw + d / 2 - 0.05, { tile: 1 }));
      metal.push(boxGeo(w + 0.04, 0.1, d + 0.04, cxw, 0.07, czw, { tile: 1 }));
      // door bars on the narrow ends
      if (horiz) {
        for (const sx of [-1, 1]) for (const off of [-0.32, 0.32]) {
          metal.push(boxGeo(0.05, h - 0.24, 0.06, cxw + sx * (w / 2 + 0.02), h / 2 + 0.04, czw + off, { tile: 1 }));
        }
      } else {
        for (const sz of [-1, 1]) for (const off of [-0.32, 0.32]) {
          metal.push(boxGeo(0.06, h - 0.24, 0.05, cxw + off, h / 2 + 0.04, czw + sz * (d / 2 + 0.02), { tile: 1 }));
        }
      }
    } else if (p.kind === 'barrier') {
      // concrete jersey barrier with a sandbag on top
      G.barrier.push(boxGeo(1.82, 0.36, 0.58, cxw, 0.18, czw, { tile: 1.5 }));
      G.barrier.push(boxGeo(1.82, 0.54, 0.3, cxw, 0.63, czw, { tile: 1.5 }));
      G.barrier.push(boxGeo(1.86, 0.05, 0.34, cxw, 0.92, czw, { tile: 1.5 }));
      G.sandbag.push(boxGeo(1.15, 0.22, 0.42, cxw, 1.05, czw, { tile: 1.1 }));
      G.sandbag.push(boxGeo(0.58, 0.16, 0.36, cxw - 0.26, 1.21, czw + 0.02, { tile: 1.0 }));
    } else if (p.kind === 'barrels') {
      const cols = p.variant % 2 === 0 ? ['barrelOrange', 'barrelOrange', 'barrelTeal'] : ['barrelOrange', 'barrelTeal', 'barrelCream'];
      const offs = [[-0.45, -0.35], [0.42, -0.28], [0.0, 0.48]];
      const hs = [1.06, 1.0, 1.12];
      for (let i = 0; i < 3; i++) {
        const [ox, oz] = offs[i];
        const bx = cxw + ox, bz = czw + oz, h = hs[i];
        const geo = new THREE.CylinderGeometry(0.34, 0.34, h, 14);
        geo.translate(bx, h / 2, bz);
        G[cols[i]].push(geo);
        for (const ry of [h * 0.25, h * 0.75]) {
          const ring = new THREE.CylinderGeometry(0.355, 0.355, 0.06, 14, 1, true);
          ring.translate(bx, ry, bz);
          G.barrelTrim.push(ring);
        }
      }
    }
  }
  scene.add(mergeToMesh(G.crate, M.crate, { name: 'crates' }));
  scene.add(mergeToMesh(G.crateDark, M.crateDark, { name: 'crates_dark' }));
  scene.add(mergeToMesh(G.crateMetal, M.metal, { name: 'crate_straps' }));
  scene.add(mergeToMesh(G.contTeal, M.containerTeal, { name: 'cont_teal' }));
  scene.add(mergeToMesh(G.contTealMetal, M.metal, { name: 'cont_teal_metal' }));
  scene.add(mergeToMesh(G.contRust, M.containerRust, { name: 'cont_rust' }));
  scene.add(mergeToMesh(G.contRustMetal, M.metal, { name: 'cont_rust_metal' }));
  scene.add(mergeToMesh(G.contBlue, M.containerBlue, { name: 'cont_blue' }));
  scene.add(mergeToMesh(G.contBlueMetal, M.metal, { name: 'cont_blue_metal' }));
  scene.add(mergeToMesh(G.barrier, M.concreteProp, { name: 'barriers' }));
  scene.add(mergeToMesh(G.sandbag, M.sandbag, { name: 'sandbags' }));
  scene.add(mergeToMesh(G.barrelOrange, M.barrelOrange, { name: 'barrel_orange' }));
  scene.add(mergeToMesh(G.barrelTeal, M.barrelTeal, { name: 'barrel_teal' }));
  scene.add(mergeToMesh(G.barrelCream, M.barrelCream, { name: 'barrel_cream' }));
  scene.add(mergeToMesh(G.barrelTrim, M.metalDark, { shadow: false, name: 'barrel_trim' }));

  // ------------------------------------------------------------------ decals & signs
  function addFloorDecal(map, x, z, size, rotation = 0, opacity = 1) {
    const g = new THREE.PlaneGeometry(size, size);
    const m = new THREE.MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: true });
    const mesh = new THREE.Mesh(g, m);
    mesh.rotation.x = -Math.PI / 2; mesh.rotation.z = rotation;
    mesh.position.set(x, 0.022, z);
    mesh.renderOrder = 2;
    scene.add(mesh);
    return mesh;
  }
  addFloorDecal(tex.decalA, SITES.A.decal.x, SITES.A.decal.z, 5.4, 0, 0.92);
  addFloorDecal(tex.decalB, SITES.B.decal.x, SITES.B.decal.z, 5.4, 0, 0.92);

  function addWallSign(map, x, y, z, rotY, w = 2.2, h = 1.1) {
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshStandardMaterial({ map, roughness: 0.7, metalness: 0.1, emissive: 0x232323, emissiveMap: map, emissiveIntensity: 0.35 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z); mesh.rotation.y = rotY;
    scene.add(mesh);
    return mesh;
  }
  addWallSign(tex.signSpawn, 36, 2.75, 51.97, Math.PI, 3.6, 1.8);
  addWallSign(tex.signSpawn, 36, 2.75, 2.03, 0, 3.6, 1.8);
  addWallSign(tex.signA, 65.97, 2.7, 40.5, -Math.PI / 2, 2.8, 1.4);
  addWallSign(tex.signB, 6.03, 2.7, 23.5, Math.PI / 2, 2.8, 1.4);
  addWallSign(tex.signA, 45.97, 2.65, 28.0, -Math.PI / 2, 2.0, 1.0);
  addWallSign(tex.signB, 20.03, 2.65, 30.0, Math.PI / 2, 2.0, 1.0);

  // ------------------------------------------------------------------ spawn barriers
  const barrierTex = makeBarrierTexture();
  const barrierMat = new THREE.MeshBasicMaterial({
    map: barrierTex, color: 0x77e8ff, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });
  const barrierGroup = new THREE.Group();
  const barrierGeo = new THREE.BoxGeometry(1, 3.4, 1);
  const barrierDefs = [
    [28.06, 46, 0.12, 4.0], [36, 44.06, 4.0, 0.12], [43.94, 48, 0.12, 4.0],
    [30.06, 8, 0.12, 4.0], [36, 9.94, 4.0, 0.12], [41.94, 8, 0.12, 4.0],
  ];
  for (const [x, z, w, d] of barrierDefs) {
    const m = new THREE.Mesh(barrierGeo, barrierMat);
    m.scale.set(w, 1, d); m.position.set(x, 1.7, z);
    barrierGroup.add(m);
  }
  scene.add(barrierGroup);

  // ------------------------------------------------------------------ bomb prop
  const bomb = new THREE.Group();
  const bombBody = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.32), new THREE.MeshStandardMaterial({ color: 0x2b2f2c, roughness: 0.7, metalness: 0.2 }));
  bombBody.position.y = 0.09; bombBody.castShadow = true;
  bomb.add(bombBody);
  const bombTape = new THREE.Mesh(new THREE.BoxGeometry(0.47, 0.05, 0.33), new THREE.MeshStandardMaterial({ color: 0xc9a13c, roughness: 0.8 }));
  bombTape.position.y = 0.095; bomb.add(bombTape);
  const bombPad = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.2), new THREE.MeshStandardMaterial({ color: 0x181c20, roughness: 0.5 }));
  bombPad.position.set(0.06, 0.19, 0); bomb.add(bombPad);
  const bombLedMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b, toneMapped: false });
  const bombLed = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), bombLedMat);
  bombLed.position.set(0.09, 0.225, 0.02); bomb.add(bombLed);
  const bombAnt = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.3, 6), new THREE.MeshStandardMaterial({ color: 0x1a1d20 }));
  bombAnt.position.set(-0.17, 0.32, -0.1); bomb.add(bombAnt);
  const bombGlowMat = new THREE.SpriteMaterial({ map: tex.glow, color: 0xff3322, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const bombGlow = new THREE.Sprite(bombGlowMat);
  bombGlow.scale.set(1.15, 1.15, 1); bombGlow.position.set(0, 0.22, 0.02);
  bomb.add(bombGlow);
  bomb.visible = false;
  scene.add(bomb);

  // ------------------------------------------------------------------ distant mesas
  const mesaMats = [
    new THREE.MeshStandardMaterial({ color: 0x8f5f58, roughness: 1 }),
    new THREE.MeshStandardMaterial({ color: 0x76505c, roughness: 1 }),
    new THREE.MeshStandardMaterial({ color: 0xa06a52, roughness: 1 }),
  ];
  const mesas = [
    [-110, -95, 38, 30, 0], [-45, -130, 55, 42, 1], [45, -125, 40, 26, 2], [125, -85, 48, 34, 0],
    [150, 0, 44, 28, 1], [138, 95, 52, 36, 2], [55, 150, 46, 24, 0], [-40, 145, 60, 30, 1],
    [-140, 40, 50, 32, 2],
  ];
  const mesaGeos = [[], [], []];
  for (const [mx, mz, rad, h, mi] of mesas) {
    const g1 = new THREE.CylinderGeometry(rad * 0.62, rad, h, 7, 1);
    g1.rotateY(mx * 0.13); g1.translate(mx, h / 2 - 3, mz);
    mesaGeos[mi].push(g1);
    const g2 = new THREE.CylinderGeometry(rad * 0.3, rad * 0.62, h * 0.22, 7);
    g2.rotateY(mx * 0.13); g2.translate(mx, h + h * 0.09, mz);
    mesaGeos[(mi + 1) % 3].push(g2);
  }
  for (let mi = 0; mi < 3; mi++) {
    const merged = BufferGeometryUtils.mergeGeometries(mesaGeos[mi], false);
    mesaGeos[mi].forEach(g => g.dispose());
    const m = new THREE.Mesh(merged, mesaMats[mi]);
    scene.add(m);
  }

  // ------------------------------------------------------------------ floating dust
  const dustCount = 260;
  const dustPos = new Float32Array(dustCount * 3);
  let seed = 12345;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3] = 4 + rand() * 64;
    dustPos[i * 3 + 1] = 0.4 + rand() * 4.2;
    dustPos[i * 3 + 2] = 4 + rand() * 48;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({ map: tex.glow, color: 0xffd9ad, size: 0.09, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
  const dust = new THREE.Points(dustGeo, dustMat);
  dust.frustumCulled = false;
  scene.add(dust);

  // ------------------------------------------------------------------ update
  let time = 0;
  function update(dt) {
    time += dt;
    barrierTex.offset.y = (time * 0.45) % 1;
    barrierMat.opacity = 0.36 + Math.sin(time * 3.2) * 0.06;
    for (const l of lampPositions) {
      l.light.intensity = l.base * (0.94 + 0.06 * Math.sin(time * 2.1 + l.phase));
    }
    const arr = dustGeo.attributes.position.array;
    for (let i = 0; i < dustCount; i++) {
      arr[i * 3] += dt * (0.08 + (i % 5) * 0.015);
      arr[i * 3 + 1] += Math.sin(time * 0.5 + i) * dt * 0.03;
      if (arr[i * 3] > 68) arr[i * 3] = 4;
    }
    dustGeo.attributes.position.needsUpdate = true;
  }

  return {
    sun, hemi, fill, sky, barrierGroup, bomb, bombLedMat, bombGlowMat, maxAniso,
    setBarriersVisible(v) { barrierGroup.visible = v; },
    update,
    makeLabelSprite,
  };
}
