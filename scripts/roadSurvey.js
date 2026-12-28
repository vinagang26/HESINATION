// Offline probes only. Never feed survey results into traffic generation.
import { Box3, Group, Ray, Vector3 } from 'three';
import { camera, cockpit, handling, laneCount, police, rules, scoring, traffic, wind } from '../src/config.js';
import { Chase } from '../src/chase.js';
import { Cockpit } from '../src/cockpit.js';
import { rollingDrive, sampleHz } from '../src/path.js';
import { Traffic } from '../src/traffic.js';
import { CopAI, copLength, copWidth } from '../src/police/copAI.js';

export const hz = 120;
const dt = 1 / hz;

// Replay short alternatives on a private copy of the live road. Keep leaders,
// scoring history, prior yaw and steering inertia. No re-planning on a branch.
export function snapshot(drive, run, cop) {
  const d = Object.assign(rollingDrive(), drive);
  const road = new Traffic(() => 0, 'flatOut', { speed: 0 });
  road.fill = () => {};
  road.reference = run.reference;
  road.distance = run.distance;
  road.nudge = run.nudge;
  road.previousYaw = run.previousYaw;
  road.cars = run.cars.map(car => ({ ...car }));
  road.scoring.score = run.score;
  let painted = false;
  road.onPaint = () => { painted = true; };
  const pursuer = cop && Object.assign(new CopAI(d, road.scoring), cop);
  function step(input) {
    const before = d.distance;
    d.step(dt, input);
    const advance = d.distance - before;
    road.step(dt, d, advance);
    pursuer?.step(dt, advance, d.x, road);
    return !painted && !road.hit && !pursuer?.caught;
  }
  return { drive: d, run: road, cop: pursuer, step };
}

// From the first tick of the final hold, can a real input interrupt it
// without a crash or scrape? A failed search is not proof of impossibility.
export function recovery({ drive, run, cop }) {
  const seconds = cop.tune.levels[cop.stars].catchHoldSeconds;
  for (const pedal of [{ gas: true }, {}, { brake: true }]) {
    for (const dir of [-1, 1, 0]) {
      const trial = snapshot(drive, run, cop);
      const input = { ...pedal, left: dir < 0, right: dir > 0 };
      let clean = true;
      for (let t = 0; t < Math.round(seconds * hz) && clean; t++) clean = trial.step(input);
      if (clean && trial.cop.held < seconds) return input;
    }
  }
  return null;
}

// Sufficient bound, only for a clear road with no possible pass or blocker.
// The 9 m/s steering cap is the existing CopAI limit. Include one step
// of acceleration slack for the semi-implicit Drive integrator.
export function locked(drive, run, cop, seconds) {
  const level = cop.tune.levels[cop.stars];
  if (cop.delay || cop.recovery || cop.speed * 3.6 < handling.topSpeedKmh) return false;
  const room = level.topSpeedKmh / 3.6 * seconds + cop.z + copLength;
  if (run.cars.some(c => Math.abs(c.ahead) <= room + c.type.length / 2)) return false;
  const reach = Math.abs(drive.lateralSpeed) * seconds + handling.lateralAccel * seconds * (seconds + dt) / 2;
  return Math.abs(cop.x - drive.x) + reach + 9 * seconds < (copWidth + rules.playerWidth) / 2;
}

// Target either side of a civilian, release with the planner's lead, and
// require a clean, scored needle plus a little room to exit. Lower bound:
// untested lines may work too. Probe once per car, 1.25 s before crossing.
function canThread(drive, run, car) {
  const side = (car.type.width + rules.playerWidth) / 2 + police.threadDelayGapM / 2;
  const near = Math.sign(drive.x - car.x) || 1;
  for (const sign of [near, -near]) {
    const target = car.x + sign * side;
    if (Math.abs(target) > drive.limit || Math.abs(target - drive.x) > handling.lateralSpeed * 1.25) continue;
    const trial = snapshot(drive, run);
    const other = trial.run.cars[run.cars.indexOf(car)];
    let dir = Math.sign(target - drive.x);
    let clean = true;
    for (let i = 0; i < 1.6 * hz && clean; i++) {
      if (dir * (target - trial.drive.x) < 0.85) dir = 0;
      clean = trial.step({ gas: true, left: dir < 0, right: dir > 0 });
    }
    if (clean && other.passed && !other.overlapped && other.closest <= police.threadDelayGapM) return true;
  }
  return false;
}

