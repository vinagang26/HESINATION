import {
  BoxGeometry, CanvasTexture, Color, InstancedMesh, Mesh, MeshStandardMaterial,
  Object3D, PlaneGeometry, RepeatWrapping, SRGBColorSpace,
} from 'three';
import { buildRoadside } from './roadside.js';
import { laneCount } from './config.js';

export const laneWidth = 3.85;
export const laneCenters = Array.from({ length: laneCount },
  (_, i) => (i - (laneCount - 1) / 2) * laneWidth);
export const startLane = Math.floor(laneCount / 2);
const laneSpan = laneCount * laneWidth;
const shoulder = 1.225;
export const halfWidth = laneSpan / 2 + shoulder;
const period = 10; // metres between lane dashes and reflectors
const roadLength = 880;
export const lateralLimit = halfWidth - 1.35;

// The asphalt and paint share one repeating surface, so there are no joins
// or coplanar stripes flickering in the distance.
function asphalt() {
  const canvas = document.createElement('canvas');
  const scale = 100; // pixels per metre
  canvas.width = Math.round(halfWidth * 2 * scale);
  canvas.height = period * scale;
  const ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(canvas.width, canvas.height);
  for (let x = 0; x < canvas.width; x++) {
    const metres = x / scale - halfWidth;
    const track = Math.min(...laneCenters.map(center => Math.abs(metres - center)));
    const wear = 6 * Math.exp(-(((track - 0.81) / 0.25) ** 2));
    const gray = 51 - wear - (Math.abs(metres) > laneSpan / 2 + 0.075 ? 8 : 0) + Math.random() * 3;
    for (let y = 0; y < canvas.height; y++) {
      const offset = 4 * (y * canvas.width + x);
      const v = gray + (Math.random() - 0.5) * 33;
      pixels.data[offset] = v;
      pixels.data[offset + 1] = v + 2;
      pixels.data[offset + 2] = v + 5;
      pixels.data[offset + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  ctx.fillStyle = 'rgba(241,244,246,0.90)';
  for (let i = 0; i <= laneCount; i++) {
    const x = (shoulder + i * laneWidth) * scale;
    const edge = i === 0 || i === laneCount;
    const width = (edge ? 0.16 : 0.15) * scale;
    ctx.fillRect(x - width / 2, 0, width, edge ? canvas.height : 4.4 * scale);
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.wrapT = RepeatWrapping;
  map.repeat.y = roadLength / period;
  map.anisotropy = 8;
  return map;
}

export function buildHighway(scene) {
  const map = asphalt();
  const road = new Mesh(new PlaneGeometry(halfWidth * 2, roadLength),
    new MeshStandardMaterial({ map, roughness: 0.91 }));
  road.rotation.x = -Math.PI / 2;
  road.position.z = 412 - roadLength / 2;
  road.receiveShadow = true;
  scene.add(road);

  // One instanced draw for both guardrails, their supports and reflectors.
  const parts = [];
  for (const side of [-1, 1]) {
    const beam = (offset, y, z, w, h, d, color) =>
      parts.push([side * (halfWidth + offset), y, z, w, h, d, color]);
    beam(0.08, 0.14, -32, 0.35, 0.32, 896, 0x676b70);
    beam(0.04, 0.63, -32, 0.13, 0.27, 896, 0x595c61);
    beam(0.02, 0.775, -32, 0.17, 0.035, 896, 0xb9bdc3);
    beam(0.02, 0.51, -32, 0.17, 0.04, 896, 0x858990);
    for (let i = 0; ; i++) {
      const z = 400 + period - i * period / 3;
      if (z <= -475) break;
      beam(0.15, 0.59, z, 0.12, 0.61, 0.16, 0x414549);
      if (i % 3 === 0) {
        beam(0.12, 0.99, z, 0.13, 0.42, 0.1, 0x303337);
        beam(0.12, 1.095, z + 0.055, 0.12, 0.13, 0.016, 0xffffff);
      }
    }
  }
  const rails = new InstancedMesh(new BoxGeometry(),
    new MeshStandardMaterial({ metalness: 0.32, roughness: 0.54 }), parts.length);
  const piece = new Object3D();
  parts.forEach(([x, y, z, w, h, d, color], i) => {
    piece.position.set(x, y, z);
    piece.scale.set(w, h, d);
    piece.updateMatrix();
    rails.setMatrixAt(i, piece.matrix);
    rails.setColorAt(i, new Color(color));
  });
  scene.add(rails);

  const moveRoadside = buildRoadside(scene, halfWidth);
  return (distance, roadside) => {
    const phase = distance % period;
    map.offset.y = phase / period + 0.85;
    rails.position.z = phase;
    moveRoadside(distance, phase, roadside);
  };
}
