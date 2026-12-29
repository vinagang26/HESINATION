export class GameState {
  state = 'MENU';
  mode = null;
  elapsed = 0;
  restartAt = Infinity;

  constructor(onChange = () => {}) {
    this.onChange = onChange;
  }

  get pursuit() { return this.mode === 'main'; }
  get opening() { return this.state === 'MENU' || this.state === 'CINEMATIC'; }
  get paused() { return this.state === 'PAUSED'; }
  get playing() { return this.state === 'PLAYING'; }

  #enter(next) {
    const previous = this.state;
    this.state = next;
    this.onChange(next, previous);
    return true;
  }

  play(mode = 'main') {
    if (this.state !== 'MENU' || (mode !== 'main' && mode !== 'endless')) return false;
    this.mode = mode;
    this.elapsed = 0;
    return this.#enter(this.pursuit ? 'CINEMATIC' : 'PLAYING');
  }

  // Returning true stops the fixed-step clock at the handoff to a new run.
  advance(dt, duration) {
    if (this.state !== 'CINEMATIC') return false;
    this.elapsed += dt;
    return this.elapsed + 1e-9 >= duration && this.skip();
  }

  skip() {
    return this.state === 'CINEMATIC' && this.#enter('PLAYING');
  }

  pause() {
    return this.playing && this.#enter('PAUSED');
  }

  resume() {
    return this.paused && this.#enter('PLAYING');
  }

  toMenu() {
    if (!this.paused && this.state !== 'END') return false;
    this.restartAt = Infinity;
    this.elapsed = 0;
    this.mode = null;
    return this.#enter('MENU');
  }

  end(reason, now, freezeSeconds) {
    const valid = reason === 'crash' || (reason === 'caught' && this.pursuit);
    if (!this.playing || !valid) return false;
    this.restartAt = now + (reason === 'crash' ? freezeSeconds * 1000 : 0);
    return this.#enter('END');
  }

  canRestart(now) {
    return this.state === 'END' && now >= this.restartAt;
  }

  restart(now) {
    if (!this.canRestart(now)) return false;
    this.restartAt = Infinity;
    return this.#enter('PLAYING');
  }
}
