import { Group, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

import { cockpit, lights } from './config.js';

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

const up = new Vector3(0, 1, 0);

export async function loadAMG(scene) {
  const { scene: model } = await new GLTFLoader().loadAsync(
    import.meta.env.BASE_URL + 'models/AMG-Black-Series.glb'
  );
  return setupAMG(scene, model);
}

export function setupAMG(scene, model) {
  // Correct the FBX centimetre transform without editing the supplied file.
  const car = new Group();
  model.scale.setScalar(100);
  model.rotation.y = Math.PI;
  model.position.y = 0.0037;
  car.add(model);
  scene.add(car);

  const glass = [];
  let brakeLights, lenses;
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    const m = mesh.material;
    mesh.castShadow = !m.transparent;
    mesh.receiveShadow = true;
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
  function moveCar(drive) {
    positionEye();
    brakeLights.emissiveIntensity = lights.running + (lights.braking - lights.running) * drive.brake;
    lenses.emissiveIntensity = lights.lensGlow * drive.brake;
    lenses.opacity = 0.25 + lights.lensOpacityBoost * drive.brake;
    car.position.x = drive.x;
    car.rotation.y = -drive.yaw;
    body.rotation.set(-drive.pitch, 0, -drive.roll);
    steering.setFromAxisAngle(up, -drive.steer);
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
  return { moveCar, driverAnchor, glass };
}
