import {
  BufferAttribute, BufferGeometry, DoubleSide, Group, Line, LineBasicMaterial,
  Mesh, MeshBasicMaterial, Quaternion, Vector3,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

import { cockpit, lights } from './config.js';
import { setupHands } from './hands.js';

// The shared LightA texture puts the rear LED strips in the first strip of
// UV1. Split their indexed triangles into a separate draw using the same maps.
function isolateBrakeLights(mesh) {
  const geometry = mesh.geometry;
  const { position, uv1 } = geometry.attributes;
  const indices = geometry.index.array;
  const rear = [], rest = [];
  const isLed = i => position.getZ(i) < 0 && uv1.getY(i) < 0.24;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    const group = isLed(a) && isLed(b) && isLed(c) ? rear : rest;
    group.push(a, b, c);
  }
  if (!rear.length) throw new Error('AMG rear LED geometry missing');
  geometry.setIndex(rest.concat(rear));
  geometry.clearGroups();
  geometry.addGroup(0, rest.length, 0);
  geometry.addGroup(rest.length, rear.length, 1);
  const brake = mesh.material.clone();
  brake.name = 'AMG rear LEDs';
  brake.emissive.setRGB(1, 0.13, 0.11);
  mesh.material = [mesh.material, brake];
  return brake;
}

// The wheel pieces occupy contiguous vertex ranges in the shipped GLB.
// Check both sides of each seam before moving any triangles.
function splitPart(mesh, first, limit, startTriangle, endTriangle) {
  const geometry = mesh.geometry;
  const indices = geometry.index.array;
  const start = startTriangle * 3, end = endTriangle * 3;
  if (indices.length < end || indices.some((v, i) =>
    (v >= first && v < limit) !== (i >= start && i < end))) {
    throw new Error('AMG steering wheel geometry changed');
  }

  // Keep the original vertex coordinates so zero steer is exactly identity.
  const split = new BufferGeometry();
  for (const [name, attr] of Object.entries(geometry.attributes)) {
    const size = attr.itemSize;
    const data = attr.array.subarray(first * size, limit * size);
    split.setAttribute(name, new BufferAttribute(data, size, attr.normalized));
  }
  split.setIndex(new BufferAttribute(indices.subarray(start, end).map(v => v - first), 1));
  split.computeBoundingBox();
  split.computeBoundingSphere();
  const rest = new indices.constructor(indices.length - (end - start));
  rest.set(indices.subarray(0, start));
  rest.set(indices.subarray(end), start);
  geometry.setIndex(new BufferAttribute(rest, 1));

  const part = new Mesh(split, mesh.material);
  part.castShadow = mesh.castShadow;
  part.receiveShadow = mesh.receiveShadow;
  return part;
}

function isolateSteeringWheel(interior, coloured, badges) {
  // Mesh 27 includes the controls and rear collar. The fixed column has
  // its own end cap. Meshes 20 and 16 share the same local coordinates.
  const wheel = splitPart(interior, 29806, 34802, 38672, 46014);
  wheel.name = 'AMG steering wheel';
  // The blended cabin sorts behind the camera and draws after the wheel.
  // Protect the rim from that pass while preserving the texture's cutouts.
  wheel.material = interior.material.clone();
  wheel.material.depthWrite = true;
  wheel.material.alphaTest = 0.01;
  wheel.add(splitPart(coloured, 13718, 13942, 17808, 18060)); // centre star
  wheel.add(splitPart(badges, 0, 97, 0, 89)); // lower spoke
  interior.add(wheel);

  // Opposite ends of the badge and rear collar diameters in mesh 27.
  // Their centres define the shaft even though the rim has a flat bottom.
  const point = i => new Vector3().fromBufferAttribute(interior.geometry.attributes.position, i);
  wheel.pivot = point(34313).lerp(point(34352), 0.5);
  const collar = point(34748).lerp(point(34771), 0.5);
  const axis = wheel.pivot.clone().sub(collar).normalize();

  const parts = [wheel, ...wheel.children];
  const materials = parts.map(part => part.material);
  let tint, guide;
  function toggleWheelDebug() {
    if (!guide) {
      tint = new MeshBasicMaterial({ color: 0xff00ff, side: DoubleSide, toneMapped: false, fog: false });
      const endpoints = [-0.35, 0.25].map(d => wheel.pivot.clone().addScaledVector(axis, d));
      guide = new Line(new BufferGeometry().setFromPoints(endpoints), new LineBasicMaterial({
        transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false,
      }));
      guide.name = 'AMG steering axis';
      guide.renderOrder = 100;
      guide.visible = false;
      interior.add(guide);
    }
    guide.visible = !guide.visible;
    parts.forEach((part, i) => { part.material = guide.visible ? tint : materials[i]; });
  }
  return { wheel, axis, toggleWheelDebug };
}

const up = new Vector3(0, 1, 0);

export async function loadAMG(scene) {
  const loader = new GLTFLoader();
  const models = import.meta.env.BASE_URL + 'models/';
  const [car, gloves] = await Promise.all([
    loader.loadAsync(models + 'AMG-Black-Series.glb'),
    loader.loadAsync(models + 'hand_with_gloves.glb'),
  ]);
  return setupAMG(scene, car.scene, gloves.scene);
}

