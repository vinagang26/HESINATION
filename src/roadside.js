import {
  BoxGeometry, Color, ConeGeometry, InstancedMesh, MeshStandardMaterial, Object3D,
} from 'three';

const loop = 400;
const wallOffset = 3.4;

export function buildRoadside(world, edge) {
  const boxes = [], crowns = [], lamps = [];
  // Local deterministic variation leaves the driving simulation's RNG alone.
  let seed = 831;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  for (const side of [-1, 1]) {
    const x = offset => side * (edge + offset);
    const box = (offset, y, s, w, h, length, color) =>
      boxes.push([x(offset), y, s, w, h, length, color]);

    for (let s = 0; s < loop; s += 20) {
      box(9, -0.12, s, 18, 0.2, 20, 0x363636);
    }

    for (let s = 4; s < loop - 3; s += 5 + random() * 6) {
      if (random() < 0.19) continue;
      const offset = 6.3 + random() * 8.7;
      const height = 6 + random() * 7;
      const radius = 1.4 + random() * 1.15;
      box(offset, height * 0.18, s, 0.36, height * 0.4, 0.36, 0x292929);
      crowns.push([x(offset), height * 0.49, s, radius, height * 0.54, radius, 0x343434]);
      crowns.push([x(offset), height * 0.74, s, radius * 0.78, height * 0.52, radius * 0.78, 0x494949]);
    }

    for (let s = side > 0 ? 12 : 37; s < loop; s += 50) {
      box(1.6, 3.55, s, 0.16, 7.2, 0.16, 0x505050);
      box(1.6, 0.48, s, 0.32, 1, 0.32, 0x878787);
      box(0.3, 7.1, s, 2.76, 0.14, 0.16, 0x606060);
      box(-1, 7.08, s, 1.24, 0.2, 0.48, 0x303030);
      lamps.push([x(-1), 6.92, s, 1.14, 0.14, 0.42, 0xffffff]);
    }

    // Recessed backing shows through the joints between precast panels.
    const runs = side > 0 ? [[8, 48], [132, 32], [252, 56]] : [[0, 40], [184, 52], [272, 32]];
    for (const [start, length] of runs) {
      for (let i = 0; i < length / 4; i++) {
        const s = start + 4 * i + 2;
        box(wallOffset + 0.12, 2, s, 0.24, 4.1, 4, 0x303030);
        box(wallOffset, 2, s, 0.16, 4, 3.92, i % 2 ? 0x949494 : 0x848484);
        box(wallOffset - 0.1, 1.42, s, 0.06, 0.62, 3.92, 0x343434);
        box(wallOffset - 0.1, 1.42, s - 1.6, 0.07, 0.62, 0.42, 0xfafafa);
        box(wallOffset - 0.1, 3.62, s, 0.06, 0.16, 3.92, 0xdddddd);
      }
    }
  }

  const stone = new MeshStandardMaterial({ roughness: 0.95 });
  const cube = new BoxGeometry();
  function batch(name, parts, geometry, material) {
    // Two copies of the same stations in each draw keep the 400 m
    // pattern continuous on both sides of the player.
    parts = parts.concat(parts.map(([x, y, s, ...rest]) => [x, y, s + loop, ...rest]));
    const mesh = new InstancedMesh(geometry, material, parts.length);
    mesh.name = name;
    mesh.frustumCulled = false; // Each batch spans the entire visible road.
    const part = new Object3D();
    parts.forEach(([x, y, s, w, h, length, color], i) => {
      part.position.set(x, y, -s);
      part.scale.set(w, h, length);
      part.updateMatrix();
      mesh.setMatrixAt(i, part.matrix);
      mesh.setColorAt(i, new Color(color));
    });
    world.add(mesh);
    return { mesh, stations: parts.map(part => part[2]) };
  }
  const batches = [
    batch('Roadside', boxes, cube, stone),
    batch('Canopies', crowns, new ConeGeometry(1, 1, 6), stone),
    batch('Lamps', lamps, cube, new MeshStandardMaterial({ emissive: 0xffffff, emissiveIntensity: 6 })),
  ];

  // Rebase only at a dash boundary, deep in fog in either direction.
  let lastBase;
  return (distance, phase, enabled = true) => {
    const base = distance - phase;
    const offset = 3 * loop - base % (2 * loop);
    for (const { mesh, stations } of batches) {
      mesh.visible = enabled;
      if (!enabled) continue;
      mesh.position.z = phase;
      if (lastBase === base) continue;
      const matrices = mesh.instanceMatrix;
      for (let i = 0; i < mesh.count; i++) {
        const s = stations[i];
        matrices.array[i * 16 + 14] = loop - ((s + offset) % (2 * loop));
      }
      matrices.needsUpdate = true;
      mesh.boundingSphere = null;
    }
    if (enabled) lastBase = base;
  };
}
