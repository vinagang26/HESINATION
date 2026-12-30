import {
  ShaderChunk, CylinderGeometry, InstancedMesh, Matrix4, MeshStandardMaterial, Color, Float32BufferAttribute,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rearFadeStart } from './traffic.js';
import { traffic, freeLook } from './config.js';
import { types } from './scatter.js';

// Three shared meshes per silhouette: paint, trim and lamps.
function build(type) {
  const model = traffic.models;
  const { width: w, length: l, height: h, roofEnd } = type;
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
  function wheels(side, z, radius) {
    const wheel = (r, depth) => new CylinderGeometry(r, r, depth, 18).rotateZ(Math.PI / 2).toNonIndexed();
    part(dark, wheel(radius, 0.23), side * (w / 2 - 0.10), radius, z, rubber);
    part(dark, wheel(radius * 0.63, 0.245), side * (w / 2 - 0.10), radius, z, 0x767a80);
  }
  const bus = type === traffic.vehicles.bus;
  const trailer = type === traffic.vehicles.container;
  const heavy = bus || trailer || type === traffic.vehicles.box;
  if (heavy) {
    const cab = trailer ? model.tractorLength : model.cabLength;
    const deck = bus ? model.busFloor : model.deckHeight;
    const nose = -rear + cab;
    const band = h * model.windowBand;
    box(dark, 0, 0.54, 0, w - 0.15, 0.48, l - 0.24, 0.09, rubber);
    if (bus) {
      box(paint, 0, (h + deck) / 2, 0, w, h - deck, l, 0.16);
      box(dark, 0, h * 0.69, 0, w + 0.025, band, l + 0.02, 0.11, glass);
      for (let z = -rear + 1.6; z < rear; z += model.pillarSpacing)
        box(dark, 0, h * 0.69, z, w + 0.04, band, 0.075, 0.01, rubber);
    } else {
      const cabHeight = h * 0.82;
      box(paint, 0, (cabHeight + 0.4) / 2, -rear + cab / 2, w - 0.12, cabHeight - 0.4, cab, 0.16);
      box(dark, 0, cabHeight * 0.7, -rear + cab * 0.39, w - 0.09, 0.78, cab * 0.8, 0.09, glass);
      box(paint, 0, (deck + h) / 2, (nose + rear + model.trailerGap) / 2, w, h - deck, l - cab - model.trailerGap, 0.05);
      // Door seams, locking bars and pressed ribs along the trailer.
      for (const side of [-1, 1]) {
        for (const x of [0.03, 0.34, 0.92])
          box(dark, side * x * w / 2, (deck + h) / 2, rear, 0.04, h - deck, 0.04, 0.01, 0x656a71);
        if (trailer) for (let z = nose + 0.6; z < rear - 0.2; z += model.ribSpacing)
          box(paint, side * w / 2, (deck + h) / 2, z, 0.045, h - deck - 0.15, 0.13, 0.02);
      }
    }
    box(dark, 0, 0.57, rear, w - 0.12, 0.24, 0.08, 0.035, 0x282b30);
    const axles = trailer ? [-rear + 1, nose + 0.3, nose + 1.45, rear - 3.65, rear - 2.5, rear - 1.35]
      : bus ? [-rear + 2.4, rear - 2.6] : [-rear + 1, rear - 1.45];
    for (const side of [-1, 1]) {
      box(leds, side * w * 0.39, 0.59, rear + 0.05, 0.32, 0.13, 0.035, 0.015);
      box(dark, side * w * 0.34, 0.7, -rear, 0.43, 0.13, 0.055, 0.025, 0xd5dae0);
      for (const z of axles) wheels(side, z, model.heavyRadius);
    }
  } else {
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
      for (const z of [-l * 0.31, l * 0.31]) wheels(s, z, model.wheelRadius);
    }
  }
  return [paint, dark, leds].map(parts => mergeGeometries(parts));
}

// One instanced draw for each material of each occupied class. Reuse
// capacity across frames, including when a whole class leaves the view.
export function fleet(scene) {
  const paint = new MeshStandardMaterial({ metalness: 0.56, roughness: 0.29 });
  const trim = new MeshStandardMaterial({ vertexColors: true, metalness: 0.25, roughness: 0.36 });
  const tail = new MeshStandardMaterial({ color: 0x780008, emissive: 0xee0712, emissiveIntensity: 0.8 });
  // Opaque screen-door fade keeps depth, blur and all three instanced
  // materials in sync without sorting or extra transparent draws.
  const rear = { value: 0 }, fade = { value: 0 }, sight = { value: 0 };
  for (const material of [paint, trim, tail]) {
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, { rear, fade, sight });
      shader.vertexShader = 'varying float rearZ;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\n rearZ = instanceMatrix[3].z;');
      // Preserve contrast for distant braking decisions. Fade into the
      // existing fog before the planning horizon without moving either camera.
      const fog = ShaderChunk.fog_fragment.replace('fogFactor );',
        'min(fogFactor, 0.72 + 0.28 * smoothstep(sight, sight + 45.0, vFogDepth)) );');
      shader.fragmentShader = 'varying float rearZ; uniform float rear, fade, sight;\n' +
        shader.fragmentShader.replace('#include <fog_fragment>', fog).replace('#include <clipping_planes_fragment>', `
          #include <clipping_planes_fragment>
          if (rearZ > rear) {
            float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
            if (noise < smoothstep(rear, rear + fade, rearZ)) discard;
          }`);
    };
  }
  const palette = traffic.models.paints.map(hex => new Color(hex));
  const pools = new Map(types.map(type => [type, { shapes: build(type), cars: [], meshes: [] }]));
  const matrix = new Matrix4();
  return (cars, behind = Infinity, retained) => {
    const showRetained = import.meta.env?.PROD ? false : retained;
    // Tactical cameras can sit behind the normal player-relative fade.
    rear.value = showRetained ? Math.max(0, -(cars[0]?.ahead ?? 0)) : rearFadeStart();
    sight.value = traffic.sightMetres;
    fade.value = Math.max(1, freeLook.fadeDistance);
    for (const pool of pools.values()) pool.cars.length = 0;
    for (const car of cars) {
      if ((showRetained || !car.retired) && car.ahead >= -behind) pools.get(car.type).cars.push(car);
    }
    for (const pool of pools.values()) {
      const count = pool.cars.length;
      if (count > (pool.meshes[0]?.instanceMatrix.count ?? 0)) {
        for (const mesh of pool.meshes) {
          scene.remove(mesh);
          mesh.dispose();
        }
        const capacity = 2 ** Math.ceil(Math.log2(count));
        pool.meshes = [paint, trim, tail].map((material, i) => {
          const mesh = new InstancedMesh(pool.shapes[i], material, capacity);
          mesh.castShadow = i === 0;
          scene.add(mesh);
          return mesh;
        });
      }
      for (const mesh of pool.meshes) {
        mesh.count = count;
        mesh.visible = count > 0;
        if (!count) continue;
        for (const [i, car] of pool.cars.entries()) {
          mesh.setMatrixAt(i, matrix.makeTranslation(car.x, 0, -car.ahead));
          if (mesh.material === paint) mesh.setColorAt(i, palette[Math.floor(car.paint * palette.length)]);
        }
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.boundingBox = null;
        mesh.computeBoundingSphere();
      }
    }
  };
}
