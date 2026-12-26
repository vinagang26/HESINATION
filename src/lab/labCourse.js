export const courseSeed = 42;
export const courseKmh = 250;

export function seededRandom(seed) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
}

// Keep the route planner on the same reference car for every comparison.
// Only the synchronous planning call sees the original tune. The real car
// continues to use the challenger, including during collision checks.
export function courseStart(run, player, reference, kmh = courseKmh) {
  player.speed = kmh / 3.6;
  player.selectAutoGear();
  const fill = run.fill;
  run.fill = function (driver) {
    const live = reference.map(({ object, key }) => object[key]);
    try {
      for (const { object, key, value } of reference) object[key] = value;
      return fill.call(this, driver);
    } finally {
      reference.forEach(({ object, key }, i) => { object[key] = live[i]; });
    }
  };
  return seededRandom(courseSeed);
}
