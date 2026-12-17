import { traffic } from './config.js';

export const between = ([min, max], random) => min + random() * (max - min);

// Schedule before drawing any layouts. Traffic retries, player speed and
// changes to the lookahead must never change the section clock.
export class Sections {
  constructor(random, forced) {
    this.time = 0;
    this.forced = forced;
    this.events = [];
    let seed = Math.floor(random() * 2 ** 32);
    this.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    this.extend();
  }

  extend() {
    let start = this.events.at(-1)?.end ?? 0;
    for (const name of traffic.order) {
      const { duration } = traffic.sections[name];
      let seconds = between(duration, this.random);
      if (name === 'medium') {
        const last = this.events.findLast(e => e.name === 'hard')?.start ?? 0;
        const elapsed = start - last;
        const [min, max] = traffic.hardInterval;
        seconds = Math.max(duration[0], Math.min(duration[1], Math.max(min - elapsed,
          Math.min(max - elapsed, seconds))));
      }
      this.events.push({ name, start, end: start + seconds });
      start += seconds;
    }
  }

  advance(seconds) {
    this.time += seconds;
    while (this.time >= this.events.at(-1).end) this.extend();
    while (this.events.length > 2 && this.events[1].end <= this.time) this.events.shift();
  }

  shuffle(random, previous) {
    const choices = traffic.order.filter(name =>
      name !== previous && !(previous === 'easy' && name === 'hard'));
    const name = choices[Math.floor(random() * choices.length)];
    return { name, ...traffic.sections[name] };
  }

  at(offset = 0) {
    const time = this.time + offset;
    while (time >= this.events.at(-1).end) this.extend();
    const i = this.events.findIndex(e => e.end > time);
    const event = this.events[i];
    const name = this.forced ?? event.name;
    const values = { name, remaining: event.end - time, ...traffic.sections[name] };
    if (this.forced) return values;

    const span = traffic.transitionSeconds;
    const edge = time - event.start < span / 2 ? i - 1 : i + 1;
    const distance = Math.min(time - event.start, event.end - time);
    if (distance < span / 2 && edge >= 0) {
      if (!this.events[edge]) this.extend();
      const other = traffic.sections[this.events[edge].name];
      const weight = 0.5 - distance / span;
      for (const key of ['density', 'margin']) values[key] += (other[key] - values[key]) * weight;
    }
    return values;
  }
}