export function setupAMG(scene, model, gloves) {
  // Correct the FBX centimetre transform without editing the supplied file.
  const car = new Group();
  model.scale.setScalar(100);
  model.rotation.y = Math.PI;
  model.position.y = 0.0037;
  car.add(model);
  scene.add(car);

  const glass = [];
  let plate;
  let brakeLights, lenses, interior, coloured, badges;
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    const m = mesh.material;
    if (mesh.name.startsWith('merManufacturerPlate_')) plate = mesh;
    mesh.castShadow = !m.transparent;
    mesh.receiveShadow = true;
    if (m.name.includes('InteriorA')) interior = mesh;
    if (mesh.name.startsWith('merColoured_')) coloured = mesh;
    if (m.name.includes('BadgeA')) badges = mesh;
    // Both panes share one material, so the second already has transmission off.
    if (m.name.includes('Window')) glass.push(mesh);
    if (m.transmission) {
      m.transmission = 0;
      m.depthWrite = false;
      m.roughness = 0.16;
      if (m.name.includes('Window')) m.opacity = 0.82;
    }
    // Only the high red lenses cover the LEDs. The lower reflectors share
    // their material, so clone before adding light through the tinted cover.
    if (m.name === 'red_glaass') {
      mesh.geometry.computeBoundingBox();
      if (mesh.geometry.boundingBox.min.y > 0.6) {
        lenses = mesh.material = m.clone();
        // Keep bright red LEDs from shifting to amber in the ACES highlights.
        lenses.toneMapped = false;
        lenses.emissive.setRGB(1, 0.003, 0.001);
      }
    }
    if (m.name.includes('LightA')) {
      m.emissiveIntensity = 1.6;
      brakeLights = isolateBrakeLights(mesh);
    }
    if (m.name.includes('Paint_')) {
      m.roughness = 0.23;
      m.metalness = 0.72;
      m.clearcoat = 1;
      m.clearcoatRoughness = 0.12;
    }
  });

  const { wheel: steeringWheel, axis, toggleWheelDebug } = isolateSteeringWheel(interior, coloured, badges);
  const poseHands = gloves && setupHands(gloves, steeringWheel, axis);

  // Only the sprung body leans. The original hubs stay on the road.
  const axle = model.getObjectByName('_rootJoint');
  const frame = axle.parent;
  const body = new Group();
  body.position.y = 0.38;
  for (const part of [...frame.children]) {
    if (part === axle) continue;
    part.position.y -= body.position.y;
    body.add(part);
  }
  frame.add(body);

  // Capture the rest transform before any lean. This includes the FBX units,
  // half-turn, ground clearance and suspension pivot, even during live tuning.
  const driverAnchor = new Group();
  car.add(driverAnchor);
  body.attach(driverAnchor);
  const carToBody = driverAnchor.matrix.clone();
  function positionEye() {
    driverAnchor.position.set(cockpit.eyeRight, cockpit.eyeUp, -cockpit.eyeForward)
      .applyMatrix4(carToBody);
  }
  positionEye();

  // Use the actual plate centre with the same sprung-body transform as
  // the driver. Keep the anchor aligned with the car, not the sloped plate.
  const plateAnchor = new Group();
  plate.geometry.computeBoundingBox();
  plate.geometry.boundingBox.getCenter(plateAnchor.position);
  car.worldToLocal(plate.localToWorld(plateAnchor.position));
  car.add(plateAnchor);
  body.attach(plateAnchor);

  const wheels = [];
  for (const end of ['Front', 'Rear']) {
    for (const side of ['L', 'R']) {
      const front = end === 'Front';
      const hub = model.getObjectByName('3DWheel_' + end + '_' + side);
      const caliper = front && model.getObjectByName('Calliper_Front_' + side + (side === 'L' ? '_02' : '_03'));
      // Mirrored right hubs have the opposite local X axis.
      const radius = (front ? 0.34105 : 0.355224) * (side === 'L' ? 1 : -1);
      wheels.push({ hub, radius, rest: hub.quaternion.clone(), caliper,
        caliperRest: caliper && caliper.quaternion.clone() });
    }
  }

  const steering = new Quaternion();
  function moveCar(drive, inside = false) {
    positionEye();
    brakeLights.emissiveIntensity = lights.running + (lights.braking - lights.running) * drive.brake;
    lenses.emissiveIntensity = lights.lensGlow * drive.brake;
    lenses.opacity = 0.25 + lights.lensOpacityBoost * drive.brake;
    car.position.x = drive.x;
    car.rotation.y = -drive.yaw;
    body.rotation.set(-drive.pitch, 0, -drive.roll);
    steering.setFromAxisAngle(up, -drive.steer);
    if (inside) {
      const lock = drive.tune.wheelLockDeg;
      const angle = lock ? -drive.steer * cockpit.wheelLockDeg / lock : 0;
      steeringWheel.quaternion.setFromAxisAngle(axis, angle);
      poseHands?.(true, angle);
    } else poseHands?.(false);
    for (const wheel of wheels) {
      const { hub, radius, rest, caliper, caliperRest } = wheel;
      hub.quaternion.copy(rest);
      if (caliper) {
        hub.quaternion.premultiply(steering);
        caliper.quaternion.multiplyQuaternions(steering, caliperRest);
      }
      hub.rotateX(drive.travel / radius);
    }
  }
  return { moveCar, driverAnchor, plateAnchor, glass, toggleWheelDebug };
}
