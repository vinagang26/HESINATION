import {
  CanvasTexture, Sprite, SpriteMaterial, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial,
} from 'three';
import { handling, traffic } from './config.js';

function classLabels(parent) {
  const materials = new Map(), pool = [];
  function material(type) {
    if (!materials.has(type)) {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 96;
      const ctx = canvas.getContext('2d');
      ctx.font = '600 52px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'white';
      ctx.shadowColor = 'black';
      ctx.shadowBlur = 8;
      ctx.fillText(type.label, 256, 68, 496);
      materials.set(type, new SpriteMaterial({ map: new CanvasTexture(canvas),
        depthWrite: false, fog: false, toneMapped: false }));
    }
    return materials.get(type);
  }
  return (cars, horizon) => {
    let count = 0;
    for (const { type, ahead, x } of cars) {
      if (ahead < 0 || ahead > horizon) continue;
      let label = pool[count++];
      if (!label) {
        label = new Sprite(material(type));
        parent.add(label);
        pool.push(label);
      }
      label.name = type.label;
      label.material = material(type);
      label.visible = true;
      const scale = Math.max(traffic.labelHeight, ahead * traffic.labelScale);
      label.scale.set(scale * 512 / 96, scale, 1);
      label.position.set(x, type.height + traffic.labelHeight + scale / 2, -ahead);
    }
    for (; count < pool.length; count++) pool[count].visible = false;
  };
}

// Each alternative is a separate strip. Never draw a connector from the
// end of one alternative back through traffic to the start of another.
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
  const colors = [0x46ffce, 0xda9fff, 0x67caff].map(c => new Color(c));
  const brake = new Color(0xff892e);
  const capacity = 4096;
  const position = new Float32BufferAttribute(new Float32Array(capacity * 6), 3);
  const color = new Float32BufferAttribute(new Float32Array(capacity * 6), 3);
  const indices = [];
  for (let i = 2; i < capacity * 2; i += 2) indices.push(i - 2, i - 1, i, i, i - 1, i + 1);
  geometry.setIndex(indices);
  geometry.setAttribute('position', position);
  geometry.setAttribute('color', color);
  const labels = typeof document === 'undefined' ? null : classLabels(mesh);
  mesh.update = run => {
    const current = run.forks.find(f => f.end + f.offset > run.distance);
    const horizon = (handling.topSpeedKmh / 3.6 - (current?.flow ?? run.reference)) * traffic.overlaySeconds;
    labels?.(run.cars, horizon);
    let n = 0;
    geometry.clearGroups();
    for (const fork of run.forks) {
      // Draw blue last so the full-throttle line stays visible at a join.
      // It follows the middle crossing on Easy and threads the braking routes elsewhere.
      const paths = [fork.paths[0], fork.paths.at(-1), fork.fast];
      for (const [i, path] of paths.entries()) {
        const first = n;
        for (const p of path.points) {
          const ahead = p.at + fork.offset - run.distance;
          if (ahead < 2.3) continue;
          if (ahead > horizon || n >= capacity * 2) break;
          const tint = p.input.brake ? brake : colors[i];
          const half = 0.095 + 0.0025 * ahead;
          position.setXYZ(n, p.x - half, 0.05, -ahead);
          position.setXYZ(n + 1, p.x + half, 0.05, -ahead);
          color.setXYZ(n++, tint.r, tint.g, tint.b);
          color.setXYZ(n++, tint.r, tint.g, tint.b);
        }
        if (n - first > 2) geometry.addGroup(first * 3, (n - first - 2) * 3, 0);
      }
    }
    geometry.setDrawRange(0, Math.max(0, n - 2) * 3);
    position.needsUpdate = color.needsUpdate = true;
  };
  // Three uses draw groups only when the material is an array.
  mesh.material = [mesh.material];
  return mesh;
}
