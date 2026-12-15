// ---------------------------------------------------------------------------
// Stylized low-poly operator models (third person) and weapon props.
// Built facing -Z, feet at y=0.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { TEAMS, WEAPONS } from './config.js';

const SKIN_TONES = [0xd6a47c, 0xb9845f, 0xe0b592, 0xa87552, 0xcaa07c];

const _mats = {};
function mat(key, opts) {
  if (!_mats[key]) _mats[key] = new THREE.MeshStandardMaterial(opts);
  return _mats[key];
}
function gunMats() {
  return {
    dark: mat('gunDark', { color: 0x23272d, roughness: 0.52, metalness: 0.55 }),
    steel: mat('gunSteel', { color: 0x747c86, roughness: 0.38, metalness: 0.75 }),
    wood: mat('gunWood', { color: 0x7d4d2b, roughness: 0.72, metalness: 0.05 }),
    olive: mat('gunOlive', { color: 0x4e5a3e, roughness: 0.68, metalness: 0.15 }),
    black: mat('gunBlack', { color: 0x121519, roughness: 0.45, metalness: 0.4 }),
    gold: mat('gunGold', { color: 0xc8a24c, roughness: 0.4, metalness: 0.65 }),
  };
}

function bx(w, h, d, x, y, z, material, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  if (rx) m.rotation.x = rx; if (ry) m.rotation.y = ry; if (rz) m.rotation.z = rz;
  m.castShadow = true;
  return m;
}
function cyl(r, len, x, y, z, material, seg = 10, axis = 'z') {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), material);
  if (axis === 'z') m.rotation.x = Math.PI / 2;
  else if (axis === 'x') m.rotation.z = Math.PI / 2;
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

// Muzzle positions in weapon-local space. Also used for bot FX origin.
export const WEAPON_MUZZLE = {
  p9: [0, 0.025, -0.27], deagle: [0, 0.03, -0.36], viper: [0, 0.03, -0.56],
  vandal: [0, 0.03, -0.84], ranger: [0, 0.03, -0.86], longbow: [0, 0.035, -1.18],
  breacher: [0, 0.035, -0.96], knife: [0, 0, -0.3],
};

