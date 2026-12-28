import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Box3, Frustum, Group, MathUtils, Matrix4, Ray, Raycaster, Scene, Texture, Triangle, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { setupAMG } from '../src/amg.js';
import { RearView } from '../src/camera/rearView.js';
import { Chase } from '../src/chase.js';
import { Cockpit } from '../src/cockpit.js';
import { camera, cockpit, handling, rules, traffic, wind } from '../src/config.js';
import { lateralLimit } from '../src/highway.js';
import { rollingDrive } from '../src/path.js';
import { types } from '../src/scatter.js';
import { Traffic } from '../src/traffic.js';
import { fleet } from '../src/vehicles.js';

const dt = 1 / 120;
const rad = MathUtils.degToRad;

// Exercise the shipped transforms, materials and triangles without decoding images.
async function loadModel(file) {
  const bytes = await readFile(new URL('../public/models/' + file, import.meta.url));
  const loader = new GLTFLoader().register(() => ({
    name: 'headless', loadTexture: async () => new Texture(),
  }));
  const { scene: model } = await loader.parseAsync(bytes.buffer.slice(
    bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  return model;
}

async function loadRig(gloves) {
  const scene = new Scene();
  const rig = setupAMG(scene, await loadModel('AMG-Black-Series.glb'), gloves);
  return { scene, ...rig, seat: new Cockpit(cockpit, rig.driverAnchor) };
}

test('cockpit wheel turns about the fixed hub and returns exactly to the GLB pose', async () => {
  const { scene, moveCar } = await loadRig();
  const drive = Object.assign(rollingDrive(), { x: 0 });
  const wheel = scene.getObjectByName('AMG steering wheel');
  const interior = wheel.parent;
  const pose = (fraction, inside = true) => {
    drive.steer = fraction * rad(handling.wheelLockDeg);
    moveCar(drive, inside);
    scene.updateMatrixWorld();
  };
  pose(0);
  assert.equal(wheel.geometry.index.count, 7342 * 3);
  assert.equal(wheel.children.length, 2);
  const original = interior.geometry.attributes.position;
  const positions = wheel.geometry.attributes.position;
  assert.deepEqual(positions.array, original.array.subarray(29806 * 3, 34802 * 3));
  assert.ok(wheel.matrixWorld.equals(interior.matrixWorld));

  // Track actual badge and rim vertices in car space, independent of the pivot property.
  const vertex = i => new Vector3().fromBufferAttribute(positions, i - 29806)
    .applyMatrix4(wheel.matrixWorld);
  const hub = () => vertex(34313).lerp(vertex(34352), 0.5);
  const centre = hub(), top = vertex(30407);
  const axis = new Vector3(-0.0153492, 0.2772751, 0.9606680).normalize();
  assert.ok(centre.distanceTo(new Vector3(-0.42512, 0.75926, 0.10164)) < 1e-5);
  for (const fraction of [-1, 0.25, 1]) {
    pose(fraction);
    const expected = top.clone().sub(centre)
      .applyAxisAngle(axis, -fraction * rad(cockpit.wheelLockDeg)).add(centre);
    assert.ok(vertex(30407).distanceTo(expected) < 1e-7);
    assert.ok(hub().distanceTo(centre) < 1e-12);
    for (const badge of wheel.children) assert.ok(badge.matrixWorld.equals(wheel.matrixWorld));
  }
  const locked = wheel.matrix.clone();
  pose(0, false);
  assert.ok(wheel.matrix.equals(locked));
  pose(0);
  assert.ok(wheel.matrixWorld.equals(interior.matrixWorld));
});

test('the rim writes depth independently of the cabin and K restores all wheel materials', async () => {
  const { scene, toggleWheelDebug } = await loadRig();
  const wheel = scene.getObjectByName('AMG steering wheel');
  const interior = wheel.parent;
  const parts = [wheel, ...wheel.children];
  const materials = parts.map(part => part.material);
  assert.equal(interior.material.depthWrite, false);
  assert.equal(wheel.material.depthWrite, true);
  assert.equal(wheel.material.map, interior.material.map);
  assert.ok(wheel.geometry.boundingSphere.radius > 0.19);
  assert.ok(wheel.geometry.boundingBox.getSize(new Vector3()).x > 0.36);
  assert.ok(!interior.geometry.index.array.some(i => i >= 29806 && i < 34802));

  toggleWheelDebug();
  const guide = scene.getObjectByName('AMG steering axis');
  assert.ok(guide.visible);
  const ends = guide.geometry.attributes.position;
  const a = new Vector3().fromBufferAttribute(ends, 0);
  const b = new Vector3().fromBufferAttribute(ends, 1);
  assert.ok(new Ray(a, b.sub(a).normalize()).distanceToPoint(wheel.pivot) < 1e-7);
  for (const part of parts) assert.equal(part.material.color.getHex(), 0xff00ff);
  assert.notEqual(interior.material.color.getHex(), 0xff00ff);
  toggleWheelDebug();
  assert.equal(guide.visible, false);
  parts.forEach((part, i) => assert.equal(part.material, materials[i]));
});

test('cockpit gloves grip the actual rim and the sleeves stay rigid at both locks', async () => {
  const { scene, moveCar } = await loadRig(await loadModel('hand_with_gloves.glb'));
  const drive = rollingDrive();
  const pose = (angle, inside = true) => {
    drive.steer = -rad(angle) * handling.wheelLockDeg / cockpit.wheelLockDeg;
    moveCar(drive, inside);
    scene.updateMatrixWorld();
  };
  pose(0, false);
  assert.equal(scene.getObjectByName('Cockpit driver'), undefined);
  pose(0);
  const driver = scene.getObjectByName('Cockpit driver');
  const wheel = scene.getObjectByName('AMG steering wheel');
  const glove = driver.children.find(mesh => mesh.material?.name === 'glove_hardknuckle');
  const sleeve = driver.children.find(mesh => mesh.material?.name === 'sleeve_st6_generalist');
  const { skeleton } = glove;
  const tune = cockpit.hands;
  assert.deepEqual(glove.material.color.toArray(), tune.gloveTint);
  assert.deepEqual(sleeve.material.color.toArray(), tune.sleeveTint);
  assert.ok(glove.material.map && sleeve.material.map);

  // Compare the skinned palm pad against every real wheel triangle in
  // wheel-local space, independently of the ray used to mount each hand.
  const { index, attributes } = wheel.geometry;
  const surface = new Triangle(), closest = new Vector3();
  function gap(point) {
    let distance = Infinity;
    for (let i = 0; i < index.count; i += 3) {
      surface.setFromAttributeAndIndices(attributes.position, index.getX(i), index.getX(i + 1), index.getX(i + 2));
      surface.closestPointToPoint(point, closest);
      distance = Math.min(distance, closest.distanceTo(point));
    }
    return distance;
  }
  const local = bone => driver.worldToLocal(bone.getWorldPosition(new Vector3()));
  const palm = i => wheel.worldToLocal(glove.localToWorld(glove.getVertexPosition(i, new Vector3())));
  const arms = [
    { cfg: tune.left, pad: 1663, centre: 1747, wrist: 'hand_LL_25', elbow: 'lowerarm_LL_29' },
    { cfg: tune.right, pad: 5002, centre: 5086, wrist: 'hand_LR_51', elbow: 'lowerarm_LR_55' },
  ].map(({ cfg, pad, centre, wrist, elbow }) => {
    const hand = skeleton.getBoneByName(wrist);
    const forearm = skeleton.getBoneByName(elbow);
    const indexJoint = hand.children[1].children[0];
    return { cfg, pad, centre, hand, forearm, indexJoint, grip: indexJoint.quaternion.clone(), rest: palm(pad) };
  });
  const fabric = sleeve.geometry.attributes.position;
  const restWrists = arms.map(arm => local(arm.hand));
  const cuff = Array.from({ length: fabric.count }, (_, i) => {
    const p = sleeve.getVertexPosition(i, new Vector3());
    const side = p.x < 0 ? 0 : 1;
    return { side, distance: p.distanceTo(restWrists[side]) };
  });
  for (const side of [0, 1]) assert.ok(cuff.some(v => v.side === side && v.distance < 0.03));
  for (const angle of [0, 45, 78, 96, 117, cockpit.wheelLockDeg, -45, -78, -96, -117, -cockpit.wheelLockDeg, 0]) {
    pose(angle);
    for (const [i, arm] of arms.entries()) {
      const { forearm, hand, cfg, indexJoint, grip, pad, rest } = arm;
      const wrist = local(hand), elbow = local(forearm);
      assert.ok(elbow.distanceTo(new Vector3().fromArray(cfg.elbow)) < 1e-6);
      const aim = new Vector3(0, 1, 0).applyQuaternion(forearm.quaternion);
      assert.ok(new Ray(elbow, aim).distanceToPoint(wrist) < 1e-6);
      const down = i === 0 ? angle > 0 : angle < 0;
      const open = Math.abs(angle) === (down ? 78 : 117);
      assert.equal(indexJoint.quaternion.angleTo(grip) > 0.1, open);
      if (open) continue;
      const point = palm(pad);
      // Also check the unanchored centre of the palm below the middle finger.
      const distance = Math.max(gap(point), gap(palm(arm.centre)));
      assert.ok(distance < 0.005, `${hand.name} at ${angle}° was ${distance * 1000} mm off the rim`);
      if (Math.abs(angle) <= 45) assert.ok(point.distanceTo(rest) < 1e-6);
    }
    // A disconnected or stretched cuff changes the distance from the
    // wrist to its skinned vertices. Check the entire sleeve on both sides.
    const wrists = arms.map(arm => local(arm.hand));
    for (const [i, { side, distance }] of cuff.entries()) {
      const p = sleeve.getVertexPosition(i, new Vector3());
      assert.ok(Math.abs(p.distanceTo(wrists[side]) - distance) < 1e-5, `sleeve ${i} at ${angle}°`);
    }
  }
  // Config reloads replace the nested settings even at a standstill.
  try {
    // Wrapping around the tube brings the cuff down and in while the
    // fingers stay at the same position around the steering wheel.
    cockpit.hands = { ...tune, left: { ...tune.left, wrapDeg: 0 }, right: { ...tune.right, wrapDeg: 0 } };
    pose(0);
    for (const [i, arm] of arms.entries()) {
      const unwrapped = local(arm.hand);
      assert.ok(Math.abs(restWrists[i].x) < Math.abs(unwrapped.x));
      assert.ok(restWrists[i].y < unwrapped.y);
    }
    cockpit.hands = { ...tune, left: { ...tune.left, angleDeg: -60 } };
    pose(0);
    assert.ok(palm(arms[0].pad).distanceTo(arms[0].rest) > 0.02);
    assert.ok(palm(arms[1].pad).distanceTo(arms[1].rest) < 1e-6);
  } finally {
    cockpit.hands = tune;
  }
  pose(0, false);
  assert.equal(driver.parent, null);
  pose(0);
  assert.equal(scene.getObjectByName('Cockpit driver'), driver);
  assert.ok(palm(arms[0].pad).distanceTo(arms[0].rest) < 1e-6);
});

test('driver eye follows the sprung body about the real pivot with car-local signs', async () => {
  const { moveCar, driverAnchor, seat } = await loadRig();
  const drive = rollingDrive();
  const eye = new Vector3(-0.425, 1.020, 0.610);
  const pivot = new Vector3(0, 0.3837, 0);
  const x = new Vector3(1, 0, 0), y = new Vector3(0, 1, 0), z = new Vector3(0, 0, 1);
  for (const [pitch, roll, yaw, offset] of [[0,0,0,0], [.02,0,0,0], [0,-.03,0,0], [-.02,.03,.2,3]]) {
    moveCar(Object.assign(drive, { pitch, roll, yaw, x: offset }));
    const expected = eye.clone().sub(pivot).applyAxisAngle(z, roll).applyAxisAngle(x, pitch)
      .add(pivot).applyAxisAngle(y, -yaw);
    expected.x += offset;
    assert.ok(driverAnchor.getWorldPosition(new Vector3()).distanceTo(expected) < 1e-7);
    const forward = new Vector3(0, 0, -1).applyAxisAngle(x, pitch).applyAxisAngle(y, -yaw);
    assert.ok(seat.camera.getWorldDirection(new Vector3()).distanceTo(forward) < 1e-7);
  }
});

test('both panes cover the driver and the centre sightline clears the A-pillar at full look', async () => {
  const { scene, glass, seat } = await loadRig();
  const drive = rollingDrive();
  const chase = new Chase(camera, wind);
  chase.update(0, drive);
  assert.equal(glass.length, 2);
  const ray = new Raycaster();
  for (const side of [-1, 0, 1]) {
    drive.turn = side;
    drive.lateralSpeed = side * handling.lateralSpeed;
    seat.update(10, drive, 0, 0);
    seat.pose(chase);
    scene.updateMatrixWorld();
    ray.setFromCamera({ x: 0, y: 0 }, seat.camera);
    assert.ok(Math.abs(ray.ray.direction.x - Math.sin(rad(side * cockpit.lookLimit))) < 1e-6);
    const hits = ray.intersectObject(scene).map(hit => hit.object);
    assert.ok(glass.every(pane => hits.includes(pane)));
    assert.ok(hits.every(mesh => glass.includes(mesh)));
  }
});

test('look eases in, clamps and recentres, head lags acceleration and braking', () => {
  const drive = rollingDrive();
  const seat = new Cockpit(cockpit, new Group());
  const chase = new Chase(camera, wind);
  chase.update(0, drive);
  drive.turn = 1;
  drive.lateralSpeed = handling.lateralSpeed * 2;
  seat.update(dt, drive, 5, 10);
  seat.pose(chase);
  assert.ok(seat.look > 0 && seat.look < cockpit.lookLimit);
  assert.ok(seat.camera.position.x < 0 && seat.camera.position.z > 0);
  seat.update(10, drive, -10, 0);
  seat.pose(chase);
  assert.equal(seat.look, cockpit.lookLimit);
  assert.ok(seat.camera.position.z < 0);
  drive.turn = drive.lateralSpeed = 0;
  seat.update(dt, drive, 0, 0);
  assert.ok(seat.look > 0 && seat.look < cockpit.lookLimit);
  seat.update(10, drive, 0, 0);
  assert.ok(Math.abs(seat.look) < 1e-6);
});

test('cockpit scales speed, wind and pass pulse independently of the FOV slider', () => {
  const drive = rollingDrive();
  const chase = new Chase(camera, { ...wind });
  const seat = new Cockpit(cockpit, new Group());
  seat.resize(16 / 9);
  chase.update(0, drive);
  seat.pose(chase);
  const cam = seat.camera;
  assert.deepEqual([cam.aspect, cam.near, cam.far, cam.fov], [16 / 9, .05, 650, 65]);
  drive.speed = handling.topSpeedKmh / 3.6;
  chase.setFovOffset(12);
  const car = { x: drive.x + (rules.playerWidth + types[0].width) / 2 + .1, type: types[0], ahead: -.1 };
  chase.update(dt, drive, [car]);
  seat.pose(chase);
  assert.ok(cam.fov > 77 && cam.fov < cockpit.maxFov);
  assert.ok(chase.passPulse > 0 && cam.position.y > 0);
  assert.notEqual(cam.position.x, 0);
  chase.wind.shake = 0;
  chase.update(10, drive);
  seat.pose(chase);
  assert.equal(cam.position.length(), 0);
  assert.equal(cam.fov, cockpit.maxFov);
  chase.setFovOffset(-10);
  seat.pose(chase);
  assert.ok(Math.abs(cam.fov - (cockpit.fovAtSpeed - 10)) < 1e-6);
});

test('cockpit retirement keeps the forward frustum and reserves rear traffic for look-back', async () => {
  const { moveCar, seat } = await loadRig();
  const chase = new Chase(camera, wind);
  const scene = new Scene();
  const render = fleet(scene);
  seat.resize(32 / 9);
  chase.setFovOffset(15);
  for (const side of [-1, 1]) {
    const drive = Object.assign(rollingDrive(), {
      x: -side * lateralLimit, turn: side, lateralSpeed: side * handling.lateralSpeed,
      yaw: side * rad(handling.maxHeadingDeg + handling.oversteer.yawDeg),
      roll: side * rad(handling.rollDeg), pitch: rad(handling.pitchDeg),
      speed: handling.topSpeedKmh / 3.6,
    });
    moveCar(drive);
    chase.update(10, drive);
    seat.update(10, drive, 0, 0);
    seat.pose(chase);
    const cam = seat.camera;
    cam.updateWorldMatrix(true, false);
    const view = new Frustum().setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    // Hold relative distance constant. One isolated car exercises both the
    // passed-car cutoff and the receding-pack cutoff without generating forks.
    const run = new Traffic(Math.random, 'flatOut', { speed: 0 });
    for (const type of types) {
      for (const ahead of [-5, 700, -40, 1000]) {
        const car = { type, ahead, at: ahead, x: side * lateralLimit, closest: Infinity, paint: 0 };
        run.cars = [car];
        render(run.cars);
        const mesh = scene.children.find(group => group.visible);
        const visible = view.intersectsBox(new Box3().setFromObject(mesh));
        assert.equal(visible, ahead === -5 || ahead === 700);
        run.step(dt, drive, traffic.sections.flatOut.flowSpeed / 3.6 * dt, dt, true);
        render(run.cars);
        assert.equal(mesh.visible, visible || ahead === -40);
        render(run.cars, run.forwardCutoff);
        assert.equal(mesh.visible, visible);
      }
    }
  }
});

test('mirror and full rear view follow the actual plate and clear the bumper', async () => {
  const { scene, plateAnchor, moveCar } = await loadRig();
  const rear = new RearView(plateAnchor);
  const drive = Object.assign(rollingDrive(), { x: 0 });
  for (const yaw of [0, 0.2, -0.2]) {
    moveCar(Object.assign(drive, { yaw }), true);
    scene.updateMatrixWorld();
    const eye = rear.camera.getWorldPosition(new Vector3());
    const expected = new Vector3(0, 0.464, 2.219).applyAxisAngle(new Vector3(0, 1, 0), -yaw);
    assert.ok(eye.distanceTo(expected) < 0.01);
    for (const mirror of [false, true]) {
      const cam = rear.pose(mirror ? 644 / 140 : 16 / 9, mirror);
      const ray = new Raycaster();
      ray.setFromCamera({ x: 0, y: 0 }, cam);
      ray.near = cam.near;
      assert.ok(ray.ray.direction.z > 0.95);
      assert.equal(ray.intersectObject(scene).length, 0);
      assert.ok(new Vector3(0, 1.5, 75).project(cam).toArray().every(n => Math.abs(n) < 1));
    }
  }
});
