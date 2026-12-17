import {
  CylinderGeometry, Group, Mesh, MeshStandardMaterial, Color, Float32BufferAttribute,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { types } from './scatter.js';

const paints = [0xe7e6e1, 0x545962, 0xa6aaaf, 0x34373b, 0xbfc3c7];
const trim = new MeshStandardMaterial({ vertexColors: true, metalness: 0.25, roughness: 0.36 });
const tail = new MeshStandardMaterial({ color: 0x780008, emissive: 0xee0712, emissiveIntensity: 0.8 });

// Three shared meshes per silhouette: paint, trim and lamps.
function build({ width: w, length: l, height: h, roofEnd }) {
  const paint = [], dark = [], leds = [];
  function part(list, geometry, x, y, z, hex) {
    geometry.translate(x, y, z);
    if (list === dark) {
      const rgb = new Color(hex);
      const colors = new Float32Array(geometry.attributes.position.count * 3);
      for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
      geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    }
    list.push(geometry);
  }
  function box(list, x, y, z, width, height, depth, radius, color) {
    part(list, new RoundedBoxGeometry(width, height, depth, 1, radius), x, y, z, color);
  }

  const belt = h * 0.635;
  const rear = l / 2;
  const rubber = 0x111215, glass = 0x19212b;
  box(paint, 0, (belt + 0.18) / 2, 0, w, belt - 0.18, l, 0.15);
  box(dark, 0, 0.23, 0, w - 0.09, 0.18, l - 0.06, 0.07, rubber);
  const cabin = new RoundedBoxGeometry(w - 0.12, h - belt + 0.11, l * 0.68, 2, 0.13);
  const pos = cabin.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const v = pos.getY(i) / (h - belt + 0.11) + 0.5;
    const rearZ = rear - 0.45 + (roofEnd - rear + 0.45) * v;
    const frontZ = -l * 0.32 + v * 0.80;
    const u = pos.getZ(i) / (l * 0.68) + 0.5;
    pos.setX(i, pos.getX(i) * (1 - 0.17 * v));
    pos.setZ(i, frontZ + u * (rearZ - frontZ));
  }
  cabin.computeVertexNormals();
  part(dark, cabin, 0, (h + belt) / 2 - 0.095, 0, glass);
  const front = -l * 0.32 + 0.80;
  box(paint, 0, h - 0.06, (roofEnd + front) / 2, w * 0.77, 0.12, roofEnd - front + 0.18, 0.055);
  box(dark, 0, 0.54, rear, 0.47, 0.14, 0.02, 0.009, 0xc6c8c8);
  box(dark, 0, belt - 0.20, rear, w * 0.93, 0.14, 0.03, 0.012, 0x210e12);
  for (const s of [-1, 1]) {
    box(leds, s * w * 0.332, belt - 0.19, rear + 0.024, w * 0.24, 0.068, 0.026, 0.012);
    box(dark, s * w / 2, belt, -l * 0.21, 0.18, 0.11, 0.17, 0.05, rubber);
    box(dark, s * w * 0.31, belt - 0.21, -rear, 0.46, 0.09, 0.03, 0.01, 0xd5dae0);
    for (const z of [-l * 0.31, l * 0.31]) {
      const wheel = (r, depth) => new CylinderGeometry(r, r, depth, 18).rotateZ(Math.PI / 2).toNonIndexed();
      part(dark, wheel(0.34, 0.23), s * (w / 2 - 0.10), 0.34, z, rubber);
      part(dark, wheel(0.215, 0.245), s * (w / 2 - 0.10), 0.34, z, 0x767a80);
    }
  }
  return [paint, dark, leds].map(parts => mergeGeometries(parts));
}

export function fleet(scene) {
  const shapes = types.map(build);
  const pool = [];
  const active = new Map();
  function create() {
    const group = new Group();
    const body = new MeshStandardMaterial({ metalness: 0.56, roughness: 0.29 });
    [body, trim, tail].forEach((material, i) => {
      const mesh = new Mesh(shapes[0][i], material);
      mesh.castShadow = i === 0;
      group.add(mesh);
    });
    scene.add(group);
    return group;
  }

  return cars => {
    // Traffic owns retirement. Keep each mesh assigned to the same car
    // while earlier cars leave the array.
    const present = new Set(cars);
    for (const [car, group] of active) {
      if (present.has(car)) continue;
      group.visible = false;
      active.delete(car);
      pool.push(group);
    }
    for (const car of cars) {
      let group = active.get(car);
      if (!group) {
        group = pool.pop() ?? create();
        active.set(car, group);
        group.visible = true;
        const shape = shapes[types.indexOf(car.type)];
        group.children.forEach((mesh, i) => { mesh.geometry = shape[i]; });
        group.children[0].material.color.setHex(paints[Math.floor(car.paint * paints.length)]);
      }
      group.position.set(car.x, 0, -car.ahead);
    }
  };
}
