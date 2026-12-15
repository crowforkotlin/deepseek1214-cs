// ---------------------------------------------------------------------------
// Synthesized WebAudio sound effects. No audio files are loaded.
// ---------------------------------------------------------------------------
export class AudioSys {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.muted = false;
    this.volume = 0.55;
    this.ambientStarted = false;
  }

  init() {
    if (this.ctx) { this.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.18;
      this.master.connect(comp); comp.connect(this.ctx.destination);
      // white noise buffer
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      this.startAmbient();
    } catch (e) { this.ctx = null; }
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }
  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : this.volume, this.ctx.currentTime, 0.03);
  }

  startAmbient() {
    if (this.ambientStarted || !this.ctx) return;
    this.ambientStarted = true;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuf; src.loop = true;
      const filt = this.ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 280; filt.Q.value = 0.4;
      const g = this.ctx.createGain(); g.gain.value = 0.055;
      const lfo = this.ctx.createOscillator(); lfo.frequency.value = 0.09;
      const lfoG = this.ctx.createGain(); lfoG.gain.value = 0.025;
      lfo.connect(lfoG); lfoG.connect(g.gain);
      src.connect(filt); filt.connect(g); g.connect(this.master);
      src.start(); lfo.start();
    } catch (e) { /* ignore */ }
  }

  _pan(pan) {
    if (!this.ctx) return null;
    try {
      if (this.ctx.createStereoPanner) {
        const p = this.ctx.createStereoPanner();
        p.pan.value = Math.max(-1, Math.min(1, pan || 0));
        return p;
      }
    } catch (e) {}
    return null;
  }

  _out(pan) {
    if (this._panNodeChain) {}
    const p = this._pan(pan);
    if (p) { p.connect(this.master); return p; }
    return this.master;
  }

  noise({ dur = 0.2, gain = 0.6, type = 'bandpass', freq = 1200, freqEnd = null, q = 0.8, pan = 0, delay = 0, attack = 0.002 }) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = this.ctx.createBiquadFilter();
    f.type = type; f.frequency.setValueAtTime(freq, t0); f.Q.value = q;
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(this._out(pan));
    src.start(t0, Math.random() * 1.4, dur + 0.05);
  }

  tone({ freq = 440, freqEnd = null, dur = 0.15, gain = 0.25, type = 'sine', pan = 0, delay = 0, attack = 0.003 }) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(freq, t0);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(this._out(pan));
    o.start(t0); o.stop(t0 + dur + 0.03);
  }

  // ---------------------------------------------------------------- weapons
  shot(kind, pan = 0, vol = 1, isPlayer = false) {
    if (!this.ctx) return;
    const v = vol * (isPlayer ? 1.0 : 0.85);
    const noise = (o) => this.noise({ ...o, pan, gain: (o.gain ?? 0.5) * v });
    const tone = (o) => this.tone({ ...o, pan, gain: (o.gain ?? 0.3) * v });
    if (kind === 'pistol') {
      noise({ dur: 0.13, gain: 0.5, type: 'bandpass', freq: 1500, q: 0.7 });
      noise({ dur: 0.05, gain: 0.35, type: 'highpass', freq: 3200 });
      tone({ freq: 170, freqEnd: 65, dur: 0.09, gain: 0.4 });
    } else if (kind === 'deagle') {
      noise({ dur: 0.26, gain: 0.78, type: 'lowpass', freq: 1500, freqEnd: 420, q: 0.6 });
      noise({ dur: 0.06, gain: 0.45, type: 'highpass', freq: 2800 });
      tone({ freq: 130, freqEnd: 42, dur: 0.18, gain: 0.65 });
    } else if (kind === 'smg') {
      noise({ dur: 0.085, gain: 0.42, type: 'bandpass', freq: 1800, q: 0.8 });
      tone({ freq: 200, freqEnd: 85, dur: 0.06, gain: 0.32 });
    } else if (kind === 'vandal') {
      noise({ dur: 0.19, gain: 0.62, type: 'bandpass', freq: 1200, q: 0.6 });
      noise({ dur: 0.07, gain: 0.35, type: 'highpass', freq: 2400 });
      tone({ freq: 140, freqEnd: 48, dur: 0.13, gain: 0.55 });
    } else if (kind === 'ranger') {
      noise({ dur: 0.15, gain: 0.52, type: 'bandpass', freq: 1600, q: 0.65 });
      noise({ dur: 0.05, gain: 0.3, type: 'highpass', freq: 3000 });
      tone({ freq: 165, freqEnd: 60, dur: 0.1, gain: 0.42 });
    } else if (kind === 'sniper') {
      noise({ dur: 0.5, gain: 0.95, type: 'lowpass', freq: 2600, freqEnd: 260, q: 0.5 });
      noise({ dur: 0.08, gain: 0.6, type: 'highpass', freq: 2600 });
      tone({ freq: 105, freqEnd: 28, dur: 0.42, gain: 0.85 });
      this.noise({ dur: 0.45, gain: 0.18 * v, type: 'lowpass', freq: 1100, freqEnd: 180, delay: 0.11, pan });
    } else if (kind === 'shotgun') {
      noise({ dur: 0.34, gain: 0.9, type: 'lowpass', freq: 1400, freqEnd: 300, q: 0.5 });
      noise({ dur: 0.09, gain: 0.5, type: 'highpass', freq: 1800 });
      tone({ freq: 95, freqEnd: 32, dur: 0.26, gain: 0.8 });
    } else if (kind === 'knife') {
      noise({ dur: 0.13, gain: 0.22, type: 'bandpass', freq: 900, freqEnd: 2400, q: 2.2 });
    }
  }

  hit(head = false, isKill = false) {
    if (!this.ctx) return;
    if (head) {
      this.tone({ freq: 1650, freqEnd: 1200, dur: 0.06, gain: 0.28, type: 'triangle' });
      this.tone({ freq: 2350, dur: 0.05, gain: 0.2, type: 'sine', delay: 0.012 });
    } else {
      this.tone({ freq: 1050, freqEnd: 780, dur: 0.045, gain: 0.22, type: 'triangle' });
    }
    if (isKill) {
      this.tone({ freq: 620, freqEnd: 310, dur: 0.12, gain: 0.28, type: 'sine', delay: 0.04 });
      this.tone({ freq: 1480, dur: 0.1, gain: 0.18, type: 'sine', delay: 0.06 });
    }
  }

  dryFire() { this.noise({ dur: 0.035, gain: 0.16, type: 'highpass', freq: 2600 }); }
  reloadStart() {
    this.noise({ dur: 0.07, gain: 0.28, type: 'bandpass', freq: 800, q: 1.5 });
    this.tone({ freq: 420, freqEnd: 240, dur: 0.06, gain: 0.12, type: 'square' });
  }
  reloadEnd() {
    this.noise({ dur: 0.055, gain: 0.32, type: 'bandpass', freq: 1300, q: 1.8, delay: 0.0 });
    this.noise({ dur: 0.045, gain: 0.3, type: 'bandpass', freq: 900, q: 1.8, delay: 0.07 });
  }
  switchWeapon() { this.noise({ dur: 0.06, gain: 0.18, type: 'bandpass', freq: 1100, q: 1.4 }); }
  knifeHit() {
    this.noise({ dur: 0.1, gain: 0.38, type: 'lowpass', freq: 900 });
    this.tone({ freq: 220, freqEnd: 110, dur: 0.09, gain: 0.25 });
  }

  step(pan = 0, vol = 0.25) {
    this.noise({ dur: 0.055, gain: vol, type: 'lowpass', freq: 520, freqEnd: 220, q: 0.6, pan });
    this.noise({ dur: 0.03, gain: vol * 0.35, type: 'bandpass', freq: 1900, q: 1.2, pan, delay: 0.01 });
  }

  buy() {
    this.tone({ freq: 740, dur: 0.07, gain: 0.16, type: 'triangle' });
    this.tone({ freq: 1110, dur: 0.1, gain: 0.16, type: 'triangle', delay: 0.06 });
  }
  deny() {
    this.tone({ freq: 200, freqEnd: 140, dur: 0.13, gain: 0.2, type: 'square' });
  }
  uiClick() { this.tone({ freq: 640, dur: 0.035, gain: 0.1, type: 'triangle' }); }
  pickup() { this.tone({ freq: 520, freqEnd: 880, dur: 0.12, gain: 0.16, type: 'triangle' }); }

  beep(freq = 1900, dur = 0.07, vol = 0.22, pan = 0) {
    this.tone({ freq, dur, gain: vol, type: 'sine', pan });
    this.tone({ freq: freq * 2, dur: dur * 0.7, gain: vol * 0.25, type: 'sine', pan });
  }
  tick() { this.tone({ freq: 1200, dur: 0.025, gain: 0.1, type: 'square' }); }

  explosion(pan = 0, vol = 1) {
    this.noise({ dur: 1.5, gain: 1.15 * vol, type: 'lowpass', freq: 2000, freqEnd: 160, q: 0.5, pan });
    this.noise({ dur: 0.14, gain: 0.7 * vol, type: 'highpass', freq: 1500, pan });
    this.tone({ freq: 82, freqEnd: 24, dur: 0.95, gain: 0.95 * vol, pan });
    this.noise({ dur: 1.2, gain: 0.35 * vol, type: 'lowpass', freq: 500, freqEnd: 120, pan, delay: 0.08 });
  }
  flashbang(pan = 0, vol = 1) {
    this.noise({ dur: 0.16, gain: 0.85 * vol, type: 'highpass', freq: 1800, pan });
    this.tone({ freq: 3600, freqEnd: 3100, dur: 1.8, gain: 0.13 * vol, type: 'sine', pan });
    this.tone({ freq: 5100, dur: 1.2, gain: 0.045 * vol, type: 'sine', pan });
  }
  grenadeBounce(pan = 0, vol = 0.3) {
    this.tone({ freq: 320, freqEnd: 190, dur: 0.07, gain: vol, type: 'triangle', pan });
    this.noise({ dur: 0.04, gain: vol * 0.6, type: 'bandpass', freq: 1700, q: 2, pan });
  }
  hurt(amount = 20) {
    this.tone({ freq: 190, freqEnd: 85, dur: 0.14, gain: Math.min(0.48, 0.16 + amount * 0.008), type: 'sawtooth' });
    this.noise({ dur: 0.09, gain: 0.22, type: 'lowpass', freq: 700 });
  }
  death() {
    this.tone({ freq: 240, freqEnd: 55, dur: 0.5, gain: 0.4, type: 'sawtooth' });
    this.noise({ dur: 0.35, gain: 0.35, type: 'lowpass', freq: 600, freqEnd: 150 });
  }
  plantTick() { this.tick(); }
  plantDone() {
    this.beep(1500, 0.09, 0.25);
    this.beep(2000, 0.12, 0.25, 0, 0.01); // delay ignored? tone accepts delay via beep? keep simple
  }
  roundWin() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((f, i) => this.tone({ freq: f, dur: 0.28, gain: 0.2, type: 'triangle', delay: i * 0.1 }));
    this.tone({ freq: 261, dur: 0.7, gain: 0.16, type: 'sine', delay: 0.05 });
  }
  roundLose() {
    const notes = [392, 349, 294, 233];
    notes.forEach((f, i) => this.tone({ freq: f, dur: 0.32, gain: 0.18, type: 'triangle', delay: i * 0.13 }));
    this.tone({ freq: 147, dur: 0.8, gain: 0.15, type: 'sine', delay: 0.1 });
  }
  phaseStart() {
    this.tone({ freq: 440, dur: 0.12, gain: 0.15, type: 'triangle' });
    this.tone({ freq: 660, dur: 0.16, gain: 0.15, type: 'triangle', delay: 0.1 });
  }
  matchEnd(win) { if (win) this.roundWin(); else this.roundLose(); }
}
