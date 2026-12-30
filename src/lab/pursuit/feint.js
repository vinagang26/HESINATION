// Development-only provisional feint diagnostic.
// Observes the simulation without applying any speed penalties or score awards.

export const FEINT_LABELS = {
  candidate_feint: 'Candidate feint',
  credible_commitment: 'Credible commitment',
  successful_deception: 'Successful deception',
  failed_feint: 'Failed feint',
  independent_mistake: 'Independent police mistake',
  civilian_deviation: 'Civilian-induced deviation',
  steering_spam: 'Repeated steering spam',
  insufficient_evidence: 'Insufficient evidence',
};

export class FeintRecognizer {
  constructor() {
    this.reset();
  }

  reset() {
    this.events = [];
    this.activeIndicator = null;
    this.candidate = null;
    this.recentTurns = [];
    this.prevDir = 0;
    this.dirHeldTicks = 0;
    this.prevStats = null;
    this.prevLatVel = 0;
    this.prevPlayerLatSign = 0;
    this.playerLatSignTicks = 0;
    this.nextId = 1;
    this.spamCooldown = 0;
  }

  observe(session) {
    const { drive, run, cop, lastPlayerInput } = session;
    const o = cop.officer;
    const time = run.time;
    const trace = o.trace;
    const stats = cop.stats;
    if (!this.prevStats) {
      this.prevStats = { ...stats };
      this.prevLatVel = drive.lateralSpeed;
      return null;
    }

    const dCorrections = stats.corrections - this.prevStats.corrections;
    const dMisreads = stats.misreads - this.prevStats.misreads;
    const dEmergencies = stats.emergencies - this.prevStats.emergencies;
    const dSlides = stats.slides - this.prevStats.slides;
    const motion = session.measurements.sample;
    const dPlayerContacts = stats.playerContacts - this.prevStats.playerContacts;
    const dTrafficContacts = stats.trafficContacts - this.prevStats.trafficContacts;
    // Capture-off clears cop.held after each step. Use the same settled
    // interruption as the timeline, including explicitly virtual holds.
    const holdLost = motion.holdLost;

    const dir = (lastPlayerInput.right ? 1 : 0) - (lastPlayerInput.left ? 1 : 0);
    const priorHeld = this.dirHeldTicks;
    if (dir !== 0 && dir !== this.prevDir) {
      if (this.prevDir !== 0 && this.dirHeldTicks <= 22) {
        this.recentTurns.push(time);
      }
      this.dirHeldTicks = 1;
    } else if (dir !== 0) {
      this.dirHeldTicks++;
    }
    this.recentTurns = this.recentTurns.filter(t => time - t < 1.2);
    const isSpam = this.recentTurns.length >= 4;

    const playerLatSign = Math.abs(drive.lateralSpeed) > 0.65 ? Math.sign(drive.lateralSpeed) : 0;
    if (playerLatSign && playerLatSign === this.prevPlayerLatSign) {
      this.playerLatSignTicks++;
    } else if (playerLatSign) {
      this.playerLatSignTicks = 1;
    } else {
      this.playerLatSignTicks = 0;
    }

    const nearCiv = this.#civilianNearCop(cop, run, drive);
    const occluded = o.senses.lastPlayerVisible === false || cop.zone === 'suspended';
    const collision = Boolean(run.hit || dPlayerContacts > 0);
    const commitRemaining = Math.max(0, o.until - cop.time);
    const confidence = trace?.player?.confidence ?? 0;

    if (this.activeIndicator && time > this.activeIndicator.until) {
      this.activeIndicator = null;
    }
    if (this.spamCooldown > 0) this.spamCooldown -= 1 / 120;

    // Detect independent police mistakes when no player reversal candidate is active.
    if (!this.candidate && !isSpam && (dMisreads > 0 || dSlides > 0) && this.playerLatSignTicks < 18) {
      const evt = this.#emit({
        classification: 'independent_mistake',
        startTime: time,
        reversalTime: time,
        endTime: time,
        reason: dMisreads > 0
          ? 'Officer drew a seeded clearance bias error without a player feint reversal.'
          : 'Officer entered an oversteer slide without a player reversal setup.',
        metrics: {
          confidenceBeforeReversal: confidence,
          commitmentDuration: motion.elapsed,
          commitmentRemaining: commitRemaining,
          wrongWayDuration: 0,
          wrongWayDisplacement: 0,
          correctionTime: null,
          separationGain: 0,
          holdInterrupted: holdLost,
          hadCivilianObstruction: nearCiv,
          hadCollision: collision,
          hadOcclusion: occluded,
          hadMisread: dMisreads > 0,
          alternativeExplanation: dMisreads > 0 ? 'officer_bias_error' : 'officer_oversteer',
        },
      });
      this.#syncPrev(stats, drive, dir, playerLatSign);
      return evt;
    }

    // Track repeated steering spam explicitly.
    if (isSpam && !this.candidate && this.spamCooldown <= 0) {
      this.spamCooldown = 1.0;
      const evt = this.#emit({
        classification: 'steering_spam',
        startTime: this.recentTurns[0],
        reversalTime: time,
        endTime: time,
        reason: `${this.recentTurns.length} rapid direction reversals in 1.2 s without sustained lane commitment.`,
        metrics: {
          confidenceBeforeReversal: confidence,
          commitmentDuration: 0,
          wrongWayDuration: 0,
          wrongWayDisplacement: 0,
          correctionTime: null,
          separationGain: 0,
          holdInterrupted: false,
          hadCivilianObstruction: nearCiv,
          hadCollision: collision,
          hadOcclusion: occluded,
          hadMisread: dMisreads > 0,
          alternativeExplanation: 'rapid_alternating_input',
        },
      });
      this.#syncPrev(stats, drive, dir, playerLatSign);
      return evt;
    }

    // Start tracking a candidate feint on a sharp player reversal after sustained intention.
    const reversedInput = dir !== 0 && this.prevDir !== 0 && dir === -this.prevDir;
    const reversedMotion = motion.reversal;
    if (!this.candidate && !isSpam && (reversedInput || reversedMotion)) {
      const priorSetupTicks = reversedInput ? priorHeld : 0;
      const establishedDir = reversedInput ? this.prevDir : motion.established;
      // Require an actual reversal from a prior movement direction.
      const hadPriorMovement = reversedMotion || Math.abs(drive.lateralSpeed) > 0.7 || Math.abs(this.prevLatVel) > 0.7 || priorSetupTicks >= 12;
      if (hadPriorMovement && establishedDir !== 0) {
        const copCommitted = commitRemaining > 0.02 || cop.drive.lateralSpeed * establishedDir > 0.2;
        const copAlignedWrong = cop.drive.lateralSpeed * establishedDir > 0.35 ||
          (o.target - cop.drive.x) * establishedDir > 0.4;
        this.candidate = {
          id: this.nextId,
          startTime: time - Math.min(0.6, Math.max(0.1, priorSetupTicks / 120)),
          reversalTime: time,
          setupDir: establishedDir,
          reverseDir: -establishedDir,
          confidenceBefore: confidence,
          commitmentStart: commitRemaining > 0 ? motion.commitmentStart : null,
          commitmentElapsed: commitRemaining > 0 ? motion.elapsed : 0,
          commitmentRemainingAtReversal: commitRemaining,
          physicalReversal: null,
          committedBeforeReversal: copCommitted,
          copAlignedWrong,
          startGap: cop.gap,
          startCopX: cop.drive.x,
          startPlayerX: drive.x,
          wrongWayTicks: 0,
          wrongWayDisplacement: 0,
          correctionStartTime: dCorrections ? time : null,
          correctionEndTime: null,
          holdInterrupted: false,
          virtualHold: !session.config.captureEnabled,
          hadCivilianObstruction: nearCiv,
          hadCollision: collision,
          hadOcclusion: occluded,
          hadMisread: dMisreads > 0,
          hadEmergency: dEmergencies > 0,
          hadSlide: dSlides > 0,
          hadTrafficContact: dTrafficContacts > 0,
          sawCorrection: dCorrections > 0,
          sawSpam: false,
          maxGapAfter: cop.gap,
          ticks: 0,
        };
      }
    }

    let emitted = null;
    if (this.candidate) {
      const c = this.candidate;
      c.ticks++;
      if (isSpam) c.sawSpam = true;
      if (collision) c.hadCollision = true;
      if (occluded) c.hadOcclusion = true;
      if (nearCiv || dTrafficContacts > 0) c.hadCivilianObstruction = true;
      if (dMisreads > 0) c.hadMisread = true;
      if (dEmergencies > 0) c.hadEmergency = true;
      if (dSlides > 0) c.hadSlide = true;
      if (dTrafficContacts > 0) c.hadTrafficContact = true;
      if (holdLost) c.holdInterrupted = true;
      if (cop.gap > c.maxGapAfter) c.maxGapAfter = cop.gap;

      // The first commitment can occur after input reversal. End it at
      // replacement or expiry, never attributing the next turn's timer.
      if (c.commitmentStart === null && motion.commitmentStart === time && !dCorrections) {
        c.commitmentStart = time;
      }
      if (c.commitmentStart !== null && motion.commitmentStart === c.commitmentStart) {
        c.commitmentElapsed = motion.elapsed;
        c.deadline = motion.remaining > 0 ? time + motion.remaining : undefined;
      } else if (c.deadline !== undefined) {
        c.commitmentElapsed = Math.min(time, c.deadline) - c.commitmentStart;
        delete c.deadline;
      }
      if (motion.reversal && motion.established === c.setupDir) c.physicalReversal ??= time;
      const movingWrong = c.physicalReversal !== null && motion.opposing &&
        cop.drive.lateralSpeed * c.setupDir > 0.2;
      if (movingWrong && c.correctionEndTime === null) {
        c.wrongWayTicks++;
        c.wrongWayDisplacement += motion.opposingStep;
      }
      if (dCorrections > 0 && !c.sawCorrection) {
        c.sawCorrection = true;
        c.correctionStartTime = time;
      }
      if (c.sawCorrection && motion.correctiveMotion === time && cop.drive.lateralSpeed * c.reverseDir > 0.2) {
        c.correctionEndTime ??= time;
      }

      const settled = c.ticks >= 120 || run.hit || cop.caught ||
        (c.ticks >= 48 && c.correctionEndTime !== null && !o.recovering) ||
        (c.ticks >= 60 && !c.committedBeforeReversal && !movingWrong && !c.sawCorrection);

      if (settled) {
        emitted = this.#finalizeCandidate(c, time, cop);
        this.candidate = null;
      }
    }

    this.#syncPrev(stats, drive, dir, playerLatSign);
    return emitted;
  }

  #finalizeCandidate(c, endTime, cop) {
    const wrongWayDuration = c.wrongWayTicks / 120;
    const separationGain = Math.max(0, c.maxGapAfter - c.startGap);
    const correctionTime = c.correctionEndTime === null ? null : c.correctionEndTime - c.correctionStartTime;
    const lateralAdvantage = Math.abs(cop.drive.x - c.startPlayerX) > 1.2 || c.wrongWayDisplacement > 0.35;

    let classification = 'insufficient_evidence';
    let reason = '';
    let alt = null;

    if (c.sawSpam) {
      classification = 'steering_spam';
      reason = 'Rapid alternating steering inputs during candidate disqualified it as a deceptive feint.';
      alt = 'rapid_alternating_input';
    } else if (c.hadCollision) {
      classification = 'insufficient_evidence';
      reason = 'Collision or vehicle contact occurred during the maneuver; outcome cannot be credited to deception.';
      alt = 'collision';
    } else if (c.hadCivilianObstruction) {
      classification = 'civilian_deviation';
      reason = 'A nearby civilian could explain the deviation. Attribution is uncertain.';
      alt = 'civilian_obstruction';
    } else if (c.hadOcclusion && c.confidenceBefore < 0.25 && wrongWayDuration < 0.15) {
      classification = 'insufficient_evidence';
      reason = 'Officer lost line of sight before establishing clear commitment to the false line.';
      alt = 'occlusion';
    } else if (!c.committedBeforeReversal && !c.copAlignedWrong) {
      classification = 'failed_feint';
      reason = 'Officer had not committed or moved toward the initial line before the reversal.';
      alt = 'no_commitment';
    } else if (c.hadMisread && c.confidenceBefore < 0.2) {
      classification = 'independent_mistake';
      reason = 'Officer error occurred without sufficient prediction confidence on the player’s setup move.';
      alt = 'officer_bias_error';
    } else if (wrongWayDuration >= 0.15 && (c.sawCorrection || c.hadSlide) &&
        (c.holdInterrupted || separationGain >= 0.6 || (wrongWayDuration >= 0.28 && lateralAdvantage))) {
      classification = 'successful_deception';
      const parts = [
        `opposing motion lasted ${wrongWayDuration.toFixed(2)} s (${c.wrongWayDisplacement.toFixed(2)} m)`,
      ];
      if (c.sawCorrection) parts.push('correction observed');
      if (c.holdInterrupted) parts.push(c.virtualHold ? 'virtual hold interrupted' : 'hold interrupted');
      else if (separationGain >= 0.6) parts.push(`gained +${separationGain.toFixed(2)} m gap`);
      reason = 'Provisional feint · ' + parts.join(', ') + '.';
    } else if (wrongWayDuration >= 0.12 && c.committedBeforeReversal) {
      classification = 'credible_commitment';
      reason = `Officer briefly followed the false line (${wrongWayDuration.toFixed(2)} s), but no decisive advantage or recovery disruption followed.`;
    } else if (c.committedBeforeReversal) {
      classification = 'failed_feint';
      reason = `Officer recovered quickly (${wrongWayDuration.toFixed(2)} s wrong-way) without losing position or hold.`;
    } else {
      classification = 'insufficient_evidence';
      reason = 'Insufficient causal evidence linking the reversal to officer displacement or disadvantage.';
    }

    const evt = this.#emit({
      classification,
      startTime: c.startTime,
      reversalTime: c.reversalTime,
      endTime,
      reason,
      metrics: {
        confidenceBeforeReversal: Number(c.confidenceBefore.toFixed(3)),
        commitmentStart: c.commitmentStart,
        commitmentDuration: c.commitmentElapsed,
        commitmentRemainingAtReversal: c.commitmentRemainingAtReversal,
        physicalReversal: c.physicalReversal,
        correctionDecision: c.correctionStartTime,
        correctiveMotion: c.correctionEndTime,
        opposingTicks: c.wrongWayTicks,
        wrongWayDuration: Number(wrongWayDuration.toFixed(3)),
        wrongWayDisplacement: Number(c.wrongWayDisplacement.toFixed(3)),
        correctionTime,
        separationGain: Number(separationGain.toFixed(3)),
        holdInterrupted: c.holdInterrupted,
        virtualHold: c.virtualHold,
        hadCivilianObstruction: c.hadCivilianObstruction,
        hadCollision: c.hadCollision,
        hadOcclusion: c.hadOcclusion,
        hadMisread: c.hadMisread,
        alternativeExplanation: alt,
      },
    });

    if (classification === 'successful_deception') {
      this.activeIndicator = {
        label: 'FEINT',
        until: endTime + 2.2,
        eventId: evt.id,
        commitmentDuration: evt.metrics.commitmentDuration,
        correctionTime: evt.metrics.correctionTime,
        observedAdvantage: evt.metrics.holdInterrupted
          ? (c.virtualHold ? 'Virtual hold broken' : 'Hold broken')
          : `Opposed ${wrongWayDuration.toFixed(3)} s`,
        confidence: evt.metrics.confidenceBeforeReversal,
      };
    }
    return evt;
  }

  #civilianNearCop(cop, run, drive) {
    const z = drive.distance - cop.drive.distance;
    for (const car of run.cars) {
      if (car.retired) continue;
      const dz = car.ahead + z;
      if (dz < -12 || dz > 45) continue;
      const dx = Math.abs(car.x - cop.drive.x);
      if (dx < (car.type.width + 2) / 2 + 2.4) return true;
    }
    return false;
  }

  #emit(data) {
    const evt = { id: this.nextId++, ...data };
    this.events.push(evt);
    if (this.events.length > 80) this.events.shift();
    return evt;
  }

  #syncPrev(stats, drive, dir, playerLatSign) {
    this.prevStats = { ...stats };
    this.prevLatVel = drive.lateralSpeed;
    if (dir !== 0) this.prevDir = dir;
    this.prevPlayerLatSign = playerLatSign;
  }
}
