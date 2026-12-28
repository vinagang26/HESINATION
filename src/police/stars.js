import { police } from '../config.js';

// Keep the high-water mark even when the debug controls subtract points.
export function starsFor(score, previous = 0, thresholds = police.thresholds) {
  let stars = previous;
  while (stars < 5 && score >= thresholds[stars]) stars++;
  return stars;
}
