import { rules } from './config.js';

// Signed separation along all four rectangle normals. Measure visible gaps
// with the full bodies and apply forgiveness only when testing for impact.
export function separation(yaw, other, dx, dz, inset = false, width = rules.playerWidth, length = rules.playerLength) {
  const side = inset ? rules.sideInset : 0, end = inset ? rules.endInset : 0;
  const w = width / 2 - side, l = length / 2 - end;
  const a = other.width / 2 - side, b = other.length / 2 - end;
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const s = Math.abs(sin), c = Math.abs(cos);
  const span = b + w * s + l * c;
  const x = Math.abs(dx) - (a + w * c + l * s);
  const z = Math.abs(dz) - span;
  const across = Math.abs(dx * cos - dz * sin) - (w + a * c + b * s);
  const along = Math.abs(dx * sin + dz * cos) - (l + a * s + b * c);
  return { x, z, across, along, span, gap: Math.max(x, z, across, along) };
}

// At highway speeds a single tick can bury a bumper deeper than the
// lateral overlap. The last axis to close gives the initial contact normal.
export function lateralImpact(prev, now, yaw) {
  const threshold = Math.cos(rules.paint.normalDeg * Math.PI / 180);
  const entry = axis => prev.gap < 0 ? now[axis]
    : prev[axis] < 0 ? -Infinity : prev[axis] / (prev[axis] - now[axis]);
  const x = entry('x'), z = entry('z'), across = entry('across'), along = entry('along');
  const last = Math.max(x, z, across, along);
  if (last === z) return false;
  if (last === x) return true;
  return Math.abs(last === across ? Math.cos(yaw) : Math.sin(yaw)) >= threshold;
}
