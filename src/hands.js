import { Group, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { cockpit } from './config.js';
import { measureRim } from './rim.js';

const { degToRad, radToDeg, lerp, smoothstep } = MathUtils;
const x = new Vector3(1, 0, 0), y = new Vector3(0, 1, 0), z = new Vector3(0, 0, 1);

function fingers(hand, side, tune) {
  const joints = [];
  const names = ['thumb', 'index', 'middle', 'ring', 'pinky'];
  hand.children.forEach((root, finger) => {
    let joint = root;
    tune.curl[names[finger]].forEach((bend, index) => {
      const spread = new Quaternion().setFromAxisAngle(x, index ? 0 : degToRad(tune.spreadDeg[finger]));
      if (finger === 0 && index === 0) {
        spread.multiply(new Quaternion().setFromAxisAngle(y, side * degToRad(tune.thumbTwistDeg)));
      }
      const pose = angle => new Quaternion().setFromAxisAngle(z, side * degToRad(angle)).multiply(spread);
      const factor = finger === 0 ? tune.regrip.thumbCurl : tune.regrip.fingerCurl;
      joints.push({ joint, grip: pose(bend), open: pose(bend * factor) });
      joint = joint.children[0];
    });
  });
  return release => {
    for (const { joint, grip, open } of joints) joint.quaternion.slerpQuaternions(grip, open, release);
  };
}

// Measure the extended glove along the bind hand's +Y, including the end
// of the leather beyond the last middle-finger joint.
function gloveLength(glove, hand) {
  const { bones, boneInverses } = glove.skeleton;
  const { position, skinIndex } = glove.geometry.attributes;
  const distal = bones.indexOf(hand.children[2].children[0].children[0].children[0]);
  const toWrist = boneInverses[bones.indexOf(hand)];
  const point = new Vector3();
  let length = 0;
  for (let i = 0; i < position.count; i++) {
    if (skinIndex.getX(i) !== distal) continue;
    length = Math.max(length, point.fromBufferAttribute(position, i).applyMatrix4(toWrist).y);
  }
  return length;
}

function arm(driver, glove, sleeve, shoulder, side, palmIndex, rim) {
  const upper = shoulder.children[0], forearm = upper.children[0];
  const [hand, ...twists] = forearm.children;
  const length = gloveLength(glove, hand);
  const { bones, boneInverses } = glove.skeleton;
  const inverseBind = bone => boneInverses[bones.indexOf(bone)];

  // The imported cuff shares weights with the thumb and fingers. Move
  // those influences to the wrist twist so the sleeve can't stretch.
  const digits = new Set();
  hand.traverse(bone => digits.add(bones.indexOf(bone)));
  const wristTwist = bones.indexOf(twists[1]);
  const { skinIndex } = sleeve.geometry.attributes;
  for (let i = 0; i < skinIndex.count; i++) {
    for (let j = 0; j < skinIndex.itemSize; j++) {
      if (digits.has(skinIndex.getComponent(i, j))) skinIndex.setComponent(i, j, wristTwist);
    }
  }

  // The sleeve is weighted to the twist bones. Keep their bind offsets
  // from the cuff so changing the reach never scales the fabric lengthwise.
  const socket = new Group(), fabric = new Group();
  const toCuff = new Matrix4().makeTranslation(0, -hand.position.y, 0).multiply(inverseBind(forearm));
  driver.add(forearm);
  forearm.scale.setScalar(1);
  forearm.add(socket);
  socket.add(hand, fabric);
  hand.position.setScalar(0);
  for (const bone of [...twists, upper, shoulder]) {
    fabric.add(bone);
    const rest = toCuff.clone().multiply(inverseBind(bone).clone().invert());
    rest.decompose(bone.position, bone.quaternion, bone.scale);
  }

  const plane = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(rim.right, rim.up, rim.normal));
  const target = new Vector3(), direction = new Vector3(), temp = new Vector3();
  const wrist = new Quaternion(), rotation = new Quaternion(), around = new Quaternion();

  return tune => {
    const cfg = side < 0 ? tune.left : tune.right;
    const scale = tune.gloveLength / length;
    hand.scale.set(tune.gloveWidth, 1, tune.gloveWidth).multiplyScalar(scale);
    fabric.scale.set(tune.sleeveWidth, 1, tune.sleeveWidth).multiplyScalar(scale);
    forearm.position.fromArray(cfg.elbow);
    const curl = fingers(hand, side, tune);
    curl(0);
    // Use a skinned vertex on the centre palm pad of each supplied glove.
    driver.updateMatrixWorld(true);
    const palm = hand.worldToLocal(glove.localToWorld(glove.getVertexPosition(palmIndex, new Vector3())))
      .multiply(hand.scale);

    const wrap = degToRad(cfg.wrapDeg);
    const grip = new Quaternion().setFromAxisAngle(y, -side * wrap)
      .multiply(new Quaternion().setFromAxisAngle(x, degToRad(cfg.tiltDeg - 90)))
      .multiply(new Quaternion().setFromAxisAngle(z, side * degToRad(cfg.rollDeg)));
    const change = tune.regrip;
    const depth = MathUtils.clamp(cfg.offset, -rim.tubeRadius * 0.9, rim.tubeRadius * 0.9);

    // Sample the three closed positions once, including after a live edit.
    const contactAt = degrees => rim.contact(degrees, depth, wrap);
    const start = contactAt(cfg.angleDeg);
    const steps = [-side * change.stepDeg[0], side * change.stepDeg[1]];
    const ends = steps.map(step => contactAt(cfg.angleDeg + step));

    return angle => {
      const degrees = radToDeg(angle);
      const down = side * degrees < 0;
      const i = down ? 0 : 1;
      const phase = smoothstep(Math.abs(degrees), down ? change.startDeg : change.switchDeg,
        down ? change.switchDeg : change.endDeg);
      const release = Math.sin(Math.PI * phase);
      const at = degToRad(cfg.angleDeg + steps[i] * phase);
      const radius = lerp(start.radius, ends[i].radius, phase) + change.lift * release;
      const reach = lerp(start.depth, ends[i].depth, phase) + change.pull[i] * release;
      rotation.setFromAxisAngle(z, angle);
      around.setFromAxisAngle(z, side * Math.PI / 2 - at);
      wrist.copy(rotation).multiply(plane).multiply(around).multiply(grip);
      target.copy(rim.centre).addScaledVector(rim.right, Math.sin(at) * radius)
        .addScaledVector(rim.up, Math.cos(at) * radius)
        .addScaledVector(rim.normal, reach).applyQuaternion(rotation)
        .sub(temp.copy(palm).applyQuaternion(wrist));
      curl(release);

      // Aim from the lap through the wrist. Slide the cuff and the hand
      // together along the forearm, preserving their shared wrist crease.
      direction.subVectors(target, forearm.position);
      socket.position.y = direction.length();
      forearm.quaternion.setFromUnitVectors(temp.copy(y).applyQuaternion(wrist), direction.normalize())
        .multiply(wrist);
      hand.quaternion.copy(forearm.quaternion).invert().multiply(wrist);
    };
  };
}

