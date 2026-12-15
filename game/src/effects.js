// ---------------------------------------------------------------------------
// Visual effects: GPU point particles, tracers, pooled decals, dynamic lights,
// smoke clouds, molotov fire, explosions and flash pops.
// ---------------------------------------------------------------------------
import * as THREE from 'three';

function hexToLinear(hex) {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

class ParticleSystem {
  constructor(scene, texture, capacity, additive) {
    this.cap = capacity;
    this.cursor = 0;
    this.pos = new Float32Array(capacity * 3);
    this.vel = new Float32Array(capacity * 3);
    this.col = new Float32Array(capacity * 3);
    this.size0 = new Float32Array(capacity);
    this.size1 = new Float32Array(capacity);
    this.aSize = new Float32Array(capacity);
    this.aAlpha = new Float32Array(capacity);
    this.alpha0 = new Float32Array(capacity);
    this.alpha1 = new Float32Array(capacity);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.grav = new Float32Array(capacity);
    this.active = new Uint8Array(capacity);
    const geo = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.sizeAttr = new THREE.BufferAttribute(this.aSize, 1).setUsage(THREE.DynamicDrawUsage);
    this.alphaAttr = new THREE.BufferAttribute(this.aAlpha, 1).setUsage(THREE.DynamicDrawUsage);
    this.colAttr = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.posAttr);
    geo.setAttribute('aSize', this.sizeAttr);
    geo.setAttribute('aAlpha', this.alphaAttr);
    geo.setAttribute('aColor', this.colAttr);
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: true,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uMap: { value: texture }, uScale: { value: 800 } },
      vertexShader: `
        attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
        varying vec3 vColor; varying float vAlpha; uniform float uScale;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uScale / max(0.25, -mv.z);
          vColor = aColor; vAlpha = aAlpha;
        }`,
      fragmentShader: `
        uniform sampler2D uMap; varying vec3 vColor; varying float vAlpha;
        void main() {
          vec4 t = texture2D(uMap, gl_PointCoord);
          float a = t.a * vAlpha;
          if (a < 0.004) discard;
          gl_FragColor = vec4(vColor * t.rgb, a);
          #include <colorspace_fragment>
        }`,
      toneMapped: false,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 8 : 6;
    scene.add(this.points);
  }

  emit({ x, y, z, vx = 0, vy = 0, vz = 0, size = 0.2, sizeEnd = size, color = 0xffffff,
         alpha = 1, alphaEnd = 0, life = 0.5, drag = 0, gravity = 0 }) {
    let i = -1;
    for (let k = 0; k < 24; k++) {
      const j = (this.cursor + k) % this.cap;
      if (!this.active[j]) { i = j; break; }
    }
    if (i < 0) { i = this.cursor; }
    this.cursor = (i + 1) % this.cap;
    this.active[i] = 1;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    const c = hexToLinear(color);
    this.col[i * 3] = c[0]; this.col[i * 3 + 1] = c[1]; this.col[i * 3 + 2] = c[2];
    this.size0[i] = size; this.size1[i] = sizeEnd;
    this.alpha0[i] = alpha; this.alpha1[i] = alphaEnd;
    this.life[i] = life; this.maxLife[i] = life; this.drag[i] = drag; this.grav[i] = gravity;
    this.aSize[i] = size; this.aAlpha[i] = alpha;
  }

  update(dt, scale) {
    this.material.uniforms.uScale.value = scale;
    const { cap, pos, vel, life, maxLife, active, aSize, aAlpha } = this;
    for (let i = 0; i < cap; i++) {
      if (!active[i]) continue;
      life[i] -= dt;
      if (life[i] <= 0) {
        active[i] = 0; aSize[i] = 0; aAlpha[i] = 0;
        continue;
      }
      const i3 = i * 3;
      const damp = Math.max(0, 1 - this.drag[i] * dt);
      vel[i3] *= damp; vel[i3 + 1] = vel[i3 + 1] * damp + this.grav[i] * dt; vel[i3 + 2] *= damp;
      pos[i3] += vel[i3] * dt; pos[i3 + 1] += vel[i3 + 1] * dt; pos[i3 + 2] += vel[i3 + 2] * dt;
      if (pos[i3 + 1] < 0.03) { pos[i3 + 1] = 0.03; vel[i3 + 1] *= -0.25; }
      const t = 1 - life[i] / maxLife[i];
      aSize[i] = this.size0[i] + (this.size1[i] - this.size0[i]) * t;
      aAlpha[i] = this.alpha0[i] + (this.alpha1[i] - this.alpha0[i]) * t;
    }
    this.posAttr.needsUpdate = true;
    this.sizeAttr.needsUpdate = true;
    this.alphaAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
  }

  reset() {
    this.active.fill(0); this.aSize.fill(0); this.aAlpha.fill(0);
    this.sizeAttr.needsUpdate = true; this.alphaAttr.needsUpdate = true;
  }
}

