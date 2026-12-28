import { traffic } from '../config.js';

// Triangular spatial weights keep a moving pack continuous between samples.
// The road owns the data. No sector ID, police state or suggested route.
export function congestion(cars, metres, tune = traffic.minimap) {
  const radius = Math.max(10, tune.window);
  let count = 0, slow = 0, restriction = 0, last;
  let lanes = 0;
  for (const car of cars) {
    const dz = car.ahead - metres;
    if (dz > radius) break;
    if (dz <= -radius || car.ahead < -radius / 2) continue;
    const weight = 1 - Math.abs(dz) / radius;
    count += weight;
    slow += weight * Math.max(0, Math.min(1, (145 - car.speed * 3.6) / 60));
    if (weight > 0.58) lanes |= 1 << car.lane;
    if (last && car.lane !== last.lane) {
      const gap = car.ahead - last.ahead - (car.type.length + last.type.length) / 2;
      restriction = Math.max(restriction, weight * Math.max(0, Math.min(1, 1 - gap / 18)));
    }
    last = car;
  }
  const remaining = lanes & (lanes - 1);
  const crowded = (remaining & (remaining - 1)) !== 0;
  const density = 100 * count / radius;
  const load = Math.max(0, density - 1.3) * 0.105 + 0.16 * slow / Math.max(1, count)
    + restriction * 0.19 + (crowded ? 0.2 : 0);
  return Math.min(1, load * tune.sensitivity);
}

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) || 0);
function tint(value, palette) {
  const i = value < 0.5 ? 0 : 1;
  const amount = 2 * value - i;
  return 'rgb(' + palette[i].map((a, k) => Math.round(a + (palette[i + 1][k] - a) * amount)).join(',') + ')';
}

export function trafficMap(canvas) {
  const ctx = canvas.getContext('2d');
  const values = new Float32Array(25);
  let previous, time = 0, style;
  return run => {
    const t = traffic.minimap;
    const fresh = previous !== run.cars;
    const dt = run.time - time;
    if (!fresh && dt < 1 / Math.max(1, t.hz) - 1e-8) return;
    previous = run.cars;
    time = run.time;
    const position = [t.size, t.left, t.bottom].join(',');
    if (position !== style) {
      style = position;
      canvas.style.setProperty('--map-size', t.size + 'px');
      canvas.style.setProperty('--map-left', t.left + 'px');
      canvas.style.setProperty('--map-bottom', t.bottom + 'px');
    }
    const alpha = fresh ? 1 : 1 - Math.exp(-dt / Math.max(0.01, t.smoothing));
    const palette = [rgb(t.green), rgb(t.amber), rgb(t.red)];
    const line = ctx.createLinearGradient(0, 224, 0, 10);
    for (let i = 0; i < values.length; i++) {
      const u = i / (values.length - 1);
      const score = congestion(run.cars, u * t.lookahead, t);
      values[i] += (score - values[i]) * alpha;
      line.addColorStop(u, tint(values[i], palette));
    }

    ctx.clearRect(0, 0, 300, 300);
    ctx.beginPath();
    ctx.arc(150, 150, 145, 0, 2 * Math.PI);
    ctx.fillStyle = 'rgba(0,0,0,0.46)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.stroke();
    ctx.save();
    ctx.clip();
    ctx.beginPath();
    ctx.moveTo(150, 300);
    ctx.lineTo(150, 0);
    ctx.lineWidth = 31;
    ctx.stroke();
    ctx.strokeStyle = '#171818';
    ctx.lineWidth = 27;
    ctx.stroke();
    ctx.strokeStyle = line;
    ctx.lineWidth = 19;
    ctx.stroke();
    ctx.restore();
    ctx.beginPath();
    ctx.moveTo(150, 199);
    ctx.lineTo(170, 245);
    ctx.lineTo(150, 237);
    ctx.lineTo(130, 245);
    ctx.closePath();
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#151515';
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.fill();
  };
}
