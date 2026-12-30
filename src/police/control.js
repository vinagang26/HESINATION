import { copLength, copWidth } from './patrol.js';

// Relative stopping distance, with pedal lag. Ignore help from aero here.
export function stoppingRoom(car, speed) {
  const closing = Math.max(0, car.speed - speed);
  return closing * (car.tune.brakeTime + car.tune.liftTime) +
    closing ** 2 / (2 * Math.max(1, car.tune.brakeDeceleration + car.tune.engineBraking));
}

// Steering needs to unwind before the car reaches the chosen line.
export function steer(car, target, precision) {
  const v = car.lateralSpeed;
  const stopping = v * Math.abs(v) / (2 * car.tune.lateralAccel);
  const residual = Math.abs(stopping) > Math.abs(v * car.tune.lateralTime) ? stopping : v * car.tune.lateralTime;
  const miss = target - car.x - residual - 0.18 * car.turn;
  return Math.abs(miss) > 0.04 + (1 - precision) * 0.18 ? Math.sign(miss) : 0;
}

// Nearby threats interrupt a committed turn, including drift towards a
// flank. A slower car far enough away to pass is handled by the planner.
export function reflex(car, nearby, direction) {
  let emergency = false;
  for (const v of nearby) {
    const dx = v.x - car.x;
    const side = Math.sign(dx);
    const room = Math.abs(dx) - (copWidth + v.width) / 2;
    const gap = v.distance - car.distance - (copLength + v.length) / 2;
    const closing = car.speed - v.speed;
    if (gap < -v.length - copLength - 0.5) continue;
    if (gap < Math.max(0.6, closing * 0.18) && room > -0.1) {
      const inward = (car.lateralSpeed - (v.lateral || 0)) * side;
      const buffer = v.player ? 0.42 : 0.08;
      if (inward > 0 && room < buffer + inward ** 2 / (2 * car.tune.lateralAccel)) direction = -side;
      else if (room < 0.13 && direction === side) direction = 0;
    }
    if (gap < 0 || room >= 0.03 || closing <= 0) continue;
    const crossing = gap / closing;
    const clearing = Math.max(0, -side * car.lateralSpeed) * crossing;
    if (room + clearing > 0.12) continue;
    if (gap < Math.min(stoppingRoom(car, v.speed) + 0.45, closing * 0.48 + 0.35)) emergency = true;
  }
  return { direction, emergency };
}