function buildWeaponProp(id) {
  const g = new THREE.Group();
  const gm = gunMats();
  const add = (m) => { g.add(m); return m; };
  const W = WEAPONS[id] || WEAPONS.p9;
  if (id === 'p9') {
    add(bx(0.065, 0.085, 0.28, 0, 0.02, -0.08, gm.dark));
    add(bx(0.068, 0.03, 0.25, 0, 0.075, -0.08, gm.steel));
    add(bx(0.06, 0.17, 0.085, 0, -0.105, 0.035, gm.black, 0.22));
    add(bx(0.03, 0.05, 0.07, 0, -0.03, 0.03, gm.black));
    add(cyl(0.018, 0.06, 0, 0.025, -0.25, gm.steel));
  } else if (id === 'deagle') {
    add(bx(0.075, 0.1, 0.34, 0, 0.03, -0.1, gm.steel));
    add(bx(0.05, 0.055, 0.28, 0, 0.095, -0.12, gm.dark));
    add(bx(0.066, 0.18, 0.095, 0, -0.11, 0.05, gm.black, 0.24));
    add(cyl(0.024, 0.08, 0, 0.035, -0.3, gm.dark));
    add(bx(0.078, 0.025, 0.12, 0, 0.005, -0.24, gm.gold));
  } else if (id === 'viper') {
    add(bx(0.075, 0.12, 0.46, 0, 0.02, -0.18, gm.dark));
    add(bx(0.06, 0.045, 0.22, 0, 0.095, -0.16, gm.black));
    add(cyl(0.022, 0.2, 0, 0.03, -0.5, gm.steel));
    add(bx(0.055, 0.22, 0.08, 0, -0.13, -0.18, gm.black, -0.18));
    add(bx(0.06, 0.17, 0.08, 0, -0.1, 0.06, gm.black, 0.25));
    add(bx(0.055, 0.1, 0.2, 0, 0.0, 0.16, gm.black));
    add(bx(0.085, 0.08, 0.16, 0, 0.0, -0.4, gm.steel));
  } else if (id === 'vandal') {
    add(bx(0.072, 0.11, 0.55, 0, 0.02, -0.22, gm.dark));
    add(bx(0.078, 0.09, 0.3, 0, 0.025, -0.58, gm.wood));
    add(cyl(0.021, 0.42, 0, 0.035, -0.66, gm.steel));
    add(cyl(0.017, 0.3, 0, 0.095, -0.5, gm.dark));
    add(bx(0.055, 0.24, 0.11, 0, -0.14, -0.17, gm.black, -0.28));
    add(bx(0.06, 0.17, 0.085, 0, -0.1, 0.07, gm.wood, 0.3));
    add(bx(0.07, 0.15, 0.34, 0, -0.01, 0.3, gm.wood, 0.06));
    add(bx(0.03, 0.035, 0.04, 0, 0.115, -0.74, gm.steel));
    add(bx(0.078, 0.03, 0.12, 0, -0.025, -0.38, gm.black));
  } else if (id === 'ranger') {
    add(bx(0.072, 0.12, 0.58, 0, 0.02, -0.24, gm.black));
    add(bx(0.08, 0.095, 0.32, 0, 0.025, -0.62, gm.dark));
    add(cyl(0.02, 0.42, 0, 0.035, -0.68, gm.steel));
    add(bx(0.045, 0.055, 0.3, 0, 0.1, -0.25, gm.black));
    add(bx(0.06, 0.05, 0.07, 0, 0.15, 0.05, gm.black));
    add(bx(0.055, 0.23, 0.09, 0, -0.135, -0.16, gm.dark, -0.12));
    add(bx(0.06, 0.17, 0.085, 0, -0.1, 0.07, gm.black, 0.3));
    add(bx(0.07, 0.16, 0.36, 0, -0.005, 0.32, gm.dark, 0.04));
    add(bx(0.05, 0.07, 0.2, 0, 0.02, -0.46, gm.steel));
    add(bx(0.02, 0.06, 0.16, 0, -0.02, -0.38, gm.black));
  } else if (id === 'longbow') {
    add(bx(0.065, 0.105, 0.72, 0, 0.02, -0.3, gm.olive));
    add(cyl(0.02, 0.62, 0, 0.035, -0.88, gm.steel));
    add(cyl(0.015, 0.2, 0, 0.035, -1.2, gm.dark));
    add(cyl(0.045, 0.42, 0, 0.13, -0.3, gm.black));
    add(cyl(0.055, 0.08, 0, 0.13, -0.52, gm.steel));
    add(cyl(0.05, 0.07, 0, 0.13, -0.09, gm.steel));
    add(bx(0.03, 0.05, 0.05, 0.075, 0.13, -0.3, gm.dark));
    add(bx(0.06, 0.17, 0.085, 0, -0.095, 0.06, gm.olive, 0.25));
    add(bx(0.072, 0.15, 0.4, 0, 0.0, 0.32, gm.olive, 0.05));
    add(bx(0.08, 0.09, 0.16, 0, -0.02, -0.02, gm.black));
    add(cyl(0.022, 0.2, 0.07, -0.01, -0.68, gm.dark));
  } else if (id === 'breacher') {
    add(bx(0.078, 0.115, 0.44, 0, 0.02, -0.2, gm.dark));
    add(cyl(0.026, 0.66, 0, 0.055, -0.62, gm.steel));
    add(cyl(0.022, 0.52, 0, 0.005, -0.56, gm.dark));
    add(bx(0.085, 0.075, 0.22, 0, 0.0, -0.54, gm.wood));
    add(bx(0.065, 0.16, 0.34, 0, -0.06, 0.28, gm.wood, 0.1));
    add(bx(0.06, 0.16, 0.085, 0, -0.095, 0.07, gm.black, 0.3));
    add(bx(0.085, 0.03, 0.1, 0, 0.085, -0.86, gm.gold));
  } else if (id === 'knife') {
    add(bx(0.035, 0.05, 0.14, 0, 0, 0.02, gm.black));
    add(bx(0.02, 0.075, 0.26, 0, 0.0, -0.16, gm.steel));
    add(bx(0.05, 0.035, 0.025, 0, 0, -0.045, gm.dark));
  } else {
    add(bx(0.07, 0.11, 0.4, 0, 0.02, -0.15, gm.dark));
  }
  return g;
}

