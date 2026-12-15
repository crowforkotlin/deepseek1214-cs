// ---------------------------------------------------------------------------
// First-person weapon viewmodels. Rendered in a separate overlay scene so the
// gun never clips into walls. Includes gloved hands, sway, bob, recoil,
// reload dip, equip raise, bolt cycle and muzzle flash sprites.
// ---------------------------------------------------------------------------
import * as THREE from 'three';
import { WEAPONS, GRENADES } from './config.js';

const _cache = {};
function m(key, opts) {
  if (!_cache[key]) _cache[key] = new THREE.MeshStandardMaterial(opts);
  return _cache[key];
}
function mats() {
  return {
    dark: m('vmDark', { color: 0x23272d, roughness: 0.5, metalness: 0.55 }),
    darker: m('vmDarker', { color: 0x121519, roughness: 0.48, metalness: 0.45 }),
    steel: m('vmSteel', { color: 0x8b95a2, roughness: 0.36, metalness: 0.72 }),
    blade: m('vmBlade', { color: 0xb8c3d0, roughness: 0.22, metalness: 0.85 }),
    wood: m('vmWood', { color: 0x6c4527, roughness: 0.68, metalness: 0.04 }),
    woodDark: m('vmWoodDark', { color: 0x462b18, roughness: 0.72, metalness: 0.04 }),
    olive: m('vmOlive', { color: 0x566243, roughness: 0.62, metalness: 0.2 }),
    tan: m('vmTan', { color: 0x8b785b, roughness: 0.62, metalness: 0.2 }),
    black: m('vmBlack', { color: 0x0c0e12, roughness: 0.42, metalness: 0.4 }),
    gold: m('vmGold', { color: 0xd0a84e, roughness: 0.35, metalness: 0.7 }),
    lens: m('vmLens', { color: 0x3a7cff, roughness: 0.1, metalness: 0.6, emissive: 0x1f4dff, emissiveIntensity: 0.55 }),
    sleeve: m('vmSleeve', { color: 0x213549, roughness: 0.9 }),
    glove: m('vmGlove', { color: 0x1d232c, roughness: 0.85 }),
    glovePad: m('vmGlovePad', { color: 0x36506a, roughness: 0.8 }),
    accent: m('vmAccent', { color: 0x3aa9e0, roughness: 0.5, metalness: 0.2, emissive: 0x14618f, emissiveIntensity: 0.2 }),
  };
}

function bx(w, h, d, x, y, z, material, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  if (rx) mesh.rotation.x = rx; if (ry) mesh.rotation.y = ry; if (rz) mesh.rotation.z = rz;
  return mesh;
}
function cyl(rTop, rBot, len, x, y, z, material, seg = 12, axis = 'z') {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, len, seg), material);
  if (axis === 'z') mesh.rotation.x = Math.PI / 2;
  else if (axis === 'x') mesh.rotation.z = Math.PI / 2;
  mesh.position.set(x, y, z);
  return mesh;
}
function between(a, b, w, d, material) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b);
  const dir = new THREE.Vector3().subVectors(vb, va);
  const len = dir.length();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, d, len), material);
  mesh.position.copy(va).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize());
  return mesh;
}
function addHands(g, M, { left = [0, -0.46, 0.45], grip = [0, -0.08, 0.05], fore = [0, -0.03, -0.5], rightBack = [0.1, -0.34, 0.5], leftBack = [-0.28, -0.34, 0.42] } = {}) {
  // Forearms always run down out of the bottom edge of the view and never
  // reach behind the camera plane.
  rightBack = [rightBack[0] * 0.75, -0.46, Math.min(0.2, rightBack[2] * 0.36)];
  leftBack = [leftBack[0] * 0.65, -0.48, Math.min(0.16, leftBack[2] * 0.32)];
  // right hand at grip, left hand under fore-end
  const lh = [fore[0] - 0.005, fore[1] - 0.055, fore[2]];
  g.add(bx(0.085, 0.088, 0.105, grip[0] + 0.012, grip[1] - 0.012, grip[2], M.glove, 0.25));
  g.add(bx(0.09, 0.03, 0.06, grip[0] + 0.012, grip[1] - 0.036, grip[2] - 0.038, M.glovePad));
  g.add(between([grip[0] + 0.02, grip[1] - 0.06, grip[2] + 0.06], rightBack, 0.11, 0.12, M.sleeve));
  g.add(bx(0.116, 0.02, 0.09, grip[0] + 0.02, grip[1] - 0.05, grip[2] + 0.1, M.accent));
  g.add(bx(0.08, 0.068, 0.115, lh[0], lh[1], lh[2], M.glove, -0.1));
  g.add(bx(0.085, 0.026, 0.065, lh[0], lh[1] + 0.028, lh[2] - 0.036, M.glovePad));
  g.add(between([lh[0] - 0.02, lh[1] - 0.03, lh[2] + 0.05], leftBack, 0.11, 0.12, M.sleeve));
  g.add(bx(0.116, 0.02, 0.09, lh[0] - 0.06, lh[1] - 0.02, lh[2] + 0.16, M.accent, 0, 0.5, 0));
}