export function setupHands(model, wheel, axis) {
  const driver = new Group();
  driver.name = 'Cockpit driver';
  driver.position.copy(wheel.pivot);
  // Mesh 27 has a half-turn around Y. Use driver-right, up, and shaft
  // towards the driver as the local axes for both arms.
  const right = new Vector3(-1, 0, 0).projectOnPlane(axis).normalize();
  driver.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(right, axis.clone().cross(right), axis));
  const rim = measureRim(wheel, driver.quaternion);
  const skins = [];
  model.traverse(part => { if (part.isSkinnedMesh) skins.push(part); });
  for (const mesh of skins) {
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    driver.add(mesh);
  }
  const sleeve = skins.find(mesh => mesh.material.name === 'sleeve_st6_generalist');
  const glove = skins.find(mesh => mesh.material.name === 'glove_hardknuckle');
  const { skeleton } = sleeve;
  skeleton.pose();
  const leftArm = arm(driver, glove, sleeve, skeleton.getBoneByName('shoulder_LL_31'), -1, 1663, rim);
  const rightArm = arm(driver, glove, sleeve, skeleton.getBoneByName('shoulder_LR_57'), 1, 5002, rim);
  let lastAngle, tune, poseLeft, poseRight;
  return (inside, angle) => {
    if (!inside) {
      if (driver.parent) driver.removeFromParent();
      return;
    }
    if (!driver.parent) wheel.parent.add(driver);
    if (tune !== cockpit.hands) {
      tune = cockpit.hands;
      glove.material.color.setRGB(...tune.gloveTint);
      sleeve.material.color.setRGB(...tune.sleeveTint);
      poseLeft = leftArm(tune);
      poseRight = rightArm(tune);
    } else if (angle === lastAngle) return;
    lastAngle = angle;
    poseLeft(angle);
    poseRight(angle);
  };
}
