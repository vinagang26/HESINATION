import { handling, rules } from '../config.js';
import { Drive } from '../drive.js';
import { lateralLimit } from '../highway.js';

export const copLength = 5, copWidth = 2;
export const bumperSpan = () => (rules.playerLength + copLength) / 2;

export function setPerformance(car, level) {
  const t = car.tune;
  t.topSpeedKmh = level.topSpeedKmh;
  // Auto uses Drive's power curve. Keep seventh below redline even at five stars.
  const gears = t.gearbox.redlineKmh;
  gears[gears.length - 1] = Math.max(handling.gearbox.redlineKmh.at(-1), t.topSpeedKmh / 0.95);
}

export function patrol(player, spec, level) {
  const { breakaway, drift, yawDeg, ...overrides } = spec;
  const tune = Object.assign(structuredClone(handling), overrides);
  Object.assign(tune.oversteer, { breakaway, drift, yawDeg });
  const car = new Drive(tune, lateralLimit);
  setPerformance(car, level);
  car.distance = player.distance - bumperSpan() - level.startGapM;
  car.x = player.x;
  car.speed = Math.min(player.speed, tune.topSpeedKmh / 3.6);
  car.selectAutoGear();
  return car;
}
