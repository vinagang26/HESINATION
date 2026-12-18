import { Box3, MathUtils, Ray, Vector3 } from 'three';

// Work in metres about the actual shaft, with +Z toward the driver.
// The upper centre stripe gives a clean cross-section of the leather.
export function measureRim(wheel, frame) {
  const { position } = wheel.geometry.attributes;
  const inverse = frame.clone().invert();
  const points = Array.from({ length: position.count }, (_, i) =>
    new Vector3().fromBufferAttribute(position, i).sub(wheel.pivot).applyQuaternion(inverse));
  const indices = wheel.geometry.index.array;
  const bounds = new Box3().setFromPoints(points);
  const centre = bounds.getCenter(new Vector3());
  // Mesh 27 triangles 40869–40964, relative to the split starting at 38672.
  const stripe = new Box3();
  for (let i = (40869 - 38672) * 3; i < (40965 - 38672) * 3; i++) {
    stripe.expandByPoint(points[indices[i]]);
  }
  const tubeRadius = (stripe.max.z - stripe.min.z) / 2;

  // Average the mid-depth of the outside band in equal angular sectors.
  // Excluding the inner half keeps the paddles and spokes out of the fit.
  const samples = Array.from({ length: 24 }, () => new Box3());
  const radiusAt = p => Math.hypot(p.x - centre.x, p.y - centre.y);
  const radius = (bounds.max.x - bounds.min.x + bounds.max.y - bounds.min.y) / 4 - tubeRadius;
  for (const p of points) {
    if (radiusAt(p) < radius) continue;
    const angle = Math.atan2(p.y - centre.y, p.x - centre.x);
    const sector = Math.floor((angle / (2 * Math.PI) + 0.5) * samples.length) % samples.length;
    samples[sector].expandByPoint(p);
  }
  const ring = samples.map(box => box.getCenter(new Vector3()));
  centre.z = ring.reduce((sum, p) => sum + p.z, 0) / ring.length;
  const normal = new Vector3();
  ring.forEach((p, i) => normal.add(new Vector3().crossVectors(p, ring[(i + 1) % ring.length])));
  normal.normalize();
  const right = new Vector3(1, 0, 0).projectOnPlane(normal).normalize();
  const up = normal.clone().cross(right);

  function cast(origin, direction) {
    const ray = new Ray(origin, direction);
    const hit = new Vector3();
    let distance = Infinity;
    for (let i = 0; i < indices.length; i += 3) {
      if (ray.intersectTriangle(points[indices[i]], points[indices[i + 1]], points[indices[i + 2]], false, hit)) {
        distance = Math.min(distance, hit.distanceTo(origin));
      }
    }
    if (!Number.isFinite(distance)) throw new Error('Grip ray missed the AMG rim');
    return ray.at(distance, hit);
  }

  function contact(degrees, offset, wrap) {
    const angle = MathUtils.degToRad(degrees);
    const radial = right.clone().multiplyScalar(Math.sin(angle)).addScaledVector(up, Math.cos(angle));
    const outside = centre.clone().addScaledVector(radial, radius * 2);
    const inward = radial.clone().negate();
    // Use the local outer edge so the tube follows the wheel's flat bottom.
    const middle = cast(outside, inward).addScaledVector(radial, -tubeRadius);
    const pad = cast(outside.addScaledVector(normal, offset), inward);
    // Roll the contact around the same tangent as the hand, then cast back
    // onto the leather to account for the non-circular grips.
    const tangent = radial.clone().cross(normal);
    const out = pad.sub(middle).normalize().applyAxisAngle(tangent, wrap);
    const origin = middle.addScaledVector(out, tubeRadius * 2);
    const delta = cast(origin, out.negate()).sub(centre);
    return { radius: delta.dot(radial), depth: delta.dot(normal) };
  }
  return { centre, normal, radius, tubeRadius, right, up, contact };
}
