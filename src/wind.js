import {
  BufferGeometry, DoubleSide, Float32BufferAttribute, MathUtils,
  Mesh, MeshBasicMaterial, Quaternion, Vector3,
} from 'three';

// One camera-space mesh. Each streak is tapered and fades along its length.
export class Wind {
  constructor(camera, tune) {
    this.tune = tune;
    this.camera = camera;
    this.origin = new Vector3();
    this.inverse = new Quaternion();
    this.mesh = new Mesh(new BufferGeometry(), new MeshBasicMaterial({
      transparent: true, vertexColors: true, side: DoubleSide,
      depthTest: false, depthWrite: false, toneMapped: false, fog: false,
    }));
    this.mesh.material.forceSinglePass = true;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = Infinity;
    camera.add(this.mesh);
    this.configure();
  }

  configure() {
    const { count, color } = this.tune;
    this.mesh.material.color.setHex(color);
    if (count === this.tracks?.length) return;
    this.tracks = Array.from({ length: count }, (_, i) => ({
      side: i % 2 ? 1 : -1,
      slope: Math.random() * 2 - 1,
      offset: Math.random(),
    }));
    this.mesh.geometry.dispose();
    const geometry = this.mesh.geometry = new BufferGeometry();
    const indices = [], colors = [];
    for (let i = 0; i < count; i++) {
      const j = 3 * i;
      indices.push(j, j + 1, j + 2);
      colors.push(1, 1, 1, 0,  1, 1, 1, 1,  1, 1, 1, 1);
    }
    geometry.setIndex(indices);
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 4));
    this.positions = new Float32BufferAttribute(count * 9, 3);
    geometry.setAttribute('position', this.positions);
  }

  update(distance, strength) {
    const { mesh, tune: t, camera, positions, origin } = this;
    mesh.visible = strength > 0 && t.opacity > 0;
    if (!mesh.visible) return;
    mesh.material.opacity = t.opacity * strength;

    // Project the road direction into the camera so streaks follow the horizon
    // through changes of FOV, pan and bank. Recycle beyond the screen edges.
    origin.set(0, 0, -1).applyQuaternion(this.inverse.copy(camera.quaternion).invert());
    origin.divideScalar(-origin.z);
    const h = Math.tan(MathUtils.degToRad(camera.fov / 2));
    const w = h * camera.aspect;
    for (let i = 0; i < this.tracks.length; i++) {
      const track = this.tracks[i];
      const phase = (distance / t.cycleMetres + track.offset) % 1;
      const r = MathUtils.lerp(t.innerEdge, t.outerEdge, phase * phase);
      const length = t.length * 2 * phase;
      const halfWidth = t.width * h * phase;
      const x = track.side * w;
      const y = track.slope * t.spread * h;
      positions.setXYZ(i * 3, origin.x + x * (r - length), origin.y + y * (r - length), -1);
      positions.setXYZ(i * 3 + 1, origin.x + x * r, origin.y + y * r - halfWidth, -1);
      positions.setXYZ(i * 3 + 2, origin.x + x * r, origin.y + y * r + halfWidth, -1);
    }
    positions.needsUpdate = true;
  }
}
