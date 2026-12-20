import {
  DepthTexture, Group, HalfFloatType, MathUtils, Matrix4, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { laneCount } from './config.js';
import { laneWidth } from './highway.js';

const WORLD = 1;

// Keep the player, driver, wind and guides on the original layer. New road
// and fleet meshes join the world layer even when pools grow during a run.
export function blurWorld(scene, ...cameras) {
  const world = new Group();
  world.addEventListener('childadded', ({ child }) => child.layers.set(WORLD));
  scene.add(world);
  for (const camera of cameras) camera.layers.enable(WORLD);
  scene.traverse(object => {
    if (!object.isLight) return;
    object.layers.enable(WORLD);
    object.shadow?.camera.layers.enable(WORLD);
  });
  return world;
}

const fragmentShader = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D image, depths;
  uniform mat4 clipToWorld, worldToPrevious;
  uniform vec2 resolution, radii, distances, trafficHeights;
  uniform vec3 eye;
  uniform float exposure, maxPixels, trafficHalfWidth, trafficStrength;
  uniform int samples;

  vec3 blur(float depth) {
    vec2 ndc = vUv * 2.0 - 1.0;
    float radius = length(ndc * resolution / resolution.y);
    float edge = smoothstep(radii.x, radii.y, radius);
    if (edge == 0.0 || depth >= 1.0) return texture2D(image, vUv).rgb;

    vec4 world = clipToWorld * vec4(ndc, depth * 2.0 - 1.0, 1.0);
    world /= world.w;
    float nearWeight = 1.0 - smoothstep(distances.x, distances.y, distance(world.xyz, eye));
    vec4 previous = worldToPrevious * world;
    if (nearWeight == 0.0 || previous.w <= 0.0) return texture2D(image, vUv).rgb;

    vec2 velocity = (ndc - previous.xy / previous.w) * 0.5 * resolution;
    float pixels = length(velocity);
    float span = min(maxPixels, pixels * exposure * edge * nearWeight);
    // The road lies at y = 0. Scale after the cap so even the fastest cars stay readable.
    if (world.y > trafficHeights.x && world.y < trafficHeights.y && abs(world.x) <= trafficHalfWidth) {
      span *= trafficStrength;
    }
    if (span < 1.0) return texture2D(image, vUv).rgb;
    // Shift the sampling window inward at the border instead of repeating the last texel.
    vec2 path = velocity / pixels / resolution * span;
    vec2 toEdge = mix(vUv, 1.0 - vUv, step(vec2(0.0), path)) / max(abs(path), vec2(1e-6));
    float start = min(0.5, min(toEdge.x, toEdge.y)) - 1.0;
    // Screen-stable interleaved gradient noise breaks up copies of thin posts.
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    vec2 stepUv = path / float(samples);
    vec2 uv = vUv + path * start + stepUv * jitter;
    vec3 sum = vec3(0.0);
    for (int i = 0; i < samples; ++i) {
      sum += texture2D(image, uv).rgb;
      uv += stepUv;
    }
    return sum / float(samples);
  }

  void main() {
    float depth = texture2D(depths, vUv).x;
    gl_FragDepth = depth;
    gl_FragColor = vec4(blur(depth), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function createPass(samples) {
  const target = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType, samples, depthTexture: new DepthTexture(1, 1),
  });
  const uniforms = {
    image: { value: target.texture }, depths: { value: target.depthTexture },
    clipToWorld: { value: new Matrix4() }, worldToPrevious: { value: new Matrix4() },
    eye: { value: new Vector3() }, resolution: { value: new Vector2() },
    radii: { value: new Vector2() }, distances: { value: new Vector2() },
    trafficHeights: { value: new Vector2() }, trafficHalfWidth: { value: 0 }, trafficStrength: { value: 0 },
    exposure: { value: 0 }, maxPixels: { value: 0 }, samples: { value: 0 },
  };
  const quad = new FullScreenQuad(new ShaderMaterial({
    uniforms, fragmentShader,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
  }));
  return { target, quad, uniforms };
}

export class MotionBlur {
  previous = new Matrix4();
  shift = new Matrix4();
  elapsed = 0;
  strength = 0;
  throttle = 0;

  reset() {
    this.previousDistance = undefined;
    this.elapsed = this.strength = this.throttle = 0;
  }

  disable() {
    this.reset();
    if (!this.pass) return;
    this.pass.target.dispose();
    this.pass.quad.material.dispose();
    this.pass.quad.dispose();
    this.pass = undefined;
  }

  // Integrate at the physics rate, even when the frame cap skips a render.
  update(dt, drive, tune) {
    this.elapsed += dt;
    const speed = MathUtils.smoothstep(drive.speed, tune.startKmh / 3.6, tune.fullKmh / 3.6);
    this.throttle = MathUtils.damp(this.throttle, drive.throttle, 1 / tune.throttleTime, dt);
    const boost = Math.max(0, drive.throttle - this.throttle) * tune.throttleBoost;
    this.strength = speed === 0 ? 0
      : MathUtils.damp(this.strength, speed * (1 + boost), 1 / tune.speedTime, dt);
  }

  render(renderer, scene, camera, distance, tune, percent, inside, boost = 1) {
    if (!percent) {
      this.disable();
      renderer.render(scene, camera);
      return;
    }
    if (this.previousDistance === undefined || this.strength === 0) {
      renderer.render(scene, camera);
    } else {
      const { target, quad, uniforms: u } = this.pass ??= createPass(tune.antialiasSamples);
      const size = renderer.getDrawingBufferSize(u.resolution.value);
      target.setSize(size.x, size.y);
      const amount = percent / 100 * boost;
      const view = inside ? tune.cockpit : tune.chase;

      u.maxPixels.value = size.y * tune.maxHeight * Math.min(1, amount);
      u.samples.value = tune.samples;
      u.radii.value.set(tune.sharpRadius, tune.edgeRadius);
      u.distances.value.set(tune.nearMetres, tune.farMetres);
      // Measure from the outer lane lines, leaving the rails beyond the mask.
      u.trafficHalfWidth.value = laneCount * laneWidth / 2 + tune.trafficMargin;
      u.trafficHeights.value.set(tune.trafficMinHeight, tune.trafficMaxHeight);
      u.trafficStrength.value = tune.trafficStrength;

      const background = scene.background;
      const mask = camera.layers.mask;
      const { autoClear, info, shadowMap } = renderer;
      const { autoReset } = info;
      const { autoUpdate } = shadowMap;
      try {
        camera.layers.set(WORLD);
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
      } finally {
        renderer.setRenderTarget(null);
        camera.layers.mask = mask;
      }

      // The road scrolls toward +Z. Undo that travel in metres, independent
      // of the repeating road texture, before projecting into the last frame.
      // Above the physics rate, duplicate frames reuse the last motion.
      if (this.elapsed > 0) {
        this.shift.makeTranslation(0, 0, this.previousDistance - distance);
        u.worldToPrevious.value.multiplyMatrices(this.previous, this.shift);
        u.exposure.value = view * amount * this.strength / (this.elapsed * tune.referenceFps);
      }
      u.clipToWorld.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
      u.eye.value.setFromMatrixPosition(camera.matrixWorld);

      // Carry world depth to the canvas so the sharp player still occludes
      // correctly. Count every draw in F, but only render the shadows once.
      try {
        info.autoReset = false;
        quad.render(renderer);
        camera.layers.set(0);
        scene.background = null;
        renderer.autoClear = shadowMap.autoUpdate = false;
        renderer.render(scene, camera);
      } finally {
        renderer.autoClear = autoClear;
        shadowMap.autoUpdate = autoUpdate;
        info.autoReset = autoReset;
        camera.layers.mask = mask;
        scene.background = background;
      }
    }
    this.previous.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.previousDistance = distance;
    this.elapsed = 0;
  }
}
