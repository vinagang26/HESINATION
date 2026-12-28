const stepMs = 1000 / 120;

export class GameClock {
  remainder = 0;

  resync() {
    this.last = undefined;
    this.nextRender = undefined;
  }

  // Every animation callback advances physics, even when rendering is skipped.
  advance(time, step) {
    const elapsed = Math.max(0, time - (this.last ?? time));
    this.last = time;
    // Preserve the stall limit while counting full elapsed time for the opening.
    const simulated = Math.min(elapsed, 80);
    this.remainder += simulated;
    const count = Math.floor((this.remainder + 1e-7) / stepMs);
    if (!count) return;
    this.remainder -= count * stepMs;
    const elapsedDt = (stepMs + (elapsed - simulated) / count) / 1000;
    for (let i = 0; i < count; i++) {
      if (step(stepMs / 1000, elapsedDt)) break;
    }
  }

  shouldRender(time, fps) {
    if (!fps) return true;
    const interval = 1000 / fps;
    const due = this.nextRender ?? time;
    if (time + 0.5 < due) return false;
    // Carry refresh jitter forward, dropping missed slots after a stall.
    this.nextRender = due + (Math.floor(Math.max(0, time - due) / interval) + 1) * interval;
    return true;
  }
}
