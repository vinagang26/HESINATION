import { BoxGeometry, CylinderGeometry, Group, MathUtils, Mesh, MeshStandardMaterial } from 'three';
import { freeLook } from '../config.js';
import { copLength, copWidth } from './copAI.js';

export function copModel(scene) {
  const car = new Group();
  scene.add(car);
  const cube = new BoxGeometry();
  const paint = new MeshStandardMaterial({ color: 0x141a22, metalness: 0.6, roughness: 0.32 });
  const white = new MeshStandardMaterial({ color: 0xe2e6e9 });
  const glass = new MeshStandardMaterial({ color: 0x18212c, roughness: 0.12 });
  const black = new MeshStandardMaterial({ color: 0x08090b });
  const lamp = emissive => new MeshStandardMaterial({ color: 0x05060a, emissive, toneMapped: false });
  const red = lamp(0xff0010), blue = lamp(0x002aff), headlight = lamp(0xddeeff);

  function box(material, w, h, l, x, y, z) {
    const mesh = new Mesh(cube, material);
    mesh.scale.set(w, h, l);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    car.add(mesh);
    return mesh;
  }
  // Broad nose, long hood and a short rear deck. Front faces -Z.
  box(paint, 1.89, 0.64, copLength, 0, 0.57, 0);
  box(paint, 1.78, 0.13, 4.68, 0, 0.94, 0);
  box(paint, 0.76, 0.04, 0.95, 0, 1.02, -1.74);
  box(glass, 1.68, 0.39, 2.12, 0, 1.17, 0.27);
  box(glass, 1.65, 0.055, 0.72, 0, 1.17, -1.03).rotation.x = -0.63;
  box(paint, 1.66, 0.09, 2.12, 0, 1.4, 0.27);
  box(black, 1.28, 0.04, 0.18, 0, 1.46, 0.32);
  box(red, 0.52, 0.09, 0.15, -0.36, 1.52, 0.32);
  box(blue, 0.52, 0.09, 0.15, 0.36, 1.52, 0.32);
  box(black, 1.1, 0.23, 0.04, 0, 0.68, -2.485);
  const wheel = new CylinderGeometry(0.36, 0.36, 0.26, 20);
  for (const side of [-1, 1]) {
    box(white, 0.02, 0.55, 2.22, side * 0.95, 0.61, 0.09);
    box(paint, 0.04, 0.4, 0.11, side * 0.84, 1.17, 0.28);
    box(headlight, 0.34, 0.09, 0.04, side * 0.73, 0.75, -2.485);
    for (const axle of [-1.55, 1.55]) {
      const tire = new Mesh(wheel, black);
      tire.rotation.z = Math.PI / 2;
      tire.position.set(side * (copWidth / 2 - 0.13), 0.36, axle);
      car.add(tire);
    }
  }

  // Keep the AI's overlap veto. Soften the visual boundary on approach
  // and exit, without altering pursuit position, timing or lane choice.
  const materials = [paint, white, glass, black, red, blue, headlight];
  for (const material of materials) material.alphaHash = true;
  return (cop, seconds, cars = []) => {
    if (!cop) {
      car.visible = false;
      return;
    }
    let opacity = 1;
    if (freeLook.overlapFade > 0) {
      for (const npc of cars) {
        const dz = Math.abs(npc.ahead + cop.z) - (npc.type.length + copLength) / 2;
        const dx = Math.abs(npc.x - cop.x) - (npc.type.width + copWidth) / 2;
        // Lateral travel is much slower than longitudinal closing speed.
        const clearance = Math.max(dz - 0.1, (dx - 0.1) * 10);
        opacity = Math.min(opacity, MathUtils.smoothstep(clearance, 0, freeLook.overlapFade));
      }
    }
    for (const material of materials) material.opacity = opacity;
    car.position.set(cop.x, 0, cop.z);
    car.visible = cop.visible;
    const left = Math.sin(seconds * Math.PI * 4) >= 0;
    red.emissiveIntensity = left ? 2 : 0.04;
    blue.emissiveIntensity = left ? 0.04 : 2;
  };
}
