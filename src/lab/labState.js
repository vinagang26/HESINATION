import { snapshot } from '../dev/abSlots.js';
import { courseKmh } from './labCourse.js';
import * as config from '../config.js';
import { at, fields, reload } from './variantLoader.js';

const baseline = { id: 'baseline', name: 'Baseline', changes: {} };

export function createLab(variants, getGame, saved) {
  const base = saved?.base ?? snapshot(config, {}).config;
  const state = saved?.state ?? {
    open: true, champion: baseline.id, active: baseline.id, discarded: [],
    course: false, kmh: courseKmh, blind: false,
    seed: null, repeatSeed: false,
  };
  const find = id => variants.find(v => v.id === id) ?? baseline;
  const paths = new Set(variants.flatMap(v => Object.keys(v.changes)));
  const reference = [...paths].filter(path => /^(handling|camera|cockpit)\./.test(path))
    .map(path => ({ ...fields.get(path), value: at(base, path) }));

  function restart(scene = false, repeatSeed = false) {
    state.repeatSeed = repeatSeed;
    const game = getGame();
    game.input.clear();
    if (scene) reload({ state, base, config: snapshot(config, {}).config });
    else game.restart();
  }

  function select(next, reset = false) {
    const current = find(state.active);
    const changes = new Set([...Object.keys(current.changes), ...Object.keys(next.changes)]);
    let scene = false;
    for (const path of changes) {
      const { object, key, cache } = fields.get(path);
      const value = Object.hasOwn(next.changes, path) ? next.changes[path] : at(base, path);
      if (object[key] === value) continue;
      if (cache) reset = true;
      if (cache === 'scene' || cache === 'module') scene = true;
      object[key] = value;
    }
    state.active = next.id;
    if (reset || (next.restart && current !== next)) restart(scene, true);
  }

  return {
    state, reference,
    get champion() { return find(state.champion); },
    get active() { return find(state.active); },
    get challengers() {
      return variants.filter(v => v.id !== state.champion && !state.discarded.includes(v.id));
    },
    step(direction) {
      const list = this.challengers;
      if (!list.length) return;
      const i = list.indexOf(this.active);
      select(list[i < 0 ? (direction > 0 ? 0 : list.length - 1) : (i + direction + list.length) % list.length]);
    },
    compare() { select(this.champion); },
    decide(verdict) {
      if (verdict === 'promote') state.champion = state.active;
      else {
        state.discarded.push(state.active);
        this.compare();
      }
    },
    toggleCourse() {
      state.course = !state.course;
      restart();
    },
    restart,
    close() {
      const course = state.course;
      state.course = false;
      state.open = false;
      select(baseline, course);
    },
  };
}
