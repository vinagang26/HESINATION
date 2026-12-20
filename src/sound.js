import { responseKmh } from './drive.js';

// Keep the normal mix linear and gently saturate only coincident loud peaks.
// WaveShaper clamps its input at ±1, so leave room for the summed voices.
function protectOutput(ctx, master, { softKnee: knee, ceiling }) {
  const headroom = 4;
  const range = ceiling - knee;
  const curve = new Float32Array(4097);
  for (let i = 0; i < curve.length; i++) {
    const x = headroom * (2 * i / (curve.length - 1) - 1);
    const excess = Math.max(0, Math.abs(x) - knee);
    curve[i] = excess ? Math.sign(x) * (knee + range * Math.tanh(excess / range)) : x;
  }
  master.connect(new GainNode(ctx, { gain: 1 / headroom }))
    .connect(new WaveShaperNode(ctx, { curve })).connect(ctx.destination);
}

export class DriveSound {
  sfxLevel = 1;

  constructor(tune) {
    this.tune = tune;
    this.gear = 0;
    this.shiftRemaining = 0;
    this.muted = false;
    window.addEventListener('keydown', event => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.code === 'KeyM') {
        this.muted = !this.muted;
        this.volume();
      }
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyM'].includes(event.code)) this.unlock();
    });
    window.addEventListener('pointerdown', () => this.unlock());
    document.addEventListener('visibilitychange', () => this.volume());
  }

  // Browsers require a user gesture before Web Audio can play.
  unlock() {
    if (this.paused || !window.AudioContext || this.muted) return;
    if (!this.ctx) this.start();
    if (this.ctx.state !== 'running') this.ctx.resume();
  }

  setCrashed(crashed) {
    this.crashed = crashed;
    this.gear = this.shiftRemaining = 0;
    this.volume();
  }

  volume() {
    if (!this.ctx) return;
    const level = this.paused || this.muted || this.crashed || document.hidden ? 0 : this.tune.master;
    this.master.gain.setTargetAtTime(level, this.ctx.currentTime, this.tune.fadeTime);
  }

  setSfx(level) {
    this.sfxLevel = level;
    if (this.ctx) this.sfx.gain.setTargetAtTime(level, this.ctx.currentTime, this.tune.fadeTime);
  }

  start() {
    const ctx = this.ctx = new AudioContext();
    const gain = () => new GainNode(ctx, { gain: 0 });
    this.master = gain();
    protectOutput(ctx, this.master, this.tune);
    this.engine = gain();
    this.engine.connect(this.master);
    this.sfx = gain();
    this.sfx.connect(this.master);
    this.setSfx(this.sfxLevel);
    this.note = new OscillatorNode(ctx, { frequency: this.tune.idleRpm / 60 });
    this.tone = new BiquadFilterNode(ctx, { type: 'lowpass' });
    this.note.connect(this.tone).connect(this.engine);
    this.flutter = ctx.createOscillator();
    this.depth = gain();
    this.flutter.connect(this.depth).connect(this.note.detune);

    // Separate a low, RPM-dependent exhaust band from the broader wind.
    this.rumble = new BiquadFilterNode(ctx, { type: 'bandpass' });
    this.texture = gain();
    this.rumble.connect(this.texture).connect(this.engine);
    this.highpass = new BiquadFilterNode(ctx, { type: 'highpass' });
    this.lowpass = new BiquadFilterNode(ctx, { type: 'lowpass' });
    this.air = gain();
    this.windBass = gain();
    this.bassFilter = new BiquadFilterNode(ctx, { type: 'bandpass' });
    this.bassFilter.connect(this.windBass).connect(this.master);
    this.highpass.connect(this.lowpass).connect(this.air).connect(this.master);
    this.configure();
    this.flutter.start();
    this.note.start();
  }

  configure() {
    const { ctx, tune: t } = this;
    if (!ctx) return;
    this.volume();
    this.effects = {};
    const partials = Float32Array.of(0, ...t.harmonics);
    this.note.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(partials.length), partials));
    this.flutter.frequency.value = t.flutterHz;
    this.depth.gain.value = t.flutterCents;
    this.rumble.Q.value = t.rumbleQ;
    this.texture.gain.value = t.rumbleLevel;
    this.highpass.frequency.value = t.windLowHz;
    this.bassFilter.frequency.value = t.windBassHz;

    const frames = Math.round(ctx.sampleRate * t.noiseSeconds);
    if (this.noise?.buffer.length === frames) return;
    this.noise?.stop();
    const buffer = ctx.createBuffer(2, frames, ctx.sampleRate);
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const samples = buffer.getChannelData(channel);
      for (let i = 0; i < frames; i++) samples[i] = Math.random() * 2 - 1;
    }
    this.noise = new AudioBufferSourceNode(ctx, { buffer, loop: true });
    this.noise.connect(this.rumble);
    this.noise.connect(this.highpass);
    this.noise.connect(this.bassFilter);
    this.noise.start();
  }

  playPunch(scale) {
    const { ctx, tune: { punch: t } } = this;
    if (!ctx || !scale || this.muted || this.crashed || this.paused || document.hidden) return;
    const now = ctx.currentTime;
    const envelope = (level, attack, duration) => {
      const gain = new GainNode(ctx, { gain: 0 });
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(scale * level, now + attack);
      gain.gain.linearRampToValueAtTime(0, now + duration);
      gain.connect(this.sfx);
      return gain;
    };
    const thump = new OscillatorNode(ctx);
    thump.frequency.setValueAtTime(t.thumpHz, now);
    thump.frequency.exponentialRampToValueAtTime(t.endHz, now + t.thumpTime);
    thump.connect(envelope(t.thumpLevel, t.thumpAttack, t.thumpTime));
    thump.start(now);
    thump.stop(now + t.thumpTime);

    const air = new AudioBufferSourceNode(ctx, { buffer: this.noise.buffer });
    const low = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: t.swellHz });
    air.connect(low).connect(envelope(t.swellLevel, t.swellAttack, t.swellTime));
    air.start(now, 0, t.swellTime);
  }

  playEffect(kind) {
    const { ctx, tune: t } = this;
    if (!ctx || this.muted || this.crashed || this.paused || document.hidden) return;
    const fx = t.manual[kind];
    if (!this.effects[kind]) {
      const buffer = ctx.createBuffer(1, Math.ceil(fx.duration * ctx.sampleRate), ctx.sampleRate);
      const samples = buffer.getChannelData(0);
      const texture = this.noise.buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) {
        const time = i / ctx.sampleRate;
        const u = time / fx.duration;
        const phase = 2 * Math.PI * time;
        const noise = texture[i % texture.length];
        const falling = phase * (1 - fx.pitchFall * u / 2);
        if (kind === 'exhaust') {
          // A short broadband crack and a longer falling exhaust resonance.
          const crack = noise * fx.crackLevel * Math.exp(-time / fx.crackDecay);
          samples[i] = crack + Math.sin(falling * fx.bodyHz) * (1 - u) ** 3;
        } else if (kind === 'clunk') {
          // Short metal impact over a falling thump.
          const body = Math.sin(falling * fx.bodyHz);
          const ring = Math.sin(phase * fx.ringHz);
          const impact = (noise + ring) * fx.impactLevel * Math.exp(-time / fx.impactDecay);
          samples[i] = body * (1 - u) ** 4 + impact;
        } else {
          // Repeating teeth catching, slowing as the shafts synchronize.
          const teeth = Math.sin(falling * fx.teethHz / 2) ** 4;
          const pulse = 1 - fx.pulseDepth * (1 - teeth);
          samples[i] = (noise + fx.ringLevel * Math.sin(phase * fx.ringHz)) * pulse * (1 - u ** 3);
        }
      }
      this.effects[kind] = buffer;
    }
    const source = new AudioBufferSourceNode(ctx, { buffer: this.effects[kind] });
    let gain = fx.level;
    if (kind === 'exhaust') {
      if (Math.random() >= fx.bangChance) gain *= fx.popLevel;
      source.playbackRate.value = 1 + (Math.random() * 2 - 1) * fx.pitchVariation;
    }
    source.connect(new GainNode(ctx, { gain })).connect(this.sfx);
    source.start();
  }

  autoNote(dt, drive, kmh) {
    const t = this.tune;
    const speeds = t.gearSpeedsKmh;
    // Shift thresholds overlap so cruising near a gear boundary stays steady.
    let gear = Math.min(this.gear, speeds.length - 1);
    while (gear < speeds.length - 1 && kmh > speeds[gear] * t.upshift) gear++;
    while (gear > 0 && kmh < speeds[gear - 1] * t.downshift) gear--;
    if (gear !== this.gear) this.shiftRemaining = t.shiftTime;
    this.gear = gear;
    this.shiftRemaining = Math.max(0, this.shiftRemaining - dt);
    const shift = this.shiftRemaining > 0 ? this.shiftRemaining / t.shiftTime : 0;
    const launch = t.idleRpm + (t.launchRpm - t.idleRpm) * drive.throttle;
    const rpm = Math.min(t.redlineRpm, Math.max(launch, t.redlineRpm * kmh / speeds[gear]));
    return { rpm, gain: 1 - t.shiftDrop * shift };
  }

  update(dt, drive, overdrive = 0) {
    const { ctx, tune: t } = this;
    if (!ctx || this.crashed) return;
    const { manual } = drive;
    const kmh = drive.speed * 3.6;
    const m = t.manual;
    let rpm, gain;
    if (manual) {
      if (drive.engaged) this.playEffect('clunk');
      if (drive.cutStarted) this.playEffect('exhaust');
      rpm = drive.rpm;
      gain = drive.pendingGear ? m.shiftLevel + drive.blip * (m.blipLevel - m.shiftLevel)
        : drive.ignitionCut ? m.limiterLevel : 1;
    } else {
      ({ rpm, gain } = this.autoNote(dt, drive, kmh));
    }
    const range = manual ? drive.tune.gearbox : t;
    const revs = (rpm - range.idleRpm) / (range.redlineRpm - range.idleRpm);
    const speed = Math.min(1, responseKmh(kmh, drive.tune) / drive.tune.referenceKmh);

    const now = ctx.currentTime;
    const smooth = (param, value, time = t.levelTime) => param.setTargetAtTime(value, now, time);
    const rpmTime = manual ? m.rpmTime : t.rpmTime;
    smooth(this.note.frequency, rpm / 60, rpmTime);
    smooth(this.rumble.frequency, t.rumbleOrder * rpm / 60, rpmTime);
    smooth(this.tone.frequency, t.idleCutoffHz + t.revCutoffHz * revs + t.throttleCutoffHz * drive.throttle);
    const level = t.idleLevel + t.revLevel * revs + t.throttleLevel * drive.throttle;
    smooth(this.engine.gain, level * gain, manual ? m.cutTime : t.levelTime);
    smooth(this.lowpass.frequency, t.windCutoffHz + speed * (t.windTopHz - t.windCutoffHz)
      + overdrive * t.windExtraHz);
    smooth(this.air.gain, t.windLevel * speed ** t.windCurve * (1 + overdrive * t.windBoost));
    smooth(this.windBass.gain, overdrive * t.windBassLevel);
  }
}
