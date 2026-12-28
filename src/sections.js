import { traffic } from './config.js';

export const between = ([min, max], random) => min + random() * (max - min);
export const sectorLabel = name => ({ flatOut: 'Flat Out', mediumDense: 'Medium Dense', dense: 'Dense' })[name];

// Independent stream. Layout retries, pursuit and looking farther ahead
// cannot advance or reshuffle the odometer's sequence.
export class Sections {
  constructor(random, forced) {
    this.distance = 0;
    this.forced = forced;
    this.events = [];
    let seed = Math.floor(random() * 2 ** 32);
    this.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32;
    this.extend();
  }

  extend() {
    const last = this.events.at(-1);
    const choices = traffic.order.filter(n => last ? n !== last.name || !last.repeat : n !== 'dense');
    const weights = choices.map(n => Math.max(0, traffic.sections[n].weight)
      * (last?.name === n ? traffic.repeatWeight : 1));
    const total = weights.reduce((a, b) => a + b, 0);
    let draw = this.random() * (total || choices.length);
    const name = choices.find((_, i) => (draw -= total ? weights[i] : 1) < 0) ?? choices.at(-1);
    const start = last?.end ?? 0;
    const length = Math.max(1, between(traffic.sections[name].metres, this.random));
    this.events.push({ name, start, end: start + length, repeat: last?.name === name });
  }

  advance(metres) {
    this.distance += Math.max(0, metres);
    while (this.distance >= this.events.at(-1).end) this.extend();
    while (this.events.length > 2 && this.events[1].end <= this.distance) this.events.shift();
  }

  at(offset = 0) {
    const at = this.distance + offset;
    while (at >= this.events.at(-1).end) this.extend();
    const i = this.events.findIndex(e => e.end > at);
    const event = this.events[i];
    const name = this.forced ?? event.name;
    const values = { name, remaining: event.end - at, ...traffic.sections[name] };
    if (this.forced) return values;
    const span = traffic.transitionMetres;
    const edge = at - event.start < span / 2 ? i - 1 : i + 1;
    const distance = Math.min(at - event.start, event.end - at);
    if (distance < span / 2 && edge >= 0) {
      if (!this.events[edge]) this.extend();
      const other = traffic.sections[this.events[edge].name];
      const weight = 0.5 - distance / span;
      for (const key of ['density', 'margin', 'flowSpeed', 'headway', 'minGap', 'heavyShare',
        'threadChance', 'brakeChance', 'liftChance', 'requiredShare', 'forkSeconds']) {
        values[key] += (other[key] - values[key]) * weight;
      }
      values.between = values.between.map((v, j) => v + (other.between[j] - v) * weight);
    }
    return values;
  }
}
