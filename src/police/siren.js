import { police } from '../config.js';

// Share one oscillator across Main retries on the game's unlocked SFX bus.
// Its mute, pause, volume and end-of-run fades also apply to the siren.
export class Siren {
  // Disconnect before the suspended driving bus can resume in a different mode.
  stop() {
    if (!this.tone) return;
    this.tone.stop();
    this.tone.disconnect();
    this.level.disconnect();
    this.tone = this.level = null;
    this.hz = this.volume = undefined;
  }

  update(bus, gap, seconds) {
    if (!bus) return;
    const ctx = bus.context;
    if (!this.tone) {
      this.level = new GainNode(ctx, { gain: 0 });
      this.tone = new OscillatorNode(ctx, { type: 'triangle', frequency: 650 });
      this.tone.connect(this.level).connect(bus);
      this.tone.start();
    }
    const hz = seconds % 0.8 < 0.4 ? 650 : 870;
    if (hz !== this.hz) {
      this.hz = hz;
      this.tone.frequency.setTargetAtTime(hz, ctx.currentTime, 0.012);
    }
    const proximity = police.sirenRangeM > 0 ? Math.max(0, 1 - gap / police.sirenRangeM) : 0;
    const volume = 0.17 * proximity ** 2;
    if (volume !== this.volume) {
      this.volume = volume;
      this.level.gain.setTargetAtTime(volume, ctx.currentTime, 0.035);
    }
  }
}
