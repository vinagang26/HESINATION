import { MathUtils, PerspectiveCamera, Vector4 } from 'three';
import { cockpit, freeLook } from '../config.js';

export class RearView {
  constructor(plateAnchor) {
    // The near plane clears the bumper lip just beyond the plate.
    this.camera = new PerspectiveCamera(freeLook.plateFov, 1, 0.1, cockpit.far);
    this.camera.rotation.y = Math.PI;
    plateAnchor.add(this.camera);
    this.viewport = new Vector4();
    this.scissor = new Vector4();
  }

  pose(aspect, mirror = false) {
    const cam = this.camera;
    cam.fov = MathUtils.clamp(mirror ? freeLook.mirrorFov : freeLook.plateFov, 1, 175);
    cam.aspect = aspect;
    cam.far = cockpit.far;
    cam.updateProjectionMatrix();
    return cam;
  }

  // Reuse a small corner of the drawing buffer before the main pass clears
  // it. Copy just that region to the masked HUD canvas, with no GPU readPixels.
  drawMirror(renderer, scene, canvas) {
    const source = renderer.domElement;
    const scale = Math.min(1, source.width / canvas.width, source.height / canvas.height);
    const w = Math.floor(canvas.width * scale), h = Math.floor(canvas.height * scale);
    if (!w || !h) return;
    const ratio = renderer.getPixelRatio();
    renderer.getViewport(this.viewport);
    renderer.getScissor(this.scissor);
    const scissorTest = renderer.getScissorTest();
    const shadows = renderer.shadowMap.autoUpdate;
    try {
      renderer.shadowMap.autoUpdate = false;
      renderer.setViewport(0, 0, w / ratio, h / ratio);
      renderer.setScissor(0, 0, w / ratio, h / ratio);
      renderer.setScissorTest(true);
      renderer.render(scene, this.pose(w / h, true));
      canvas.getContext('2d').drawImage(source, 0, source.height - h, w, h,
        0, 0, canvas.width, canvas.height);
    } finally {
      renderer.setScissorTest(scissorTest);
      renderer.setScissor(this.scissor);
      renderer.setViewport(this.viewport);
      renderer.shadowMap.autoUpdate = shadows;
    }
  }
}