function muzzleAnchor(g, x, y, z) {
  const a = new THREE.Object3D(); a.position.set(x, y, z); g.add(a);
  return a;
}

function buildVM(id) {
  const M = mats();
  const g = new THREE.Group();
  let muzzle = null, reloadAxis = 'down';
  const add = (mesh) => { g.add(mesh); return mesh; };

  if (id === 'p9') {
    add(bx(0.07, 0.085, 0.3, 0, 0.03, -0.09, M.dark));
    add(bx(0.074, 0.03, 0.27, 0, 0.085, -0.1, M.steel));
    for (let i = 0; i < 6; i++) add(bx(0.02, 0.012, 0.022, 0, 0.102, -0.21 + i * 0.04, M.steel));
    add(bx(0.066, 0.18, 0.09, 0, -0.105, 0.035, M.black, 0.24));
    add(bx(0.07, 0.03, 0.095, 0, -0.02, 0.02, M.dark));
    add(bx(0.02, 0.045, 0.06, 0, -0.04, -0.02, M.dark));
    add(cyl(0.02, 0.02, 0.07, 0, 0.03, -0.275, M.steel));
    add(bx(0.012, 0.022, 0.02, 0, 0.105, -0.235, M.accent));
    add(bx(0.01, 0.02, 0.02, 0, 0.105, 0.03, M.accent));
    addHands(g, M, { grip: [0, -0.08, 0.04], fore: [0.0, -0.12, 0.04], rightBack: [0.1, -0.34, 0.48], leftBack: [-0.26, -0.33, 0.42] });
    muzzle = muzzleAnchor(g, 0, 0.03, -0.32);
  } else if (id === 'deagle') {
    add(bx(0.082, 0.1, 0.36, 0, 0.035, -0.12, M.steel));
    add(bx(0.06, 0.06, 0.3, 0, 0.1, -0.14, M.dark));
    for (let i = 0; i < 5; i++) add(bx(0.05, 0.016, 0.02, 0, 0.132, -0.26 + i * 0.05, M.darker));
    add(bx(0.07, 0.19, 0.1, 0, -0.115, 0.055, M.black, 0.26));
    add(bx(0.074, 0.035, 0.12, 0, -0.005, -0.25, M.gold));
    add(cyl(0.026, 0.026, 0.1, 0, 0.04, -0.33, M.dark));
    add(bx(0.018, 0.05, 0.05, 0, 0.02, 0.04, M.steel));
    addHands(g, M, { grip: [0, -0.1, 0.07], fore: [0.0, -0.14, 0.06], rightBack: [0.1, -0.36, 0.5], leftBack: [-0.27, -0.35, 0.44] });
    muzzle = muzzleAnchor(g, 0, 0.04, -0.39);
  } else if (id === 'viper') {
    add(bx(0.08, 0.125, 0.5, 0, 0.02, -0.2, M.dark));
    add(bx(0.07, 0.045, 0.3, 0, 0.1, -0.2, M.darker));
    for (let i = 0; i < 8; i++) add(bx(0.06, 0.014, 0.03, 0, 0.128, -0.32 + i * 0.04, M.steel));
    add(bx(0.085, 0.09, 0.17, 0, 0.015, -0.45, M.steel));
    add(cyl(0.024, 0.024, 0.24, 0, 0.035, -0.58, M.darker));
    add(cyl(0.035, 0.035, 0.07, 0, 0.035, -0.7, M.steel));
    add(bx(0.06, 0.25, 0.09, 0, -0.145, -0.2, M.black, -0.17));
    add(bx(0.065, 0.19, 0.09, 0, -0.11, 0.065, M.black, 0.27));
    add(bx(0.06, 0.11, 0.24, 0, 0.0, 0.17, M.dark));
    add(bx(0.065, 0.08, 0.07, 0, 0.02, 0.31, M.black));
    add(bx(0.03, 0.05, 0.13, 0, 0.125, -0.08, M.dark));
    add(bx(0.02, 0.05, 0.02, 0, 0.135, -0.42, M.accent));
    addHands(g, M, { grip: [0, -0.1, 0.07], fore: [0, -0.02, -0.42], rightBack: [0.11, -0.36, 0.52], leftBack: [-0.28, -0.36, 0.35] });
    muzzle = muzzleAnchor(g, 0, 0.035, -0.75);
  } else if (id === 'vandal') {
    add(bx(0.078, 0.115, 0.62, 0, 0.02, -0.25, M.dark));
    add(bx(0.085, 0.095, 0.34, 0, 0.025, -0.66, M.wood));
    add(bx(0.06, 0.03, 0.34, 0, 0.082, -0.66, M.woodDark));
    add(cyl(0.024, 0.024, 0.48, 0, 0.035, -0.74, M.darker));
    add(cyl(0.02, 0.02, 0.34, 0, 0.1, -0.56, M.dark));
    add(bx(0.035, 0.07, 0.04, 0, 0.12, -0.9, M.steel));
    add(bx(0.036, 0.06, 0.03, 0, 0.125, -0.58, M.steel));
    add(bx(0.03, 0.065, 0.03, 0, 0.125, 0.0, M.steel));
    add(bx(0.06, 0.27, 0.125, 0, -0.16, -0.19, M.black, -0.3));
    add(bx(0.064, 0.2, 0.095, 0, -0.115, 0.075, M.wood, 0.3));
    add(bx(0.08, 0.17, 0.38, 0, -0.015, 0.34, M.wood, 0.06));
    add(bx(0.084, 0.03, 0.1, 0, 0.05, 0.5, M.woodDark));
    add(bx(0.085, 0.032, 0.14, 0, -0.032, -0.38, M.black));
    add(bx(0.088, 0.025, 0.1, 0, 0.03, -0.76, M.woodDark));
    add(bx(0.02, 0.04, 0.11, 0.045, 0.03, -0.16, M.steel));
    add(bx(0.03, 0.022, 0.03, 0, 0.148, -0.9, M.accent));
    addHands(g, M, { grip: [0, -0.11, 0.08], fore: [0, -0.03, -0.52], rightBack: [0.11, -0.38, 0.56], leftBack: [-0.3, -0.36, 0.34] });
    muzzle = muzzleAnchor(g, 0, 0.035, -0.99);
  } else if (id === 'ranger') {
    add(bx(0.078, 0.12, 0.64, 0, 0.02, -0.27, M.tan));
    add(bx(0.086, 0.1, 0.36, 0, 0.025, -0.69, M.tan));
    add(cyl(0.023, 0.023, 0.46, 0, 0.035, -0.76, M.darker));
    add(cyl(0.032, 0.032, 0.09, 0, 0.035, -0.93, M.darker));
    add(bx(0.046, 0.06, 0.34, 0, 0.1, -0.27, M.black));
    add(bx(0.06, 0.075, 0.09, 0, 0.155, -0.05, M.black));
    add(bx(0.07, 0.06, 0.09, 0, 0.155, 0.07, M.black));
    add(bx(0.02, 0.03, 0.08, 0, 0.195, 0.01, M.darker));
    add(bx(0.075, 0.04, 0.11, 0, 0.095, 0.08, M.dark));
    add(bx(0.058, 0.26, 0.1, 0, -0.15, -0.17, M.dark, -0.13));
    add(bx(0.064, 0.2, 0.095, 0, -0.115, 0.075, M.black, 0.3));
    add(bx(0.08, 0.17, 0.4, 0, -0.005, 0.36, M.dark, 0.04));
    add(bx(0.07, 0.2, 0.09, 0, -0.115, -0.46, M.black, 0.12));
    add(bx(0.086, 0.035, 0.15, 0, -0.018, -0.42, M.dark));
    add(bx(0.08, 0.025, 0.12, 0, -0.005, 0.14, M.gold));
    add(bx(0.02, 0.04, 0.12, 0.045, 0.03, -0.18, M.steel));
    add(bx(0.03, 0.025, 0.03, 0, 0.105, -0.45, M.accent));
    addHands(g, M, { grip: [0, -0.11, 0.08], fore: [0, -0.03, -0.5], rightBack: [0.11, -0.38, 0.58], leftBack: [-0.3, -0.36, 0.34] });
    muzzle = muzzleAnchor(g, 0, 0.035, -1.0);
  } else if (id === 'longbow') {
    add(bx(0.068, 0.105, 0.78, 0, 0.02, -0.3, M.olive));
    add(bx(0.075, 0.1, 0.38, 0, 0.0, -0.72, M.olive));
    add(cyl(0.022, 0.022, 0.7, 0, 0.04, -0.95, M.darker));
    add(cyl(0.03, 0.03, 0.12, 0, 0.04, -1.33, M.dark));
    add(bx(0.09, 0.085, 0.3, 0, -0.01, -0.78, M.olive));
    // scope
    add(cyl(0.05, 0.05, 0.5, 0, 0.145, -0.34, M.black));
    add(cyl(0.062, 0.062, 0.08, 0, 0.145, -0.6, M.dark));
    add(cyl(0.058, 0.058, 0.08, 0, 0.145, -0.16, M.dark));
    add(cyl(0.052, 0.052, 0.012, 0, 0.145, -0.646, M.lens));
    add(bx(0.04, 0.07, 0.04, 0.07, 0.15, -0.34, M.steel));
    add(bx(0.025, 0.055, 0.03, 0, 0.205, -0.34, M.steel));
    add(bx(0.03, 0.065, 0.06, 0, 0.09, -0.34, M.dark));
    add(bx(0.03, 0.065, 0.06, 0, 0.09, -0.12, M.dark));
    // bolt handle
    add(cyl(0.013, 0.013, 0.11, 0.07, 0.035, 0.04, M.steel, 8, 'x'));
    add(new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), M.black)).position.set(0.13, 0.035, 0.04);
    add(bx(0.06, 0.17, 0.095, 0, -0.1, 0.08, M.olive, 0.25));
    add(bx(0.078, 0.16, 0.42, 0, -0.005, 0.36, M.olive, 0.05));
    add(bx(0.08, 0.07, 0.14, 0, 0.065, 0.5, M.black));
    add(bx(0.085, 0.04, 0.2, 0, 0.03, -0.02, M.dark));
    add(cyl(0.02, 0.02, 0.28, 0.075, -0.02, -0.72, M.dark));
    add(bx(0.03, 0.025, 0.03, 0, 0.148, -0.68, M.accent));
    addHands(g, M, { grip: [0, -0.1, 0.09], fore: [0, -0.04, -0.68], rightBack: [0.11, -0.38, 0.62], leftBack: [-0.3, -0.38, 0.2] });
    muzzle = muzzleAnchor(g, 0, 0.04, -1.4);
  } else if (id === 'breacher') {
    add(bx(0.082, 0.115, 0.46, 0, 0.02, -0.19, M.dark));
    add(cyl(0.03, 0.03, 0.74, 0, 0.06, -0.7, M.steel));
    add(cyl(0.025, 0.025, 0.6, 0, 0.012, -0.62, M.darker));
    add(bx(0.095, 0.085, 0.24, 0, 0.005, -0.56, M.wood));
    for (let i = 0; i < 4; i++) add(bx(0.098, 0.02, 0.028, 0, 0.005, -0.48 - i * 0.05, M.woodDark));
    add(bx(0.068, 0.17, 0.36, 0, -0.06, 0.3, M.wood, 0.1));
    add(bx(0.07, 0.06, 0.14, 0, 0.04, 0.48, M.black));
    add(bx(0.064, 0.17, 0.09, 0, -0.1, 0.08, M.black, 0.3));
    add(bx(0.085, 0.035, 0.1, 0, 0.1, -0.86, M.gold));
    add(bx(0.02, 0.022, 0.02, 0, 0.104, -0.3, M.accent));
    add(bx(0.05, 0.03, 0.16, 0, 0.115, -0.2, M.dark));
    addHands(g, M, { grip: [0, -0.1, 0.09], fore: [0, -0.02, -0.56], rightBack: [0.11, -0.38, 0.58], leftBack: [-0.3, -0.37, 0.26] });
    muzzle = muzzleAnchor(g, 0, 0.06, -1.09);
  } else if (id === 'knife') {
    add(bx(0.036, 0.048, 0.15, 0, 0, 0.03, M.dark));
    for (let i = 0; i < 4; i++) add(bx(0.04, 0.054, 0.016, 0, 0, -0.03 + i * 0.032, M.black));
    add(bx(0.064, 0.022, 0.26, 0, 0.002, -0.165, M.blade));
    add(bx(0.012, 0.03, 0.27, 0, 0.018, -0.165, M.steel));
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.001, 0.04, 0.12, 4), M.blade);
    tip.scale.set(1, 1, 0.3); tip.rotation.x = -Math.PI / 2; tip.rotation.z = Math.PI / 4; tip.position.set(0, 0.002, -0.355);
    g.add(tip);
    add(bx(0.075, 0.03, 0.028, 0, 0, -0.045, M.gold));
    // holding hand
    g.add(bx(0.09, 0.1, 0.12, 0.004, -0.02, 0.045, M.glove, 0.08));
    g.add(bx(0.094, 0.03, 0.075, 0.004, -0.052, 0.028, M.glovePad));
    g.add(between([0.02, -0.06, 0.08], [0.14, -0.46, 0.16], 0.105, 0.11, M.sleeve));
    g.add(bx(0.112, 0.02, 0.09, 0.05, -0.12, 0.1, M.accent));
    muzzle = muzzleAnchor(g, 0, 0, -0.36);
  }
  g.userData.muzzle = muzzle;
  return g;
}