export class Effects {
  constructor(scene, tex) {
    this.scene = scene; this.tex = tex;
    this.sparks = new ParticleSystem(scene, tex.glow, 520, true);
    this.smoke = new ParticleSystem(scene, tex.smoke[0], 260, false);
    this.flames = new ParticleSystem(scene, tex.flame[0], 220, true);
    this.dust = new ParticleSystem(scene, tex.glow, 120, true);

    // Tracers
    this.tracers = [];
    const tracerGeo = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true);
    tracerGeo.translate(0, 0.5, 0);
    this.tracerGeo = tracerGeo;
    for (let i = 0; i < 28; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffe2a8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const mesh = new THREE.Mesh(tracerGeo, mat);
      mesh.visible = false; mesh.frustumCulled = false;
      scene.add(mesh);
      this.tracers.push({ mesh, mat, life: 0, maxLife: 0.07, active: false });
    }
    this.tracerCursor = 0;

    // Decals: single instanced mesh
    this.decalCap = 110;
    this.decalCursor = 0;
    this.decalData = [];
    const decalMat = new THREE.MeshBasicMaterial({ map: tex.hole, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, toneMapped: true, color: 0xffffff });
    this.decals = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), decalMat, this.decalCap);
    this.decals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.decals.frustumCulled = false; this.decals.renderOrder = 1;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.decalCap; i++) {
      this.decals.setMatrixAt(i, zero);
      this.decalData.push({ active: false, life: 0, maxLife: 14, scale: 0.14 });
    }
    scene.add(this.decals);
    this._dummy = new THREE.Object3D();
    this._zAxis = new THREE.Vector3(0, 0, 1);
    this._n = new THREE.Vector3();

    // Glow sprite pool (muzzle flashes, explosions, bangs)
    this.glows = [];
    for (let i = 0; i < 14; i++) {
      const mat = new THREE.SpriteMaterial({ map: tex.glow, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const s = new THREE.Sprite(mat);
      s.visible = false; s.renderOrder = 9;
      scene.add(s);
      this.glows.push({ sprite: s, mat, life: 0, maxLife: 0.1, active: false, s0: 1, s1: 1, alpha: 1 });
    }
    this.glowCursor = 0;

    // Dynamic point lights. Kept permanently visible (intensity 0 when idle)
    // so adding/removing lights never forces shader recompiles mid-fight.
    this.lights = [];
    for (let i = 0; i < 1; i++) {
      const l = new THREE.PointLight(0xffaa66, 0, 14, 1.8);
      l.intensity = 0;
      scene.add(l);
      this.lights.push({ light: l, life: 0, maxLife: 0.1, peak: 0, active: false });
    }
    this.lightCursor = 0;
    // One shared flickering light for all molotov fires.
    this.fireLight = new THREE.PointLight(0xff7a2e, 0, 12, 1.8);
    this.fireLight.intensity = 0;
    scene.add(this.fireLight);

    // Smoke clouds & fires (visual groups; game logic lives in game.js)
    this.smokeClouds = [];
    this.fires = [];
    this.time = 0;
  }

  reset() {
    this.sparks.reset(); this.smoke.reset(); this.flames.reset(); this.dust.reset();
    for (const t of this.tracers) { t.active = false; t.life = 0; t.mesh.visible = false; }
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.decalCap; i++) { this.decals.setMatrixAt(i, zero); this.decalData[i].active = false; }
    this.decals.instanceMatrix.needsUpdate = true;
    for (const g of this.glows) { g.active = false; g.life = 0; g.sprite.visible = false; }
    for (const l of this.lights) { l.active = false; l.life = 0; l.light.intensity = 0; }
    this.fireLight.intensity = 0;
    for (const c of this.smokeClouds) this.scene.remove(c.group);
    for (const f of this.fires) this.scene.remove(f.group);
    this.smokeClouds.length = 0; this.fires.length = 0;
  }

  // ---------------------------------------------------------------- tracers
  tracer(from, to, color = 0xffe2a8, width = 0.012) {
    const t = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % this.tracers.length;
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.2) return;
    t.mesh.position.copy(from);
    t.mesh.scale.set(width, len, width);
    t.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), this._n.set(dx / len, dy / len, dz / len));
    t.mat.color.setHex(color);
    t.mat.opacity = 0.85;
    t.maxLife = 0.07; t.life = 0.07; t.active = true;
    t.mesh.visible = true;
  }

  // ---------------------------------------------------------------- muzzle
  muzzleFlash(pos, color = 0xffb866, scale = 0.7) {
    this.glow(pos.x, pos.y, pos.z, scale * 0.7, scale * 1.25, color, 0.055, 0.95);
    this.flashLight(pos, 0xffab5e, 14, 0.075, 9);
  }

  // ---------------------------------------------------------------- decals
  decal(point, normal, scale = 0.15, life = 16) {
    const i = this.decalCursor;
    this.decalCursor = (this.decalCursor + 1) % this.decalCap;
    const d = this._dummy;
    d.position.set(point.x + normal.x * 0.025, point.y + normal.y * 0.025, point.z + normal.z * 0.025);
    d.quaternion.setFromUnitVectors(this._zAxis, this._n.set(normal.x, normal.y, normal.z).normalize());
    d.rotateZ((i * 2.399) % (Math.PI * 2));
    d.scale.set(scale, scale, scale);
    d.updateMatrix();
    this.decals.setMatrixAt(i, d.matrix);
    this.decals.instanceMatrix.needsUpdate = true;
    const data = this.decalData[i];
    data.active = true; data.life = life; data.maxLife = life; data.scale = scale;
  }

  // ---------------------------------------------------------------- impacts
  impact(point, normal, kind = 'wall', color = 0xffc86e) {
    if (kind !== 'character') {
      this.decal(point, normal, 0.15, 16);
      const base = kind === 'floor' ? 0x9a8568 : 0xc9b49a;
      for (let i = 0; i < 4; i++) {
        const a = Math.random() * Math.PI * 2;
        this.sparks.emit({
          x: point.x, y: point.y, z: point.z,
          vx: normal.x * 1.8 + Math.cos(a) * 2.2, vy: 0.6 + Math.random() * 2.0, vz: normal.z * 1.8 + Math.sin(a) * 2.2,
          size: 0.07 + Math.random() * 0.06, color: 0xffd27a, alpha: 0.95, alphaEnd: 0, life: 0.22 + Math.random() * 0.2, gravity: -9, drag: 1.2,
        });
      }
      this.smoke.emit({
        x: point.x + normal.x * 0.1, y: point.y + 0.05, z: point.z + normal.z * 0.1,
        vx: normal.x * 0.6, vy: 0.5, vz: normal.z * 0.6,
        size: 0.35, sizeEnd: 1.0, color: base, alpha: 0.42, alphaEnd: 0, life: 0.55 + Math.random() * 0.25, drag: 1.0, gravity: 0.2,
      });
    } else {
      for (let i = 0; i < 5; i++) {
        const a = Math.random() * Math.PI * 2;
        this.sparks.emit({
          x: point.x, y: point.y, z: point.z,
          vx: Math.cos(a) * (1.2 + Math.random() * 2.4) + normal.x, vy: 0.4 + Math.random() * 1.8, vz: Math.sin(a) * (1.2 + Math.random() * 2.4) + normal.z,
          size: 0.09 + Math.random() * 0.07, color, alpha: 1, alphaEnd: 0, life: 0.2 + Math.random() * 0.22, gravity: -6, drag: 2.0,
        });
      }
      this.glow(point.x, point.y, point.z, 0.28, 0.75, color, 0.09, 0.8);
    }
  }

  // ---------------------------------------------------------------- glow / light
  glow(x, y, z, s0, s1, color, life = 0.12, alpha = 0.9) {
    let g = null;
    for (let k = 0; k < this.glows.length; k++) {
      const c = this.glows[(this.glowCursor + k) % this.glows.length];
      if (!c.active) { g = c; this.glowCursor = (this.glowCursor + k + 1) % this.glows.length; break; }
    }
    if (!g) { g = this.glows[this.glowCursor]; this.glowCursor = (this.glowCursor + 1) % this.glows.length; }
    g.active = true; g.life = life; g.maxLife = life; g.s0 = s0; g.s1 = s1; g.alpha = alpha;
    g.sprite.position.set(x, y, z); g.sprite.scale.set(s0, s0, 1);
    g.mat.color.setHex(color); g.mat.opacity = alpha; g.sprite.visible = true;
  }

  flashLight(pos, color, intensity, life, distance = 12) {
    let l = null;
    for (let k = 0; k < this.lights.length; k++) {
      const c = this.lights[(this.lightCursor + k) % this.lights.length];
      if (!c.active) { l = c; this.lightCursor = (this.lightCursor + k + 1) % this.lights.length; break; }
    }
    if (!l) { l = this.lights[this.lightCursor]; this.lightCursor = (this.lightCursor + 1) % this.lights.length; }
    l.active = true; l.life = life; l.maxLife = life; l.peak = intensity;
    l.light.color.setHex(color); l.light.intensity = intensity; l.light.distance = distance;
    l.light.position.set(pos.x, pos.y, pos.z); l.light.intensity = intensity;
  }

  // ---------------------------------------------------------------- grenade FX
  explosion(pos) {
    this.glow(pos.x, pos.y + 0.5, pos.z, 1.5, 7.5, 0xffc070, 0.32, 1.0);
    this.glow(pos.x, pos.y + 0.5, pos.z, 0.8, 3.2, 0xffffff, 0.12, 0.95);
    this.flashLight({ x: pos.x, y: pos.y + 1.0, z: pos.z }, 0xffa04e, 190, 0.42, 24);
    for (let i = 0; i < 36; i++) {
      const a = Math.random() * Math.PI * 2, sp = 2.5 + Math.random() * 8.5, up = 0.5 + Math.random() * 6.5;
      this.sparks.emit({
        x: pos.x, y: pos.y + 0.3, z: pos.z, vx: Math.cos(a) * sp, vy: up, vz: Math.sin(a) * sp,
        size: 0.1 + Math.random() * 0.12, color: Math.random() > 0.5 ? 0xffc46e : 0xff7a36, alpha: 1, alphaEnd: 0,
        life: 0.35 + Math.random() * 0.5, gravity: -13, drag: 1.4,
      });
    }
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2, sp = 0.6 + Math.random() * 1.8;
      this.smoke.emit({
        x: pos.x + Math.cos(a) * 0.4, y: pos.y + 0.4 + Math.random() * 0.6, z: pos.z + Math.sin(a) * 0.4,
        vx: Math.cos(a) * sp, vy: 0.8 + Math.random() * 1.2, vz: Math.sin(a) * sp,
        size: 1.2, sizeEnd: 3.0, color: 0x6f6a66, alpha: 0.55, alphaEnd: 0, life: 1.4 + Math.random() * 1.2, drag: 1.5, gravity: 0.35,
      });
    }
    this.scorch(pos.x, pos.z, 3.0);
  }

  bang(pos) {
    this.glow(pos.x, pos.y + 0.6, pos.z, 1.0, 6.5, 0xffffff, 0.22, 1.0);
    this.glow(pos.x, pos.y + 0.6, pos.z, 0.6, 2.6, 0xd8f2ff, 0.3, 0.9);
    this.flashLight({ x: pos.x, y: pos.y + 0.9, z: pos.z }, 0xe8f4ff, 130, 0.26, 20);
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * Math.PI * 2, sp = 0.5 + Math.random() * 1.4;
      this.smoke.emit({
        x: pos.x, y: pos.y + 0.5, z: pos.z, vx: Math.cos(a) * sp, vy: 0.6 + Math.random(), vz: Math.sin(a) * sp,
        size: 0.8, sizeEnd: 2.2, color: 0xd9e2ea, alpha: 0.4, alphaEnd: 0, life: 0.9 + Math.random() * 0.6, drag: 1.6,
      });
    }
  }

  scorch(x, z, radius = 2.4) {
    this.decal({ x, y: 0.01, z }, { x: 0, y: 1, z: 0 }, radius, 24);
  }

  // ---------------------------------------------------------------- smoke cloud
  spawnSmokeCloud(x, z, radius, duration) {
    const group = new THREE.Group();
    const sprites = [];
    for (let i = 0; i < 11; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.tex.smoke[i % 3], color: 0xc9ccd2, transparent: true, opacity: 0,
        depthWrite: false, toneMapped: true, rotation: (i * 1.7) % 6.28,
      });
      const s = new THREE.Sprite(mat);
      const a = (i / 11) * Math.PI * 2 + (i % 2) * 0.4;
      const rr = i === 0 ? 0 : (0.6 + (i % 4) * 0.32) * radius * 0.62;
      const baseY = 0.9 + (i % 5) * 0.45;
      s.position.set(x + Math.cos(a) * rr, baseY, z + Math.sin(a) * rr);
      s.renderOrder = 5;
      const baseScale = radius * (1.25 + (i % 3) * 0.25);
      s.scale.set(baseScale * 0.4, baseScale * 0.4, 1);
      group.add(s);
      sprites.push({ sprite: s, mat, baseX: s.position.x, baseY, baseZ: s.position.z, baseScale, phase: i * 1.3, rotSpeed: ((i % 2) ? 1 : -1) * (0.06 + (i % 3) * 0.02) });
    }
    this.scene.add(group);
    const cloud = { group, sprites, x, z, radius, age: 0, duration, grow: 1.2 };
    this.smokeClouds.push(cloud);
    return cloud;
  }

  // ---------------------------------------------------------------- fire area
  spawnFire(x, z, radius, duration) {
    const group = new THREE.Group();
    const flames = [];
    for (let i = 0; i < 16; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.tex.flame[i % 3], color: i % 3 === 0 ? 0xffd27a : 0xffffff, transparent: true, opacity: 0.9,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      });
      const s = new THREE.Sprite(mat);
      const a = (i / 16) * Math.PI * 2 + (i % 3) * 0.3;
      const rr = i < 4 ? (i * 0.35) : radius * (0.35 + ((i * 37) % 100) / 160);
      const bx = x + Math.cos(a) * rr, bz = z + Math.sin(a) * rr;
      s.position.set(bx, 0.5, bz);
      s.renderOrder = 7;
      group.add(s);
      flames.push({ sprite: s, mat, bx, bz, baseY: 0.45 + (i % 4) * 0.1, h: 0.9 + (i % 5) * 0.22, w: 0.65 + (i % 3) * 0.22, phase: i * 1.9, speed: 5 + (i % 4) * 1.4 });
    }
    this.scene.add(group);
    const fire = { group, flames, x, z, radius, age: 0, duration };
    this.fires.push(fire);
    this.scorch(x, z, radius * 0.85);
    return fire;
  }

  // ---------------------------------------------------------------- update
  update(dt, pointScale) {
    this.time += dt;
    this.sparks.update(dt, pointScale);
    this.flames.update(dt, pointScale);
    this.dust.update(dt, pointScale);
    this.smoke.update(dt, pointScale);

    for (const t of this.tracers) {
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) { t.active = false; t.mesh.visible = false; continue; }
      t.mat.opacity = 0.85 * (t.life / t.maxLife);
    }
    for (const g of this.glows) {
      if (!g.active) continue;
      g.life -= dt;
      if (g.life <= 0) { g.active = false; g.sprite.visible = false; continue; }
      const t = 1 - g.life / g.maxLife;
      const s = g.s0 + (g.s1 - g.s0) * (1 - (1 - t) * (1 - t));
      g.sprite.scale.set(s, s, 1);
      g.mat.opacity = g.alpha * (1 - t * t);
    }
    for (const l of this.lights) {
      if (!l.active) continue;
      l.life -= dt;
      if (l.life <= 0) { l.active = false; l.light.intensity = 0; continue; }
      const t = l.life / l.maxLife;
      l.light.intensity = l.peak * t * t;
    }
    // shared fire light follows the most recent fire
    if (this.fires.length) {
      const lf = this.fires[this.fires.length - 1];
      const fadeL = Math.min(1, (lf.duration - lf.age) / 0.8) * Math.min(1, lf.age / 0.25);
      this.fireLight.position.set(lf.x, 1.3, lf.z);
      this.fireLight.intensity = 30 * fadeL * (0.8 + 0.2 * Math.sin(this.time * 13.0 + lf.x));
    } else {
      this.fireLight.intensity = 0;
    }
    // decal expiry
    let decalDirty = false;
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.decalCap; i++) {
      const d = this.decalData[i];
      if (!d.active) continue;
      d.life -= dt;
      if (d.life <= 0) { d.active = false; this.decals.setMatrixAt(i, zero); decalDirty = true; }
    }
    if (decalDirty) this.decals.instanceMatrix.needsUpdate = true;

    // smoke clouds
    for (let ci = this.smokeClouds.length - 1; ci >= 0; ci--) {
      const c = this.smokeClouds[ci];
      c.age += dt;
      if (c.age >= c.duration) {
        this.scene.remove(c.group);
        c.sprites.forEach(s => s.mat.dispose());
        this.smokeClouds.splice(ci, 1);
        continue;
      }
      const growT = Math.min(1, c.age / c.grow);
      const ease = 1 - Math.pow(1 - growT, 3);
      const fadeIn = Math.min(1, c.age / 0.35);
      const fadeOut = Math.min(1, (c.duration - c.age) / 1.6);
      const opacity = 0.9 * fadeIn * fadeOut;
      for (const s of c.sprites) {
        const scale = s.baseScale * (0.35 + 0.65 * ease) * (1 + 0.04 * Math.sin(this.time * 0.8 + s.phase));
        s.sprite.scale.set(scale, scale * 0.92, 1);
        s.sprite.position.x = s.baseX + Math.sin(this.time * 0.35 + s.phase) * 0.28 * ease;
        s.sprite.position.y = s.baseY + Math.sin(this.time * 0.5 + s.phase * 1.4) * 0.12;
        s.sprite.position.z = s.baseZ + Math.cos(this.time * 0.3 + s.phase) * 0.28 * ease;
        s.mat.rotation += s.rotSpeed * dt;
        s.mat.opacity = opacity * (0.82 + 0.12 * Math.sin(s.phase));
      }
    }
    // fires
    for (let fi = this.fires.length - 1; fi >= 0; fi--) {
      const f = this.fires[fi];
      f.age += dt;
      if (f.age >= f.duration) {
        this.scene.remove(f.group);
        f.flames.forEach(s => s.mat.dispose());
        this.fires.splice(fi, 1);
        continue;
      }
      const fade = Math.min(1, (f.duration - f.age) / 0.8) * Math.min(1, f.age / 0.25);
      for (const s of f.flames) {
        const n1 = Math.sin(this.time * s.speed + s.phase);
        const n2 = Math.sin(this.time * (s.speed * 1.7) + s.phase * 2.1);
        const h = s.h * (0.8 + 0.28 * n1) * fade;
        s.sprite.scale.set(s.w * (0.85 + 0.15 * n2), h, 1);
        s.sprite.position.set(s.bx + n2 * 0.08, s.baseY + h * 0.38, s.bz + n1 * 0.08);
        s.mat.opacity = 0.82 * fade * (0.8 + 0.2 * n2);
      }
      // embers
      if (Math.random() < dt * 14) {
        const a = Math.random() * Math.PI * 2, rr = Math.random() * f.radius;
        this.sparks.emit({
          x: f.x + Math.cos(a) * rr, y: 0.2, z: f.z + Math.sin(a) * rr,
          vx: (Math.random() - 0.5) * 0.8, vy: 1.2 + Math.random() * 1.6, vz: (Math.random() - 0.5) * 0.8,
          size: 0.06 + Math.random() * 0.05, color: 0xff9a3a, alpha: 0.9, alphaEnd: 0, life: 0.5 + Math.random() * 0.4, gravity: 0.6, drag: 0.5,
        });
      }
    }
  }
}
