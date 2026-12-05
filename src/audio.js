// All sound is synthesised with WebAudio (no audio files): fire alarm, flames, extinguisher, coughing, doors.
export class Audio {
  constructor() { this.ctx = null; this.vol = 0.7; }
  init() {
    if (this.ctx) return;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain(); this.master.gain.value = this.vol; this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      // continuous fire crackle bed
      this.fireGain = this.ctx.createGain(); this.fireGain.gain.value = 0;
      const n = this.noise(true), bp = this.ctx.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.value = 900;
      n.connect(bp).connect(this.fireGain).connect(this.master); n.start();
      // extinguisher hiss
      this.sprayGain = this.ctx.createGain(); this.sprayGain.gain.value = 0;
      const n2 = this.noise(true), hp = this.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800;
      n2.connect(hp).connect(this.sprayGain).connect(this.master); n2.start();
    } catch { this.ctx = null; }
  }
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.value = v; }
  resume() { this.ctx?.resume?.(); }
  suspend() { this.ctx?.suspend?.(); }
  noise(loop) { const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = loop; return s; }

  alarm(on) {
    if (!this.ctx) return;
    if (on && !this.alarmOsc) {
      // classic two-tone electronic sounder, ~1 Hz alternation
      const o = this.ctx.createOscillator(); o.type = 'square';
      const g = this.ctx.createGain(); g.gain.value = 0.07;
      const lfo = this.ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 1.1;
      const lg = this.ctx.createGain(); lg.gain.value = 180;
      o.frequency.value = 820; lfo.connect(lg).connect(o.frequency);
      o.connect(g).connect(this.master); o.start(); lfo.start();
      this.alarmOsc = [o, lfo, g];
    } else if (!on && this.alarmOsc) { this.alarmOsc.forEach((n) => n.stop?.()); this.alarmOsc[2].disconnect(); this.alarmOsc = null; }
  }
  fireLevel(v) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.fireGain.gain.setTargetAtTime(Math.min(0.5, v) * (0.75 + Math.random() * 0.5), t, 0.05);
    if (v > 0.03 && Math.random() < v * 0.6) this.pop(v);
  }
  pop(v) {
    const s = this.noise(false), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 1500 + Math.random() * 2500;
    g.gain.value = Math.min(0.35, v * 0.5);
    g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.05);
    s.connect(f).connect(g).connect(this.master); s.start(0, Math.random()); s.stop(this.ctx.currentTime + 0.06);
  }
  spray(on, type) {
    if (!this.ctx) return;
    this.sprayGain.gain.setTargetAtTime(on ? (type === 'co2' ? 0.4 : 0.22) : 0, this.ctx.currentTime, 0.04);
  }
  cough() {
    if (!this.ctx || this.coughing) return;
    this.coughing = true; setTimeout(() => (this.coughing = false), 900);
    for (let k = 0; k < 2; k++) {
      const t = this.ctx.currentTime + k * 0.28;
      const s = this.noise(false), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter();
      f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = 2.5;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.02); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      s.connect(f).connect(g).connect(this.master); s.start(t, Math.random()); s.stop(t + 0.25);
    }
  }
  thud() { this.tone(90, 0.12, 0.3, 'sine'); }
  click() { this.tone(1400, 0.04, 0.1, 'square'); }
  zap() { this.tone(60, 0.5, 0.35, 'sawtooth'); }
  whoosh() {
    if (!this.ctx) return;
    const s = this.noise(false), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.setValueAtTime(200, this.ctx.currentTime); f.frequency.exponentialRampToValueAtTime(3000, this.ctx.currentTime + 0.4);
    g.gain.setValueAtTime(0.8, this.ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 1.2);
    s.connect(f).connect(g).connect(this.master); s.start(); s.stop(this.ctx.currentTime + 1.3);
  }
  tone(freq, dur, vol, type) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, this.ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    o.connect(g).connect(this.master); o.start(); o.stop(this.ctx.currentTime + dur + 0.02);
  }
}