function buildVMGrenade() {
  const M = mats();
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 12), m('vmNadeBody', { color: 0x3d4a3f, roughness: 0.5, metalness: 0.4 })));
  const bandMat = new THREE.MeshStandardMaterial({ color: 0xff7b3a, roughness: 0.4, metalness: 0.3, emissive: 0xff7b3a, emissiveIntensity: 0.25 });
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.045, 16, 1, true), bandMat);
  g.add(band);
  g.add(bx(0.05, 0.055, 0.05, 0, 0.1, 0, M.steel));
  g.add(bx(0.022, 0.09, 0.03, 0.05, 0.075, 0, M.steel, 0, 0, -0.5));
  g.add(bx(0.09, 0.12, 0.13, -0.01, -0.025, 0.02, M.glove, 0.1));
  g.add(bx(0.095, 0.04, 0.08, -0.01, -0.065, 0.01, M.glovePad));
  g.add(between([0.0, -0.07, 0.08], [0.12, -0.34, 0.48], 0.115, 0.12, M.sleeve));
  g.add(bx(0.12, 0.02, 0.09, 0.05, -0.13, 0.18, M.accent));
  g.userData.bandMat = bandMat;
  g.userData.muzzle = muzzleAnchor(g, 0, 0.1, -0.05);
  return g;
}

