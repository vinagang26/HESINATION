import { rollingDrive } from '../path.js';
import { CopAI } from '../police/copAI.js';
import { Traffic } from '../traffic.js';

export function startAttempt(game, setup, forced, opening, random = Math.random) {
  const drive = rollingDrive();
  opening?.matchPhase(drive);
  const run = new Traffic(random, forced, drive, setup);
  const cop = game.pursuit ? new CopAI(drive, run.scoring) : null;
  run.patrol = cop;
  return { drive, run, cop };
}
