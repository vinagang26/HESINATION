import { MathUtils } from 'three';

export function easeInSpeed(kmh, { startKmh, fullKmh }) {
  return MathUtils.clamp((kmh - startKmh) / (fullKmh - startKmh), 0, 1) ** 2;
}

export function vibrationLevel(kmh, points) {
  for (let i = 1; i < points.length; i++) {
    const [end, high] = points[i];
    if (kmh <= end) {
      const [start, low] = points[i - 1];
      return MathUtils.lerp(low, high, MathUtils.smoothstep(kmh, start, end));
    }
  }
  return points.at(-1)[1];
}