// Rest poses per weapon: [x, y, z, rotX, rotY, rotZ, scale]
const REST = {
  p9:      [0.178, -0.145, -0.54, 0.02, 0.12, 0.02, 0.62],
  deagle:  [0.18, -0.152, -0.55, 0.03, 0.12, 0.02, 0.6],
  viper:   [0.165, -0.152, -0.5, 0.02, 0.11, 0.0, 0.62],
  vandal:  [0.165, -0.158, -0.5, 0.025, 0.11, 0.0, 0.6],
  ranger:  [0.165, -0.158, -0.5, 0.025, 0.11, 0.0, 0.6],
  longbow: [0.17, -0.158, -0.46, 0.02, 0.11, 0.0, 0.55],
  breacher:[0.165, -0.158, -0.48, 0.025, 0.11, 0.0, 0.6],
  knife:   [0.175, -0.15, -0.5, -0.06, 0.52, -0.38, 0.74],
  nade:    [0.17, -0.148, -0.5, 0.0, 0.15, 0.0, 0.85],
};

export class ViewModel {
  constructor(tex) {
    this.tex = tex;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.01, 12);
    this.hemi = new THREE.HemisphereLight(0xf2f3ff, 0x4a3d36, 1.0);
    this.scene.add(this.hemi);
    const key = new THREE.DirectionalLight(0xfff1de, 2.15);
    key.position.set(-1.2, 1.8, 1.6);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x8fb4ff, 0.95);
    rim.position.set(1.6, 0.4, 0.4);
    this.scene.add(rim);
    const warm = new THREE.DirectionalLight(0xffb47a, 0.38);
    warm.position.set(0.8, -0.4, 1.0);
    this.scene.add(warm);

    this.rig = new THREE.Group();
    this.scene.add(this.rig);
    this.weapon = null;
    this.currentId = null;
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.muzzle, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0 }));
    this.flash.visible = false;
    this.flash.renderOrder = 50;
    this.rig.add(this.flash);
    this.flashLife = 0;

    // animation state
    this.swayX = 0; this.swayY = 0;
    this.bobPhase = 0;
    this.kick = 0; this.kickRot = 0;
    this.reloadT = -1; this.reloadDur = 1;
    this.equipT = 1; this.equipFrom = 0;
    this.boltT = -1; this.boltDur = 1;
    this.swingT = -1; this.swingDur = 0.35;
    this.scoped = false;
    this.weaponGroups = {};
    this.nadeGroup = null;
    this.rest = REST.p9;
  }

  getGroup(id) {
    if (id.startsWith('nade:')) {
      if (!this.nadeGroup) this.nadeGroup = buildVMGrenade();
      const type = id.slice(5);
      const G = GRENADES[type] || GRENADES.he;
      this.nadeGroup.userData.bandMat.color.setHex(G.band);
      this.nadeGroup.userData.bandMat.emissive.setHex(G.band);
      return this.nadeGroup;
    }
    if (!this.weaponGroups[id]) this.weaponGroups[id] = buildVM(id);
    return this.weaponGroups[id];
  }

  setWeapon(id, { animate = true } = {}) {
    if (id === this.currentId) return;
    if (this.weapon) this.weapon.visible = false;
    const g = this.getGroup(id);
    if (g.parent !== this.rig) this.rig.add(g);
    g.visible = true;
    this.weapon = g; this.currentId = id;
    const key = id.startsWith('nade:') ? 'nade' : id;
    this.rest = REST[key] || REST.p9;
    this.applyRest();
    if (animate) { this.equipT = 0; } else { this.equipT = 1; }
    this.reloadT = -1; this.boltT = -1;
    this.flash.visible = false; this.flashLife = 0;
  }

  applyRest() {
    const r = this.rest;
    this.rig.position.set(r[0], r[1], r[2]);
    this.rig.rotation.set(r[3], r[4], r[5], 'YXZ');
    this.rig.scale.setScalar(r[6]);
  }

  addLookDelta(dx, dy) {
    this.swayX = Math.max(-1, Math.min(1, this.swayX + dx * 0.0032));
    this.swayY = Math.max(-1, Math.min(1, this.swayY + dy * 0.0032));
  }

  onFire(weaponId) {
    this.kick = 1;
    this.kickRot = 1;
    // show muzzle flash sprite
    const w = this.weapon;
    if (w && w.userData.muzzle) {
      const p = w.userData.muzzle.position;
      const parent = w;
      this.flash.visible = true;
      this.flash.position.copy(p);
      // The sprite is in rig space, weapon sits at origin of rig (children), so local == rig local.
      const s = 0.3 + Math.random() * 0.13;
      this.flash.scale.set(s, s, 1);
      this.flash.material.rotation = Math.random() * Math.PI * 2;
      this.flash.material.opacity = 1;
      this.flashLife = 0.055;
      if (parent !== this.rig) {
        // weapon groups have no offset of their own; rest pose is on rig
      }
    }
  }

  onReload(duration) {
    this.reloadT = 0; this.reloadDur = duration;
  }

  onBolt(duration) {
    this.boltT = 0; this.boltDur = duration;
  }

  onSwing() {
    this.swingT = 0;
  }

  cancelReload() { this.reloadT = -1; }

  update(dt, { scoped = false, speed = 0, onGround = true, reloadRemaining = 0, reloadTotal = 0 } = {}) {
    this.scoped = scoped;
    // decay sway & kick
    const swayDamp = Math.exp(-9 * dt);
    this.swayX *= swayDamp; this.swayY *= swayDamp;
    this.kick += (0 - this.kick) * Math.min(1, dt * 15);
    this.kickRot += (0 - this.kickRot) * Math.min(1, dt * 13);

    if (this.equipT < 1) this.equipT = Math.min(1, this.equipT + dt / 0.34);
    if (this.reloadT >= 0) {
      this.reloadT += dt;
      if (this.reloadT > this.reloadDur) this.reloadT = -1;
    }
    if (this.boltT >= 0) {
      this.boltT += dt;
      if (this.boltT > this.boltDur) this.boltT = -1;
    }
    if (this.swingT >= 0) {
      this.swingT += dt;
      if (this.swingT > this.swingDur) this.swingT = -1;
    }
    if (this.flashLife > 0) {
      this.flashLife -= dt;
      if (this.flashLife <= 0) { this.flash.visible = false; this.flash.material.opacity = 0; }
      else this.flash.material.opacity = Math.min(1, this.flashLife / 0.045);
    }

    if (!this.weapon) return;
    this.weapon.visible = !scoped;
    this.flash.visible = this.flash.visible && !scoped;

    const R = this.rest;
    let px = R[0], py = R[1], pz = R[2];
    let rx = R[3], ry = R[4], rz = R[5];

    // look sway
    ry += -this.swayX * 0.055;
    rx += this.swayY * 0.045;
    px += -this.swayX * 0.012;
    py += this.swayY * 0.008;

    // movement bob
    const bobAmt = onGround ? Math.min(1, speed / 5.2) : 0;
    if (bobAmt > 0.02) {
      this.bobPhase += dt * (5.5 + speed * 1.3);
      px += Math.sin(this.bobPhase) * 0.012 * bobAmt;
      py += -Math.abs(Math.cos(this.bobPhase)) * 0.011 * bobAmt + 0.004 * bobAmt;
      rz += Math.sin(this.bobPhase) * 0.025 * bobAmt;
    } else {
      this.bobPhase += dt * 1.4;
      py += Math.sin(this.bobPhase) * 0.0025;
    }

    // recoil kick (weapon pulls back & tilts up)
    pz += this.kick * 0.075;
    py += this.kickRot * 0.018;
    rx += this.kickRot * 0.11;

    // equip raise
    const eq = 1 - Math.pow(1 - this.equipT, 2.2);
    py -= (1 - eq) * 0.34;
    rx -= (1 - eq) * 0.85;
    rz += (1 - eq) * 0.25;

    // reload dip (u-shaped curve)
    if (this.reloadT >= 0) {
      const t = Math.min(1, this.reloadT / this.reloadDur);
      const curve = Math.sin(Math.PI * Math.min(1, t * 1.15));
      py -= curve * 0.22;
      rx -= curve * 0.55;
      rz += curve * 0.35;
      px += curve * 0.02;
      // small shake during mid reload
      if (t > 0.35 && t < 0.75) {
        const k = Math.sin(t * 42) * 0.012;
        py += k; rz += k * 0.8;
      }
    }
    // sniper bolt cycle
    if (this.boltT >= 0) {
      const t = Math.min(1, this.boltT / this.boltDur);
      const curve = Math.sin(Math.PI * t);
      rx -= curve * 0.2;
      rz += curve * 0.32;
      py -= curve * 0.07;
      px += curve * 0.03;
    }
    // knife slash
    if (this.swingT >= 0) {
      const t = Math.min(1, this.swingT / this.swingDur);
      const curve = Math.sin(Math.PI * t);
      ry += -curve * 0.95;
      rz += curve * 0.65;
      px += -curve * 0.17;
      py += curve * 0.05;
      rx -= curve * 0.25;
    }

    this.rig.position.set(px, py, pz);
    this.rig.rotation.set(rx, ry, rz, 'YXZ');
  }

  resize(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  render(renderer) {
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
  }
}
