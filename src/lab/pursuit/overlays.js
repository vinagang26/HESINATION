import {
  BufferGeometry, Float32BufferAttribute, Group, Line, LineBasicMaterial,
  LineDashedMaterial, Mesh, MeshBasicMaterial, RingGeometry, PlaneGeometry,
} from 'three';

export const OVERLAY_ITEMS = [
  { id: 'policeHistory', label: 'Police path' },
  { id: 'playerHistory', label: 'Player path' },
  { id: 'policeTarget', label: 'Target' },
  { id: 'predictedPlayer', label: 'Predicted player' },
  { id: 'intendedLine', label: 'Intended line' },
  { id: 'civilianObstacles', label: 'Tracked civilians' },
  { id: 'observableInfo', label: 'Sightline' },
  { id: 'commitmentState', label: 'Commitment' },
  { id: 'correctionEvents', label: 'Corrections' },
];

export const DEFAULT_OVERLAYS = Object.fromEntries(OVERLAY_ITEMS.map(i => [i.id, true]));

const MAX_TRAIL = 240;

function makeLine(maxPoints, color, dashed = false, opacity = 0.9) {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(new Float32Array(maxPoints * 3), 3));
  geo.setDrawRange(0, 0);
  const mat = dashed
    ? new LineDashedMaterial({ color, dashSize: 1.0, gapSize: 0.7, transparent: true, opacity, depthTest: false, toneMapped: false, fog: false })
    : new LineBasicMaterial({ color, transparent: true, opacity, depthTest: false, toneMapped: false, fog: false });
  const line = new Line(geo, mat);
  line.frustumCulled = false;
  line.renderOrder = 120;
  return line;
}

function makeMarker(radius, color, opacity = 0.9) {
  const geo = new RingGeometry(radius * 0.72, radius, 24);
  geo.rotateX(-Math.PI / 2);
  const mat = new MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, toneMapped: false, fog: false });
  const mesh = new Mesh(geo, mat);
  mesh.renderOrder = 121;
  return mesh;
}

function makeFlatBar(width, length, color, opacity = 0.8) {
  const geo = new PlaneGeometry(width, length);
  geo.rotateX(-Math.PI / 2);
  const mat = new MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, toneMapped: false, fog: false });
  const mesh = new Mesh(geo, mat);
  mesh.renderOrder = 119;
  return mesh;
}

export class PursuitOverlays {
  constructor(scene) {
    this.group = new Group();
    this.group.visible = false;
    scene.add(this.group);
    this.flags = { ...DEFAULT_OVERLAYS };

    // Solid = actual path / observation; dashed = estimate / future projection.
    this.playerTrail = makeLine(MAX_TRAIL, 0xffffff, false, 0.85);
    this.policeTrail = makeLine(MAX_TRAIL, 0x7fd8ff, false, 0.85);
    this.playerRing = makeMarker(1, 0xffffff);
    this.policeRing = makeMarker(1, 0x7fd8ff);
    this.intendedLine = makeLine(2, 0xffd166, true, 0.9);
    this.predictedLine = makeLine(2, 0xffe66d, true, 0.85);
    this.sightLine = makeLine(2, 0xffffff, false, 0.55);

    this.targetMarker = makeMarker(1.3, 0xff9f43, 0.95);
    this.predictedMarker = makeMarker(1.15, 0xffe66d, 0.85);
    this.commitBarBg = makeFlatBar(3.2, 0.4, 0xffffff, 0.2);
    this.commitBarFill = makeFlatBar(3.2, 0.4, 0x7fd8ff, 0.9);
    this.eventRing = makeMarker(2.6, 0xff5a5f, 0.9);

    this.civMarkers = [];
    for (let i = 0; i < 24; i++) {
      const m = makeMarker(1.6, 0xffb703, 0.55);
      m.visible = false;
      this.civMarkers.push(m);
      this.group.add(m);
    }

    this.group.add(
      this.playerTrail, this.policeTrail, this.intendedLine, this.predictedLine,
      this.playerRing, this.policeRing,
      this.sightLine, this.targetMarker, this.predictedMarker,
      this.commitBarBg, this.commitBarFill, this.eventRing,
    );
  }

  setFlags(next) {
    Object.assign(this.flags, next);
  }

  setAll(enabled) {
    for (const item of OVERLAY_ITEMS) this.flags[item.id] = enabled;
  }

  setVisible(v) {
    this.group.visible = Boolean(v);
  }

