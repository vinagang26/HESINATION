import {
  BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial,
} from 'three';
import { handling, traffic } from './config.js';

// Draw the exact replay samples as a road-space ribbon. The diagnostic
// stays visible through foreground cars, including on the frozen frame.
export function pathOverlay(scene) {
  const geometry = new BufferGeometry();
  const mesh = new Mesh(geometry, new MeshBasicMaterial({
    side: DoubleSide, vertexColors: true, transparent: true, opacity: 0.88,
    depthWrite: false, depthTest: false, toneMapped: false, fog: false,
  }));
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = 100;
  scene.add(mesh);
  const go = new Color(0x46ffce), brake = new Color(0xff892e);
  const capacity = 1024;
  const position = new Float32BufferAttribute(new Float32Array(capacity * 6), 3);
  const color = new Float32BufferAttribute(new Float32Array(capacity * 6), 3);
  const triangles = [];
  for (let i = 2; i < capacity * 2; i += 2) triangles.push(i - 2, i - 1, i, i, i - 1, i + 1);
  geometry.setIndex(triangles);
  geometry.setAttribute('position', position);
  geometry.setAttribute('color', color);
  mesh.update = run => {
    const horizon = (handling.topSpeedKmh - traffic.cruiseKmh) / 3.6 * 2.2;
    let n = 0;
    for (const p of run.path?.points ?? []) {
      const ahead = p.at - run.distance;
      if (ahead < 2.3) continue;
      if (ahead > horizon || n >= capacity * 2) break;
      const tint = p.input.brake ? brake : go;
      const half = 0.095 + 0.0025 * ahead;
      position.setXYZ(n, p.x - half, 0.05, -ahead);
      position.setXYZ(n + 1, p.x + half, 0.05, -ahead);
      color.setXYZ(n++, tint.r, tint.g, tint.b);
      color.setXYZ(n++, tint.r, tint.g, tint.b);
    }
    geometry.setDrawRange(0, Math.max(0, n - 2) * 3);
    position.needsUpdate = color.needsUpdate = true;
  };
  return mesh;
}
