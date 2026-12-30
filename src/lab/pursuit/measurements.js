// These are observers of settled ticks. They never supply a command to the driver.
export const lateralDirection = speed => Math.abs(speed) > 0.2 ? Math.sign(speed) : 0;
const side = dir => dir > 0 ? 'right' : dir < 0 ? 'left' : 'centre';

export class Measurements {
  constructor(cop) {
    this.previousX = cop.x;
    this.routeX = cop.x;
    this.peakSpeed = cop.speed;
    this.previousStats = { ...cop.stats };
    this.lastBrake = -Infinity;
    this.lastRoute = -Infinity;
    this.lastSteering = -Infinity;
    this.hold = 0;
    this.input = this.lastInput = this.established = this.streak = 0;
    this.events = [{ kind: 'start', label: 'Scenario started' }];
    this.sample = {
      inputDirection: 0, established: 0, reversal: false, opposing: false,
      commitmentStart: null, elapsed: 0, remaining: 0, firstCommitment: null,
      committedSeconds: 0, opposingTicks: 0, opposingMetres: 0,
      brakeTicks: 0, speedLossKmh: 0, interruptions: 0, holdLost: false, recoveryTicks: 0,
      correctionDecision: null, correctiveMotion: null,
    };
  }

  observe({ drive, cop, run, lastPlayerInput, virtualHeld }, dt, appliedBrake) {
    const o = cop.officer, s = this.sample, time = run.time;
    const events = this.events = [];
    const add = (kind, label) => events.push({ kind, label });
    const increased = key => cop.stats[key] > this.previousStats[key];
    const dir = Number(lastPlayerInput.right) - Number(lastPlayerInput.left);
    s.inputDirection = dir;
    s.inputReversal = dir !== 0 && this.lastInput === -dir;
    if (dir !== this.input && time - this.lastSteering >= 0.08) {
      add('steering', (s.inputReversal ? 'Steering reversed ' : 'Steering ') + side(dir));
      this.lastSteering = time;
    }
    this.input = dir;
    if (dir) this.lastInput = dir;

    // Keep the established trajectory across the zero crossing. A twitch
    // cannot establish a new direction. Count only actual opposed samples.
    const p = lateralDirection(drive.lateralSpeed), c = lateralDirection(cop.drive.lateralSpeed);
    this.streak = !p ? 0 : p === this.previousDirection ? this.streak + 1 : 1;
    this.previousDirection = p;
    s.reversal = Boolean(p && this.established === -p && this.reversedTo !== p);
    if (s.reversal) {
      this.reversedTo = p;
      this.reversalDirection = p;
      s.reversalTime = time;
      add('reversal', 'Physical reversal ' + side(p) + ' · ' + drive.lateralSpeed.toFixed(2) + ' m/s');
    }
    if (this.streak >= 3) {
      this.established = p;
      this.reversedTo = null;
    }
    s.established = this.established;
    if (c === this.reversalDirection) this.reversalDirection = 0;
    s.opposing = Boolean(p && p === this.reversalDirection && c === -p);
    s.opposingStep = s.opposing ? Math.max(0, (cop.x - this.previousX) * c) : 0;
    if (s.opposing) {
      s.opposingTicks++;
      s.opposingMetres += s.opposingStep;
    }
    this.previousX = cop.x;

    // Credit only the portion of the preceding interval covered by its
    // deadline. A new turn replaces the previous one at this tick.
    const covered = Math.min(dt, s.remaining);
    s.committedSeconds += covered;
    s.elapsed += covered;
    if (s.commitmentStart !== null && s.commitmentStart === this.firstStart) s.firstCommitment = s.elapsed;
    if (increased('turns')) {
      s.commitmentStart = o.lastTurn.time;
      s.elapsed = 0;
      if (cop.stats.turns === 1) {
        this.firstStart = s.commitmentStart;
        s.firstCommitment = 0;
      }
      add('commitment', 'Commit · target ' + o.lastTurn.to.toFixed(2) + ' m · ' + o.lastTurn.reason);
    }
    s.remaining = Math.max(0, o.until - time);
    if (increased('corrections')) {
      s.correctionDecision = time;
      s.correctiveMotion = null;
      const requested = Math.sign(o.lastTurn.to - cop.x);
      // An officer already moving that way has no measurable onset after this command.
      this.correctionDirection = c === requested ? 0 : requested;
      add('correction', 'Correction decision · ' + side(requested));
    }
    if (increased('turns') && !increased('corrections')) this.correctionDirection = 0;
    if (s.correctionDecision !== null && time > s.correctionDecision &&
        s.correctiveMotion === null && c && c === this.correctionDirection) {
      s.correctiveMotion = time;
      add('movement', 'Corrective motion · ' + cop.drive.lateralSpeed.toFixed(2) + ' m/s');
    }
    if (Math.abs(o.target - this.routeX) >= 1.2 && time - this.lastRoute >= 0.2) {
      if (!increased('turns')) add('route', 'Route changed · target ' + o.target.toFixed(2) + ' m');
      this.routeX = o.target;
      this.lastRoute = time;
    }
    const reason = o.trace?.candidate.reason;
    const avoidance = ['opening', 'blocked', 'late transfer'].includes(reason);
    if (avoidance && !this.avoiding) add('avoidance', 'Civilian route · ' + reason);
    this.avoiding = avoidance;
    if (appliedBrake) s.brakeTicks++;
    if (cop.input.brake && !appliedBrake && time - this.lastBrake >= 0.25) {
      add('brake', 'Brake command · ' + (cop.speed * 3.6).toFixed(1) + ' km/h');
      this.lastBrake = time;
    }
    this.peakSpeed = Math.max(this.peakSpeed, cop.speed);
    s.speedLossKmh = Math.max(s.speedLossKmh, (this.peakSpeed - cop.speed) * 3.6);
    if (o.recovering) s.recoveryTicks++;
    if (increased('emergencies')) add('emergency', 'Emergency brake');
    if (increased('slides')) add('slide', 'Slide recovery started');
    if (increased('recoveries')) add('recovery', 'Slide recovered');
    if (increased('playerContacts')) add('contact', 'Patrol / player contact');
    if (increased('trafficContacts')) add('contact', 'Patrol / civilian contact');
    const rubbing = run.cars.some(car => car.rubbing);
    if (rubbing && !this.rubbing && !run.hit) add('contact', 'Player / civilian scrape');
    this.rubbing = rubbing;
    const hold = cop.held || virtualHeld;
    const prefix = (!cop.held && virtualHeld || this.virtual) ? 'Virtual ' : 'Capture ';
    if (!this.hold && hold) add('hold', prefix + 'hold started');
    s.holdLost = Boolean(this.hold && !hold && !run.hit);
    if (s.holdLost) {
      add('interruption', prefix + 'hold lost · ' + this.hold.toFixed(3) + ' s');
      s.interruptions++;
    }
    this.virtual = !cop.held && virtualHeld > 0;
    this.hold = hold;
    if (run.hit) add('crash', 'Player crashed');
    if (cop.caught) add('capture', 'Captured');
    Object.assign(this.previousStats, cop.stats);
  }
}