function makeNameSprite(name, colorCss) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 72;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.92, 0.26, 1);
  sprite.renderOrder = 30;
  let lastHp = -1;
  function draw(hp) {
    lastHp = hp;
    g.clearRect(0, 0, 256, 72);
    g.font = '800 28px "Noto Sans CJK SC", "Microsoft YaHei", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(6,10,16,0.65)';
    g.beginPath(); g.roundRect(44, 2, 168, 38, 8); g.fill();
    g.fillStyle = colorCss; g.beginPath(); g.roundRect(44, 2, 6, 38, 3); g.fill();
    g.fillStyle = '#f1eee6'; g.fillText(name, 132, 21);
    // hp bar
    g.fillStyle = 'rgba(6,10,16,0.7)'; g.fillRect(52, 48, 152, 10);
    g.fillStyle = hp > 50 ? '#6ee7b7' : hp > 25 ? '#fbbf24' : '#f87171';
    g.fillRect(54, 50, 148 * Math.max(0, hp) / 100, 6);
    tex.needsUpdate = true;
  }
  draw(100);
  return { sprite, draw, setHp(hp) { if (hp !== lastHp) draw(hp); } };
}

function limbBetween(a, b, thick, material, parent) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const m = new THREE.Mesh(new THREE.BoxGeometry(thick, len, thick), material);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  m.castShadow = true;
  parent.add(m);
  return m;
}

// Soft blob shadow under each character (the sun shadow map is rendered once
// for the static level, so moving characters use cheap ground blobs).
let _blobMat = null;
function getBlobMat() {
  if (_blobMat) return _blobMat;
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  gr.addColorStop(0, 'rgba(0,0,0,0.62)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.36)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  _blobMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0.85, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  return _blobMat;
}

// Merge every mesh in a group that shares a material into one mesh. Animated
// sub-groups (legs, arm rig, weapon holder) keep their own pivots.
function mergeGroup(group) {
  const buckets = new Map();
  for (const child of [...group.children]) {
    if (!child.isMesh) continue;
    child.updateMatrix();
    const g = child.geometry.clone();
    g.applyMatrix4(child.matrix);
    const key = child.material.uuid;
    if (!buckets.has(key)) buckets.set(key, { mat: child.material, geos: [] });
    buckets.get(key).geos.push(g);
    group.remove(child);
    child.geometry.dispose();
  }
  for (const { mat: material, geos } of buckets.values()) {
    const merged = BufferGeometryUtils.mergeGeometries(geos, false);
    geos.forEach(g => g.dispose());
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, material);
    mesh.castShadow = false; mesh.receiveShadow = false;
    group.add(mesh);
  }
  return group;
}

