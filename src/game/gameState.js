export class GameState {
  state = 'MENU';
  elapsed = 0;
  restartAt = Infinity;

  constructor(onChange = () => {}) {
    this.onChange = onChange;
  }

  get opening() { return this.state === 'MENU' || this.state === 'CINEMATIC'; }
  get paused() { return this.state === 'PAUSED'; }
  get playing() { return this.state === 'PLAYING'; }

  #enter(next) {
    const previous = this.state;
    this.state = next;
    this.onChange(next, previous);
    return true;
  }

  play() {
    if (this.state !== 'MENU') return false;
    this.elapsed = 0;
    return this.#enter('CINEMATIC');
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

  // Shared by pause Back and a future end-screen Menu action.
  toMenu() {
    if (!this.paused && this.state !== 'END') return false;
    this.restartAt = Infinity;
    this.elapsed = 0;
    return this.#enter('MENU');
  }

  end(reason, now, freezeSeconds) {
    if (!this.playing || (reason !== 'crash' && reason !== 'caught')) return false;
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
