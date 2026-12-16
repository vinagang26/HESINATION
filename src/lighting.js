import {
  ACESFilmicToneMapping, DataTexture, DataUtils, DirectionalLight,
  EquirectangularReflectionMapping, FogExp2, HalfFloatType, PCFShadowMap,
  RGBAFormat, WebGLRenderer,
} from 'three';
import { halfWidth } from './highway.js';

// Generate a linear, half-float HDR panorama once. The sky and long bright
// strips to either side give the paint distinct highlights as the car yaws.
function highwayHDRI(skyOnly = false) {
  const width = skyOnly ? 512 : 1024, height = width / 2;
  const data = new Uint16Array(width * height * 4);
  const half = DataUtils.toHalfFloat;
  for (let y = 0; y < height; y++) {
    const lat = ((y + 0.5) / height - 0.5) * Math.PI;
    for (let x = 0; x < width; x++) {
      const lon = ((x + 0.5) / width - 0.5) * Math.PI * 2;
      const side = Math.abs(Math.cos(lon));
      let light = 0.026;
      if (skyOnly) {
        // Match the horizon to the road fog after ACES. Keep the bright
        // reflection sources out of the camera background.
        light = 0.044 + 0.356 * Math.exp(-Math.abs(lat) * 5.8);
      } else if (lat >= 0) {
        light = 0.065 + 0.41 * Math.exp(-lat * 5.6);
        light += 0.19 * Math.exp(-lat * 9) * Math.cos(lon + 0.8);
        if (side > 0.76 && lat > 0.23 && lat < 0.31) light += 5.2;
        if (Math.sin(lon) > 0.55 && lat > 0.51 && lat < 0.68) light += 3.8;
        if (lat > 1.28) light += 1.5;
      } else if (lat > -0.06 && side > 0.55) light = 0.23;
      const i = (y * width + x) * 4;
      data[i] = half(light * 0.9);
      data[i + 1] = half(light * 0.97);
      data[i + 2] = half(light * 1.06);
      data[i + 3] = half(1);
    }
  }
  const texture = new DataTexture(data, width, height, RGBAFormat, HalfFloatType);
  texture.mapping = EquirectangularReflectionMapping;
  texture.needsUpdate = true;
  return texture;
}

export function setupLighting(scene, canvas) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.88;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  scene.environment = highwayHDRI();
  scene.background = highwayHDRI(true);
  scene.fog = new FogExp2(0xa8aeb3, 0.0068);

  const sun = new DirectionalLight(0xfffbf5, 2.3);
  sun.position.set(-2.8, 10, -1.8);
  sun.castShadow = true;
  const extent = halfWidth + 4;
  Object.assign(sun.shadow.camera, {
    left: -extent, right: extent, top: extent, bottom: -extent, near: 0.1, far: 30,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.012;
  sun.shadow.bias = -0.0002;
  sun.shadow.radius = 5;
  scene.add(sun);
  return renderer;
}
