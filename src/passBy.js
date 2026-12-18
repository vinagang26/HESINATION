import { rules, traffic } from './config.js';

const clamp = x => Math.min(1, Math.max(0, x));

export function closingSpeed(drive) {
  const forward = Math.sqrt(Math.max(0, drive.speed ** 2 - drive.lateralSpeed ** 2));
  return forward - traffic.cruiseKmh / 3.6;
}

export function clearance(car, drive, seconds) {
  const dx = car.x - drive.x - drive.lateralSpeed * seconds;
  // Keep exact tier boundaries stable after subtracting the two half widths.
  const gap = Math.abs(dx) - (rules.playerWidth + car.type.width) / 2;
  return Math.round(gap * 1e6) / 1e6;
}

export function passLevel(closing, gap, t) {
  if (closing <= 0 || gap >= t.maxGap) return 0;
  const kmh = closing * 3.6;
  const speed = clamp((kmh - t.quietKmh) / (t.fullKmh - t.quietKmh));
  const level = t.quietLevel * clamp(kmh / t.quietKmh) + (1 - t.quietLevel) * speed;
  return level * (1 - (1 - t.farLevel) * clamp(gap / (t.levelDistance ?? t.maxGap)));
}

export function tier(gap, t) {
  return gap < t.ripGap ? 'rip' : gap < t.midGap ? 'mid' : 'soft';
}

// Measure the actual signal sent to the panner after decoding and downmixing.
export function prepare(ctx, decoded) {
  const buffer = ctx.createBuffer(1, decoded.length, decoded.sampleRate);
  const mono = buffer.getChannelData(0);
  for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
    const data = decoded.getChannelData(channel);
    for (let i = 0; i < data.length; i++) mono[i] += data[i] / decoded.numberOfChannels;
  }
  let index = 0;
  for (let i = 1; i < mono.length; i++) {
    if (Math.abs(mono[i]) > Math.abs(mono[index])) index = i;
  }
  const peak = Math.abs(mono[index]);
  if (!peak) throw new Error('Silent recording');
  for (let i = 0; i < mono.length; i++) mono[i] /= peak;
  const peakTime = index / buffer.sampleRate;
  // Loop only the receding air on extended passes. Match rising zero
  // crossings to avoid a click, leaving the original attack and pitch intact.
  function crossing(fraction) {
    const from = index + Math.floor((mono.length - index) * fraction);
    for (let i = Math.max(1, from); i < mono.length; i++) {
      if (mono[i - 1] <= 0 && mono[i] > 0) {
        return (i - mono[i] / (mono[i] - mono[i - 1])) / buffer.sampleRate;
      }
    }
    return from / buffer.sampleRate;
  }
  return { buffer, peakTime, loopStart: crossing(.12), loopEnd: crossing(.43) };
}

// Both halves of the approach pitch bend have the same mean rate. If a frame
// arrives late, seek past the missing lead-in rather than moving the peak.
export function timing(peakTime, untilPeak, closing, t, duration) {
  const shift = t.doppler * clamp(closing * 3.6 / t.fullKmh);
  // Account for the faster approach and slower tail when fitting the clip.
  const approach = peakTime / (1 + shift / 2);
  const tail = (duration - peakTime) / (1 - shift);
  const rate = (approach + tail) / (t.duration + t.pitchFall * shift / (2 * (1 - shift)));
  const lead = Math.min(t.preRoll, approach / rate, Math.max(0, untilPeak));
  const offset = Math.max(0, peakTime - lead * rate * (1 + shift / 2));
  return { rate, high: rate * (1 + shift), low: rate * (1 - shift),
    lead, offset, tail: t.duration - approach / rate };
}

export class PassBy {
  voices = new Map(); // one source per side, including its reflection
  readyAt = new Map();
  played = new WeakSet();
  samples = new Map();
  next = { soft: 0, mid: 0, rip: 0 };

  constructor(ctx, engine, output, bed) {
    this.ctx = ctx;
    this.output = output;
    this.bed = bed;
    this.delay = new DelayNode(ctx);
    this.reflection = new BiquadFilterNode(ctx, {
      type: 'lowpass', channelCount: 1, channelCountMode: 'explicit',
    });
    engine.connect(this.delay).connect(this.reflection);
  }

  configure(t) {
    this.tune = t;
    this.delay.delayTime.value = t.delay;
    this.reflection.frequency.value = t.reflectionHz;
    for (const path of [...t.soft.files, ...t.mid.files, ...t.rip.files]) {
      if (this.samples.has(path)) continue;
      this.samples.set(path, null);
      this.load(path);
    }
  }

  async load(path) {
    try {
      const response = await fetch(path);
      if (!response.ok) throw new Error(response.statusText);
      const decoded = await this.ctx.decodeAudioData(await response.arrayBuffer());
      this.samples.set(path, prepare(this.ctx, decoded));
    } catch (error) {
      this.samples.delete(path);
      console.warn('Unable to load pass-by sample', path, error);
    }
  }

  clear() {
    for (const voice of this.voices.values()) voice.stop();
    this.readyAt.clear();
  }

  // One gain for both engine and wind. Split passes extend the hold without
  // multiplying the attenuation. Recompute on cancellation as well as onset.
  duck() {
    const { ctx, tune: t, bed } = this;
    const now = ctx.currentTime;
    let release = now;
    for (const voice of this.voices.values()) {
      if (!voice.stopping) release = Math.max(release, voice.lastPeak + t.duckHold);
    }
    // Extend only the scheduled recovery while a duck is already under way.
    if (this.release > now) bed.gain.cancelScheduledValues(this.release);
    else if (release > now) bed.gain.setTargetAtTime(10 ** (-t.duckDb / 20), now, t.duckAttack);
    bed.gain.setTargetAtTime(1, release, t.duckRelease);
    this.release = release;
  }

