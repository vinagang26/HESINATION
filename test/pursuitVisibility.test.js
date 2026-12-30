import test from 'node:test';
import assert from 'node:assert/strict';
import { Group, Mesh, Scene, Vector3 } from 'three';
import { camera, cockpit, traffic, wind } from '../src/config.js';
import { Chase } from '../src/chase.js';
import { Cockpit } from '../src/cockpit.js';
import { blurWorld } from '../src/motionBlur.js';
import { fleet } from '../src/vehicles.js';
import { copModel } from '../src/police/copModel.js';
import { PursuitCameras, PURSUIT_CAMERAS } from '../src/lab/pursuit/cameras.js';
import { PursuitOverlays } from '../src/lab/pursuit/overlays.js';
import { createScenarioSession } from '../src/lab/pursuit/scenarios.js';
import { captureFrame, hydrateCars } from '../src/lab/pursuit/replay.js';

test('all six Lab views include world and vehicle layers after switching from chase', () => {
  const scene = new Scene(), chase = new Chase(camera, wind), seat = new Cockpit(cockpit, new Group());
  const world = blurWorld(scene, chase.camera, seat.camera);
  const road = new Mesh();
  world.add(road);
  const cams = new PursuitCameras();
  const { drive, cop } = createScenarioSession('empty-highway');
  for (const { id } of PURSUIT_CAMERAS) {
    cams.setMode(id);
    const view = cams.view(chase, seat, drive, cop);
    assert.ok(view.layers.test(road.layers), id + ' road');
    assert.ok(view.layers.test(scene.layers), id + ' patrol');
  }
});

test('wide and overhead frame both vehicles at opposing shoulders and maximum start gap', () => {
  const cams = new PursuitCameras();
  for (const id of ['wide', 'overhead']) {
    cams.setMode(id);
    for (const aspect of [9 / 16, 1, 4 / 3, 16 / 9, 21 / 9]) {
      for (const startGapM of [-4.8, 5, 70, 150]) {
        for (const playerX of [-6, 6]) {
          const { drive, cop } = createScenarioSession('empty-highway', { playerX, policeX: -playerX, startGapM });
          const view = cams.pose(aspect, drive, cop);
          view.updateMatrixWorld();
          for (const [x, z] of [[drive.x, 0], [cop.x, cop.z]]) {
            for (const dx of [-1, 1]) for (const dz of [-2.5, 2.5]) {
              const p = new Vector3(x + dx, 1, z + dz).project(view);
              assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) <= 1,
                [id, aspect, startGapM, playerX].join(' / '));
            }
          }
        }
      }
    }
  }
});

test('retained rear traffic and distant patrol render in live Lab and replay only', () => {
  const scene = new Scene(), world = new Group();
  const movePatrol = copModel(scene), moveTraffic = fleet(world);
  const session = createScenarioSession('empty-highway', { startGapM: 150 });
  const car = { type: traffic.vehicles.sedan, paint: 0.5, ahead: -155, x: 4, retired: true };
  session.run.cars.push(car);
  const frame = captureFrame(session);
  for (const cars of [session.run.cars, hydrateCars(frame)]) {
    moveTraffic(cars, Infinity, true);
    movePatrol(frame.cop, 0, true);
    assert.ok(world.children.some(mesh => mesh.visible && mesh.count === 1));
    assert.ok(scene.children[0].visible);
    assert.equal(scene.children[0].children[0].material.opacity, 1);
    moveTraffic(cars);
    movePatrol(frame.cop, 0);
    assert.ok(world.children.every(mesh => !mesh.visible));
    assert.ok(!scene.children[0].visible);
    assert.equal(cars[0].retired, true);
  }
});

test('distant tactical and patrol views keep the road under the cars and restore gameplay fog', () => {
  const cams = new PursuitCameras();
  const world = new Group(), scene = new Scene();
  const density = 0.0068;
  scene.fog = { density };
  const snap = { drive: { distance: 954, x: 3 }, cop: { z: 590, x: -2 },
    cars: [{ ahead: -582, x: 1, type: traffic.vehicles.sedan, paint: 0.1 }] };
  const original = structuredClone(snap);
  for (const mode of ['overhead', 'wide', 'police', 'rear']) {
    cams.setMode(mode);
    const view = cams.pose(16 / 9, snap.drive, snap.cop);
    view.updateMatrixWorld();
    let rendered = 0, distance, cars;
    const renderer = { render() {
      rendered++;
      const centre = world.position.z;
      assert.equal(distance + centre, snap.drive.distance);
      assert.equal(centre - cars[0].ahead, 582);
      if (mode === 'rear') assert.equal(centre, 0);
      else assert.ok(Math.abs(centre - snap.cop.z) < 400);
      if (cams.tactical) {
        assert.ok(Math.abs(centre) < 400);
        assert.ok(scene.fog.density < density);
        for (const [x, z] of [[3, 0], [-2, 590]]) {
          const p = new Vector3(x, 1, z).project(view);
          assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) <= 1, mode);
        }
      }
    } };
    cams.render(renderer, scene, view, world, d => { distance = d; }, c => { cars = c; }, snap, true);
    assert.equal(rendered, 1);
    assert.equal(world.position.z, 0);
    assert.equal(scene.fog.density, density);
    assert.deepEqual(snap, original);
  }
});

test('long-range path markers follow the selected frame and never cover normal views', () => {
  const overlay = new PursuitOverlays(new Scene());
  const frame = captureFrame(createScenarioSession('empty-highway', { startGapM: 150, policeX: -3 }));
  overlay.setVisible(true);
  overlay.update([frame], 0, frame, true);
  assert.ok(overlay.playerRing.visible && overlay.policeRing.visible);
  assert.equal(overlay.policeRing.position.z, frame.cop.z);
  assert.equal(overlay.policeRing.position.x, frame.cop.x);
  overlay.update([frame], 0, frame, false);
  assert.ok(!overlay.playerRing.visible && !overlay.policeRing.visible);
  overlay.setAll(false);
  overlay.update([frame], 0, frame, true);
  assert.ok(!overlay.playerRing.visible && !overlay.policeRing.visible);
  const cams = new PursuitCameras();
  assert.ok(cams.playerOnly({ z: 800 }));
  cams.setMode('police');
  assert.equal(cams.roadCentre({ z: 800 }), 800);
});