  // Updates geometry purely from recorded frames and current state (never reads hidden AI state back).
  update(frames, cursorIndex, currentFrame, tactical = false) {
    if (!this.group.visible || !currentFrame) return;
    const f = this.flags;
    const pDist = currentFrame.player.distance;
    const startIdx = Math.max(0, cursorIndex - MAX_TRAIL + 1);

    // 1. Actual player trajectory history
    this.playerTrail.visible = f.playerHistory;
    if (f.playerHistory) {
      const pos = this.playerTrail.geometry.attributes.position.array;
      let n = 0;
      for (let i = startIdx; i <= cursorIndex && n < MAX_TRAIL; i++) {
        const fr = frames[i];
        pos[n * 3] = fr.player.x;
        pos[n * 3 + 1] = 0.08;
        pos[n * 3 + 2] = pDist - fr.player.distance;
        n++;
      }
      this.playerTrail.geometry.setDrawRange(0, n);
      this.playerTrail.geometry.attributes.position.needsUpdate = true;
    }

    // 2. Actual police trajectory history
    this.policeTrail.visible = f.policeHistory;
    if (f.policeHistory) {
      const pos = this.policeTrail.geometry.attributes.position.array;
      let n = 0;
      for (let i = startIdx; i <= cursorIndex && n < MAX_TRAIL; i++) {
        const fr = frames[i];
        pos[n * 3] = fr.cop.x;
        pos[n * 3 + 1] = 0.09;
        pos[n * 3 + 2] = pDist - fr.cop.distance;
        n++;
      }
      this.policeTrail.geometry.setDrawRange(0, n);
      this.policeTrail.geometry.attributes.position.needsUpdate = true;
    }

    const cz = currentFrame.cop.z;
    const cx = currentFrame.cop.x;
    const o = currentFrame.officer;
    const trace = o.trace;

    // At several hundred metres the cars project to just a few pixels.
    // Mark the path endpoints without scaling either physical vehicle.
    const distant = tactical && Math.abs(cz) >= 120;
    this.playerRing.visible = distant && f.playerHistory;
    this.policeRing.visible = distant && f.policeHistory;
    if (distant) {
      this.playerRing.position.set(currentFrame.player.x, 0.1, 0);
      this.policeRing.position.set(cx, 0.1, cz);
      this.playerRing.scale.setScalar(Math.abs(cz) * 0.025);
      this.policeRing.scale.copy(this.playerRing.scale);
    }

    // 3. Officer's selected target marker
    this.targetMarker.visible = f.policeTarget;
    if (f.policeTarget) {
      const tz = Math.min(cz - 14, -2);
      this.targetMarker.position.set(o.target, 0.11, tz);
    }

    // 4. Intended police driving line (future projection, dashed)
    this.intendedLine.visible = f.intendedLine;
    if (f.intendedLine) {
      const pos = this.intendedLine.geometry.attributes.position.array;
      const tz = Math.min(cz - 14, -2);
      pos[0] = cx; pos[1] = 0.12; pos[2] = cz;
      pos[3] = o.target; pos[4] = 0.12; pos[5] = tz;
      this.intendedLine.geometry.setDrawRange(0, 2);
      this.intendedLine.geometry.attributes.position.needsUpdate = true;
      this.intendedLine.computeLineDistances();
    }

    // 5. Predicted player movement / aim (estimate, dashed yellow)
    const pred = trace?.player;
    this.predictedMarker.visible = f.predictedPlayer && Boolean(pred);
    this.predictedLine.visible = f.predictedPlayer && Boolean(pred);
    if (f.predictedPlayer && pred) {
      const pz = pDist - pred.distance;
      this.predictedMarker.position.set(pred.aim, 0.14, pz - 4);
      const pos = this.predictedLine.geometry.attributes.position.array;
      pos[0] = pred.x; pos[1] = 0.14; pos[2] = pz;
      pos[3] = pred.aim; pos[4] = 0.14; pos[5] = pz - 4;
      this.predictedLine.geometry.setDrawRange(0, 2);
      this.predictedLine.geometry.attributes.position.needsUpdate = true;
      this.predictedLine.computeLineDistances();
    }

    // 6. Officer sightline (actual observation status)
    this.sightLine.visible = f.observableInfo;
    if (f.observableInfo) {
      const pos = this.sightLine.geometry.attributes.position.array;
      pos[0] = cx; pos[1] = 1.25; pos[2] = cz;
      pos[3] = currentFrame.player.x; pos[4] = 1.1; pos[5] = 0;
      this.sightLine.geometry.setDrawRange(0, 2);
      this.sightLine.geometry.attributes.position.needsUpdate = true;
      this.sightLine.material.opacity = o.playerVisible ? 0.65 : 0.18;
      this.sightLine.material.color.setHex(o.playerVisible ? 0xffffff : 0xff6b6b);
    }

    // 7. Commitment state bar floating behind cruiser
    const commitRem = Math.max(0, o.until - currentFrame.time);
    this.commitBarBg.visible = f.commitmentState && commitRem > 0.005;
    this.commitBarFill.visible = f.commitmentState && commitRem > 0.005;
    if (this.commitBarFill.visible) {
      const frac = Math.min(1, commitRem / 0.8);
      this.commitBarBg.position.set(cx, 0.16, cz + 3.4);
      this.commitBarFill.scale.set(Math.max(0.02, frac), 1, 1);
      this.commitBarFill.position.set(cx - (1 - frac) * 1.6, 0.17, cz + 3.4);
    }

    // 8. Relevant civilian obstacles tracked by the officer
    let civIdx = 0;
    if (f.civilianObstacles && trace?.traffic?.length) {
      for (const v of trace.traffic) {
        if (civIdx >= this.civMarkers.length) break;
        const m = this.civMarkers[civIdx++];
        m.visible = true;
        m.position.set(v.x, 0.1, pDist - v.distance);
        const s = Math.max(1.2, v.length * 0.25);
        m.scale.set(v.width * 0.55, 1, s);
      }
    }
    for (; civIdx < this.civMarkers.length; civIdx++) this.civMarkers[civIdx].visible = false;

    // 9. Correction / recovery / emergency event pulse ring
    const recentTurn = o.lastTurn && currentFrame.time - o.lastTurn.time < 0.5 && o.lastTurn.correcting;
    const showEvent = f.correctionEvents && (recentTurn || o.recovering || o.emergency);
    this.eventRing.visible = showEvent;
    if (showEvent) {
      this.eventRing.position.set(cx, 0.18, cz);
      const color = o.emergency ? 0xff4d4d : o.recovering ? 0xff9f43 : 0x67caff;
      this.eventRing.material.color.setHex(color);
    }
  }

  dispose() {
    this.group.parent?.remove(this.group);
  }
}