export class CharacterModel {
  constructor(scene, { team = 'blue', weaponId = 'p9', name = '', skin = 0, isAlly = false } = {}) {
    this.scene = scene; this.team = team; this.weaponId = weaponId;
    const T = TEAMS[team];
    this.T = T;
    const cloth = mat('cloth_' + team, { color: T.cloth, roughness: 0.9 });
    const vest = mat('vest_' + team, { color: T.vest, roughness: 0.82 });
    const accent = mat('accent_' + team, { color: T.color, roughness: 0.55, metalness: 0.15, emissive: T.color, emissiveIntensity: 0.22 });
    const accentDim = mat('accentDim_' + team, { color: T.dark, roughness: 0.75 });
    const gear = mat('gear', { color: 0x1a1e24, roughness: 0.8 });
    const skinMat = mat('skin_' + (skin % SKIN_TONES.length), { color: SKIN_TONES[skin % SKIN_TONES.length], roughness: 0.8 });
    const visor = mat('visor_' + team, { color: 0x0c1118, roughness: 0.25, metalness: 0.6, emissive: T.color, emissiveIntensity: 0.55 });
    this.mats = { cloth, vest, accent, accentDim, gear, skinMat, visor };

    this.root = new THREE.Group();
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), getBlobMat());
    blob.rotation.x = -Math.PI / 2; blob.position.y = 0.028; blob.renderOrder = 1;
    this.root.add(blob);
    this.blobShadow = blob;
    this.fall = new THREE.Group();
    this.root.add(this.fall);

    const body = new THREE.Group();
    this.fall.add(body);
    this.body = body;

    // ---- static torso, head, shoulders and gear (merged per material)
    const st = new THREE.Group();
    st.add(bx(0.5, 0.52, 0.3, 0, 1.18, 0, cloth));                       // torso
    st.add(bx(0.55, 0.4, 0.35, 0, 1.24, 0, vest));                        // plate carrier
    for (const ox of [-0.16, 0, 0.16]) {                                  // chest pouches
      st.add(bx(0.12, 0.13, 0.07, ox, 1.16, -0.2, gear));
      st.add(bx(0.09, 0.04, 0.025, ox, 1.2, -0.24, accentDim));
    }
    st.add(bx(0.5, 0.08, 0.36, 0, 1.03, 0, gear));                        // belt
    st.add(bx(0.13, 0.1, 0.05, 0.14, 1.035, -0.19, accent));              // buckle
    st.add(bx(0.32, 0.34, 0.15, 0, 1.24, 0.22, gear));                    // backpack
    st.add(bx(0.2, 0.09, 0.03, 0, 1.34, 0.3, accentDim));
    st.add(bx(0.028, 0.24, 0.028, 0.11, 1.46, 0.24, gear));               // radio
    st.add(bx(0.04, 0.04, 0.04, 0.11, 1.58, 0.24, accent));
    st.add(bx(0.3, 0.1, 0.26, 0, 1.47, 0.01, vest));                      // collar
    st.add(bx(0.42, 0.2, 0.25, 0, 0.92, 0, cloth));                       // hips

    // head (y offset by 1.5 baked in)
    st.add(cyl(0.075, 0.1, 0, 1.53, 0, skinMat, 8, 'y'));
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 10), skinMat);
    skull.scale.set(1, 1.08, 1.02); skull.position.set(0, 1.67, 0);
    st.add(skull);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.165, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), vest);
    dome.scale.set(1, 0.94, 1.08); dome.position.set(0, 1.70, 0.01);
    st.add(dome);
    st.add(bx(0.34, 0.055, 0.36, 0, 1.715, 0.01, accent));               // helmet band
    st.add(bx(0.09, 0.07, 0.07, 0, 1.83, -0.14, gear));                  // NVG mount
    st.add(bx(0.26, 0.075, 0.05, 0, 1.685, -0.135, visor));              // visor
    st.add(bx(0.3, 0.04, 0.05, 0, 1.685, -0.128, gear));
    st.add(bx(0.22, 0.11, 0.12, 0, 1.585, -0.09, gear));                 // mask

    // shoulders
    for (const sx of [-1, 1]) {
      st.add(bx(0.19, 0.17, 0.3, sx * 0.36, 1.38, 0.01, accent));
      st.add(bx(0.16, 0.08, 0.33, sx * 0.37, 1.29, 0.01, accentDim));
    }
    mergeGroup(st);
    body.add(st);

    // ---- arms + weapon rig (pivot around shoulders, rotates with aim pitch)
    this.armRig = new THREE.Group();
    this.armRig.position.set(0, 1.32, -0.02);
    body.add(this.armRig);
    this.weaponHolder = new THREE.Group();
    this.weaponHolder.position.set(0.13, -0.03, -0.4);
    this.armRig.add(this.weaponHolder);
    this.armsHolder = new THREE.Group();
    this.armRig.add(this.armsHolder);
    this.muzzle = new THREE.Object3D();
    this.weaponHolder.add(this.muzzle);

    // ---- legs (2 draw calls per leg: cloth + gear)
    this.legL = new THREE.Group(); this.legL.position.set(-0.145, 0.9, 0);
    this.legR = new THREE.Group(); this.legR.position.set(0.145, 0.9, 0);
    for (const leg of [this.legL, this.legR]) {
      leg.add(bx(0.2, 0.46, 0.24, 0, -0.23, 0, cloth));
      leg.add(bx(0.18, 0.4, 0.21, 0, -0.62, 0, gear));
      leg.add(bx(0.2, 0.13, 0.3, 0, -0.845, -0.035, gear));               // boot toe forward (-z)
      leg.add(bx(0.195, 0.16, 0.17, 0, -0.52, -0.1, accentDim));          // knee pad
      mergeGroup(leg);
    }
    body.add(this.legL); body.add(this.legR);

    // ---- label & hp bar
    this.nameSprite = null;
    this.hp = 100;
    if (name) {
      this.nameSprite = makeNameSprite(name, T.css);
      this.nameSprite.sprite.position.set(0, 2.05, 0);
      this.nameSprite.ally = isAlly;
      this.root.add(this.nameSprite.sprite);
    }

    // animation state
    this.walkPhase = Math.random() * 6;
    this.crouch = 0;
    this.dead = false;
    this.deadTime = 0;
    this.fallSide = 1;
    this.hitFlash = 0;

    this.setWeapon(weaponId);
    scene.add(this.root);
  }

  setWeapon(id) {
    this.weaponId = id;
    const foreZ = { p9: -0.34, deagle: -0.34, viper: -0.52, vandal: -0.62, ranger: -0.64, longbow: -0.7, breacher: -0.62, knife: -0.38 }[id] ?? -0.45;
    // clear holders
    for (const holder of [this.weaponHolder, this.armsHolder]) {
      while (holder.children.length) {
        const c = holder.children[holder.children.length - 1];
        holder.remove(c);
        c.traverse?.(o => { if (o.geometry) o.geometry.dispose(); });
      }
    }
    const w = buildWeaponProp(id);
    mergeGroup(w);
    this.weaponHolder.add(w);
    const mz = WEAPON_MUZZLE[id] || [0, 0, -0.5];
    const anchor = new THREE.Object3D();
    anchor.position.set(mz[0], mz[1], mz[2]);
    this.weaponHolder.add(anchor);
    this.muzzle = anchor;

    const { cloth, gear, accent } = this.mats;
    const rShoulder = new THREE.Vector3(0.34, 0.07, 0.01);
    const rHand = new THREE.Vector3(0.13, -0.09, -0.3);
    const rElbow = new THREE.Vector3(0.42, -0.04, 0.02);
    const lShoulder = new THREE.Vector3(-0.34, 0.07, 0.01);
    const lHand = new THREE.Vector3(id === 'p9' || id === 'deagle' ? 0.06 : 0.11, id === 'p9' || id === 'deagle' ? -0.105 : -0.04, id === 'p9' || id === 'deagle' ? -0.35 : foreZ);
    const lElbow = new THREE.Vector3(-0.34, -0.09, -0.18);
    limbBetween(rShoulder, rElbow, 0.14, cloth, this.armsHolder);
    limbBetween(rElbow, rHand, 0.125, gear, this.armsHolder);
    limbBetween(lShoulder, lElbow, 0.14, cloth, this.armsHolder);
    limbBetween(lElbow, lHand, 0.125, gear, this.armsHolder);
    limbBetween(rElbow.clone().lerp(rHand, 0.14), rElbow.clone().lerp(rHand, 0.3), 0.15, accent, this.armsHolder);
    limbBetween(lElbow.clone().lerp(lHand, 0.14), lElbow.clone().lerp(lHand, 0.3), 0.15, accent, this.armsHolder);
    this.armsHolder.add(bx(0.12, 0.13, 0.14, rHand.x, rHand.y, rHand.z, gear));
    this.armsHolder.add(bx(0.12, 0.11, 0.14, lHand.x, lHand.y, lHand.z, gear));
    mergeGroup(this.armsHolder);
  }

  setLabelVisible(v) { if (this.nameSprite) this.nameSprite.sprite.visible = v && !this.dead; }
  setHp(hp) { this.hp = hp; if (this.nameSprite) this.nameSprite.setHp(hp); }

  reset(x, z, yaw) {
    this.dead = false; this.deadTime = 0; this.crouch = 0; this.hitFlash = 0;
    this.fall.rotation.set(0, 0, 0); this.fall.position.set(0, 0, 0);
    this.body.rotation.set(0, 0, 0); this.body.position.set(0, 0, 0);
    this.legL.rotation.set(0, 0, 0); this.legR.rotation.set(0, 0, 0);
    this.armRig.rotation.set(0, 0, 0);
    this.root.position.set(x, 0, z);
    this.root.rotation.set(0, yaw, 0);
    this.root.visible = true;
    if (this.nameSprite) { this.nameSprite.sprite.visible = !!this.nameSprite.ally; }
    this.setHp(100);
  }

  die() {
    if (this.dead) return;
    this.dead = true; this.deadTime = 0;
    this.fallSide = Math.random() > 0.5 ? 1 : -1;
    if (this.nameSprite) this.nameSprite.sprite.visible = false;
  }

  update(dt, state) {
    const { x, z, yaw = 0, pitch = 0, speed = 0, planting = false, crouch = false } = state;
    this.root.position.set(x, 0, z);
    if (!this.dead) {
      this.root.rotation.y = yaw;
      // walk cycle
      const moveAmt = Math.min(1, speed / 4.5);
      if (speed > 0.15) this.walkPhase += dt * (5.0 + speed * 1.25);
      const swing = Math.sin(this.walkPhase) * 0.62 * moveAmt;
      this.legL.rotation.x = swing;
      this.legR.rotation.x = -swing;
      // crouch / planting pose
      const targetCrouch = (planting || crouch) ? 1 : 0;
      this.crouch += (targetCrouch - this.crouch) * Math.min(1, dt * 9);
      const c = this.crouch;
      this.body.position.y = -0.34 * c + Math.abs(Math.sin(this.walkPhase)) * 0.025 * moveAmt;
      if (c > 0.01) {
        this.legL.rotation.x = this.legL.rotation.x * (1 - c) + (-1.25) * c;
        this.legR.rotation.x = this.legR.rotation.x * (1 - c) + (0.55) * c;
      }
      this.armRig.rotation.x = pitch + Math.sin(this.walkPhase * 2) * 0.025 * moveAmt - c * 0.35;
      this.body.rotation.z = Math.sin(this.walkPhase) * 0.028 * moveAmt;
    } else {
      this.deadTime += dt;
      const t = Math.min(1, this.deadTime / 0.48);
      const ease = 1 - Math.pow(1 - t, 2.2);
      const bounce = t >= 1 ? Math.max(0, 1 - (this.deadTime - 0.48) * 5) * 0.05 * Math.sin((this.deadTime - 0.48) * 22) : 0;
      this.fall.rotation.x = ease * (Math.PI / 2) * 0.94;
      this.fall.position.y = Math.sin(Math.min(1, ease) * Math.PI) * 0.16 + bounce;
      this.fall.rotation.z = ease * 0.12 * this.fallSide;
      this.legL.rotation.x = ease * 0.22; this.legR.rotation.x = -ease * 0.18;
      this.armRig.rotation.x = -0.4 * ease;
    }
    if (this.blobShadow) this.blobShadow.visible = !this.dead;
  }

  dispose() {
    this.scene.remove(this.root);
    this.root.traverse(o => { if (o.geometry) o.geometry.dispose(); });
  }
}