const box = new Box3(), ray = new Ray(), hit = new Vector3();
function blocker(eye, car, cars, all = false) {
  const rear = car.ahead - car.type.length / 2;
  ray.origin.copy(eye);
  const length = ray.direction.set(car.x, car.type.height * 0.75, -rear).sub(eye).length();
  ray.direction.normalize();
  for (const b of cars) {
    if (b === car || !all && b.type.height < traffic.vehicles.suv.height) continue;
    const z = b.ahead - b.type.length / 2;
    if (z >= rear || z + b.type.length < -eye.z) continue;
    box.min.set(b.x - b.type.width / 2, 0, -z - b.type.length);
    box.max.set(b.x + b.type.width / 2, b.type.height, -z);
    if (ray.intersectBox(box, hit) && eye.distanceTo(hit) < length) return b.type.label;
  }
}

export function survey(drive, run, probe) {
  const chase = new Chase(camera, wind);
  chase.x = drive.x;
  const body = new Group(), anchor = new Group();
  body.add(anchor);
  anchor.position.set(cockpit.eyeRight, cockpit.eyeUp - 0.38, -cockpit.eyeForward);
  const seat = new Cockpit(cockpit, anchor), eye = new Vector3();
  const history = new Map();
  const data = { empty: 0, longestEmpty: 0, density: 0, encounters: [], groups: [],
    warnings: 0, brakeObscured: [], obscured: [], transitions: [], walls: 0, samples: 0 };
  let empty = 0, section = run.section;
  let warning;
  function group(fork) {
    warning = fork.brake && { at: run.time + (fork.brake.reveal + 1) / sampleHz,
      cars: fork.cars.filter(c => c.feature), seen: new Set() };
    data.groups.push({ time: run.time, name: fork.profile.name, lanes: fork.cars.map(c => c.lane) });
  }
  function update(tick, speed, lateralSpeed) {
    const accel = (drive.speed - speed) / dt;
    chase.highSpeed.update(dt, drive.speed * 3.6, camera.highSpeed, 1, accel);
    chase.update(dt, drive, run.cars);
    seat.update(dt, drive, accel, (drive.lateralSpeed - lateralSpeed) / dt);
    if (tick % (hz / sampleHz)) return;
    body.position.set(drive.x, 0.38, 0);
    body.rotation.set(drive.pitch, -drive.yaw, drive.roll, 'YXZ');
    seat.pose(chase);
    seat.camera.getWorldPosition(eye);
    const time = run.time;
    if (warning && time >= warning.at - 1e-6 && time <= warning.at + traffic.panelWindow + 1e-6) {
      if (!warning.started) data.warnings++;
      warning.started = true;
      for (const target of warning.cars) {
        for (const view of ['chase', 'cockpit']) {
          const by = blocker(view === 'chase' ? chase.camera.position : eye, target, run.cars, true);
          const id = view + warning.cars.indexOf(target);
          if (by && !warning.seen.has(id)) {
            data.brakeObscured.push({ time, view, by, type: target.type.label });
            warning.seen.add(id);
          }
        }
      }
    }
    if (run.section !== section) {
      data.transitions.push({ from: section, to: run.section, time });
      section = run.section;
    }
    let nearby = false, lanes = 0;
    for (const c of run.cars) {
      const span = (c.type.length + rules.playerLength) / 2;
      if (c.ahead < -span) continue;
      if (c.ahead > 100) break;
      nearby ||= c.ahead - span <= scoring.ahead;
      if (c.ahead >= 0) data.density++;
      const item = history.get(c) ?? { samples: [], lane: c.lane };
      history.set(c, item);
      if (c.ahead <= span) {
        lanes |= 1 << c.lane;
        if (item.time) continue;
        item.time = time;
        data.encounters.push(item);
        for (const view of ['chase', 'cockpit']) {
          const occlusion = item.samples.find(s => s[view] && time - s.time <= traffic.revealSeconds + 1e-6
            && time - s.time >= 0.5 - 1e-6);
          if (occlusion) data.obscured.push({ time, view, by: occlusion[view], target: c.type.label, section });
        }
        delete item.samples;
      } else if (!item.time) {
        if (probe && !item.checked && c.ahead <= (drive.speed - c.speed) * 1.25) {
          item.checked = true;
          item.possible = canThread(drive, run, c);
        }
        if (c.ahead - span <= 80) item.samples.push({ time,
          chase: blocker(chase.camera.position, c, run.cars), cockpit: blocker(eye, c, run.cars) });
      }
    }
    if (lanes === (1 << laneCount) - 1) data.walls++;
    empty = nearby ? 0 : empty + 1 / sampleHz;
    data.longestEmpty = Math.max(data.longestEmpty, empty);
    data.empty += +!nearby / sampleHz;
    data.samples++;
  }

  function finish() {
    for (const [c, item] of history) {
      if (!item.time) continue;
      item.taken = c.passed && !c.overlapped && c.closest <= police.threadDelayGapM;
      if (probe) item.possible ||= item.taken;
    }
    data.trafficSeconds = run.time;
    data.density /= data.samples;
    return data;
  }
  return { update, finish, group };
}