  // Run once after all fixed steps for this frame, even at capped render FPS.
  update(cars, drive, remainder = 0) {
    const { ctx, tune: t } = this;
    const closing = closingSpeed(drive);
    const latency = (ctx.baseLatency || 0) + (ctx.outputLatency || 0);
    const now = ctx.currentTime;
    for (const voice of this.voices.values()) {
      if (now >= voice.peak || voice.stopping) continue;
      const eta = voice.car.ahead / closing;
      const gap = clearance(voice.car, drive, eta);
      if (closing <= 0 || gap >= t.maxGap || (now < voice.start && tier(gap, t) !== voice.band)) {
        voice.stop();
      }
    }
    if (closing <= 0 || ctx.state !== 'running') return;
    for (const car of cars) {
      const eta = car.ahead / closing;
      const untilPeak = eta - remainder - latency;
      if (untilPeak > Math.max(t.mergeSeconds, t.preRoll + t.lookAhead)) break;
      if (eta <= 0 || car.passed || this.played.has(car)) continue;
      const gap = clearance(car, drive, eta);
      const level = passLevel(closing, gap, t);
      if (!level) continue;
      const side = car.x < drive.x + drive.lateralSpeed * eta ? -1 : 1;
      const peak = now + Math.max(0, untilPeak);
      const voice = this.voices.get(side);
      if (voice) {
        if (!voice.stopping && peak <= voice.lastPeak + t.mergeSeconds) {
          this.played.add(car);
          voice.cars.add(car);
          if (peak > voice.lastPeak) voice.extend(peak);
        }
        continue;
      }
      if (now < this.readyAt.get(side) && gap >= t.ripGap) continue;
      const band = tier(gap, t);
      const files = t[band].files;
      let sample;
      for (let i = 0; i < files.length && !sample; i++) {
        sample = this.samples.get(files[(this.next[band] + i) % files.length]);
      }
      if (!sample) continue;
      const plan = timing(sample.peakTime, untilPeak, closing, t, sample.buffer.duration);
      if (untilPeak - plan.lead > t.lookAhead) continue;

      this.next[band]++;
      this.played.add(car);
      this.play(car, sample, plan, peak, level, band, side);
    }
  }

  play(car, sample, plan, peak, level, band, side) {
    const { ctx, tune: t } = this;
    const start = peak - plan.lead;
    let end = peak + plan.tail;
    const source = new AudioBufferSourceNode(ctx, { buffer: sample.buffer });
    source.playbackRate.setValueAtTime(plan.rate, start);
    source.playbackRate.linearRampToValueAtTime(plan.high, start + plan.lead / 2);
    source.playbackRate.linearRampToValueAtTime(plan.rate, peak);
    source.playbackRate.linearRampToValueAtTime(plan.low, peak + t.pitchFall);

    const filter = new BiquadFilterNode(ctx, {
      type: 'lowpass', frequency: t.lowpassHz + (t.brightHz - t.lowpassHz) * level,
    });
    const swish = new GainNode(ctx, { gain: t.level * t[band].level });
    const echo = new GainNode(ctx, { gain: t.reflectionLevel });
    const envelope = new GainNode(ctx, { gain: 0 });
    const pan = new StereoPannerNode(ctx, { pan: side * t.pan });
    source.connect(filter).connect(swish).connect(envelope);
    this.reflection.connect(echo).connect(envelope);
    envelope.connect(pan).connect(this.output);
    envelope.gain.setValueAtTime(0, start);
    envelope.gain.linearRampToValueAtTime(level, peak);
    envelope.gain.linearRampToValueAtTime(0, end);

    const voice = { car, cars: new Set([car]), band, start, peak, lastPeak: peak };
    let sustain = level;
    voice.extend = nextPeak => {
      const now = ctx.currentTime;
      if (now >= end) return;
      source.loopStart = sample.loopStart;
      source.loopEnd = sample.loopEnd;
      source.loop = true;
      // Hold the existing envelope, even if a late arrival caught the fade.
      envelope.gain.cancelScheduledValues(end);
      if (now > voice.lastPeak) {
        sustain *= (end - now) / plan.tail;
        envelope.gain.linearRampToValueAtTime(sustain, now);
      }
      voice.lastPeak = nextPeak;
      end = nextPeak + plan.tail;
      envelope.gain.setValueAtTime(sustain, nextPeak);
      envelope.gain.linearRampToValueAtTime(0, end);
      source.stop(end);
      this.duck();
    };
    voice.stop = () => {
      if (voice.stopping) return;
      voice.stopping = true;
      const now = ctx.currentTime;
      if (now < peak) for (const pending of voice.cars) this.played.delete(pending);
      this.duck();
      if (now < start) {
        envelope.gain.cancelScheduledValues(now);
        source.stop();
      } else if (now + t.cancelTime < end) {
        const current = envelope.gain.value;
        envelope.gain.cancelScheduledValues(now);
        envelope.gain.setValueAtTime(current, now);
        envelope.gain.linearRampToValueAtTime(0, now + t.cancelTime);
        source.stop(now + t.cancelTime);
      }
    };
    this.voices.set(side, voice);
    this.duck();
    source.onended = () => {
      this.reflection.disconnect(echo);
      pan.disconnect();
      this.voices.delete(side);
      if (!voice.stopping) this.readyAt.set(side, end + t.cooldown);
    };
    source.start(start, plan.offset);
    source.stop(end);
  }
}
