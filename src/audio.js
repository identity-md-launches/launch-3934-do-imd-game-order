// @ts-check
// Every sound is made in code with the Web Audio API. Nothing is created before the first click.

export class Sound {
  constructor() {
    /** @type {AudioContext | null} */
    this.ctx = null;
    /** @type {GainNode | null} */
    this.master = null;
    this.muted = localStorage.getItem("kc.muted") === "1";
    /** @type {{ osc: OscillatorNode, osc2: OscillatorNode, gain: GainNode, filter: BiquadFilterNode } | null} */
    this.engine = null;
    /** @type {{ gain: GainNode } | null} */
    this.skid = null;
  }

  /** Call from a click or key handler. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || /** @type {any} */ (window).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") this.ctx.resume();
  }

  /** @param {boolean} muted */
  setMuted(muted) {
    this.muted = muted;
    localStorage.setItem("kc.muted", muted ? "1" : "0");
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(muted ? 0 : 0.8, this.ctx.currentTime, 0.02);
  }

  noiseBuffer() {
    const ctx = /** @type {AudioContext} */ (this.ctx);
    const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  startEngine() {
    if (!this.ctx || !this.master || this.engine) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc.type = "sawtooth";
    osc2.type = "square";
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 420;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    osc.start();
    osc2.start();
    this.engine = { osc, osc2, gain, filter };

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = "bandpass";
    band.frequency.value = 1100;
    band.Q.value = 0.9;
    const sg = ctx.createGain();
    sg.gain.value = 0;
    src.connect(band);
    band.connect(sg);
    sg.connect(this.master);
    src.start();
    this.skid = { gain: sg };
  }

  /** @param {number} speed px/s @param {number} throttle 0..1 @param {number} slip 0..1 */
  drive(speed, throttle, slip) {
    if (!this.ctx || !this.engine || !this.skid) return;
    const t = this.ctx.currentTime;
    const rpm = 46 + Math.min(speed, 460) * 0.24 + throttle * 14;
    this.engine.osc.frequency.setTargetAtTime(rpm, t, 0.05);
    this.engine.osc2.frequency.setTargetAtTime(rpm * 0.5, t, 0.05);
    this.engine.filter.frequency.setTargetAtTime(300 + throttle * 500 + speed, t, 0.08);
    this.engine.gain.gain.setTargetAtTime(0.05 + throttle * 0.05, t, 0.08);
    this.skid.gain.gain.setTargetAtTime(Math.min(0.16, slip * 0.18), t, 0.05);
  }

  quietDrive() {
    if (!this.ctx || !this.engine || !this.skid) return;
    const t = this.ctx.currentTime;
    this.engine.gain.gain.setTargetAtTime(0, t, 0.05);
    this.skid.gain.gain.setTargetAtTime(0, t, 0.05);
  }

  /** @param {number} freq @param {number} when @param {number} dur @param {OscillatorType} type @param {number} vol */
  tone(freq, when, dur, type = "sine", vol = 0.2) {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  coin() {
    this.tone(988, 0, 0.09, "square", 0.08);
    this.tone(1319, 0.07, 0.18, "square", 0.08);
  }

  pickup() {
    [392, 523, 659].forEach((f, i) => this.tone(f, i * 0.07, 0.14, "triangle", 0.18));
  }

  deliver() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, i * 0.09, 0.22, "triangle", 0.2));
  }

  /** @param {number} strength 0..1 */
  crash(strength) {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer();
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = 700;
    const g = ctx.createGain();
    const v = 0.15 + strength * 0.35;
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    src.connect(f);
    f.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + 0.4);
    this.tone(70, 0, 0.25, "sine", 0.3 * (0.4 + strength));
  }

  warn() {
    this.tone(880, 0, 0.08, "sine", 0.1);
  }

  win() {
    [523, 659, 784, 659, 784, 1047].forEach((f, i) => this.tone(f, i * 0.11, 0.25, "triangle", 0.2));
  }

  lose() {
    [392, 330, 262, 196].forEach((f, i) => this.tone(f, i * 0.16, 0.3, "sawtooth", 0.08));
  }

  click() {
    this.tone(660, 0, 0.05, "sine", 0.08);
  }
}
