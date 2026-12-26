// All targets are evaluated from the file snapshot, never the last slider position.
const multiply = { hint: 'base × m', scale: (base, m) => base * m };
const divide = { hint: 'base ÷ m', scale: (base, m) => base / m };
const heading = {
  hint: 'base ÷ m at speed, blended from oversteer.startKmh to fullKmh',
  scale(base, m, config, kmh) {
    const { startKmh, fullKmh } = config.handling.oversteer;
    const blend = Math.min(1, Math.max(0, (kmh - startKmh) / Math.max(1, fullKmh - startKmh)));
    return base / (1 + (m - 1) * blend);
  },
};
const widening = {
  hint: 'resting FOV + (base − resting FOV) × m',
  scale: (base, m, config) => config.camera.fov + (base - config.camera.fov) * m,
};

export const macros = {
  'Steering snap': {
    'handling.lateralSpeed': multiply,
    'handling.turnInTime': divide,
    'handling.returnTime': divide,
    'handling.lateralAccel': multiply,
  },
  'Stability at speed': {
    'handling.highSpeedFade': multiply,
    'handling.maxHeadingDeg': heading,
  },
  'Acceleration punch': {
    'handling.launchAcceleration': multiply,
    'handling.powerPerTon': multiply,
    'handling.throttleTime': divide,
  },
  'Braking bite': {
    'handling.brakeDeceleration': multiply,
    'handling.brakeTime': divide,
  },
  'Camera distance': {
    'camera.distance': multiply,
    'camera.height': multiply,
  },
  'Speed sensation': {
    'camera.fovAtSpeed': widening,
    'camera.fovExponent': divide,
  },
};

// Only read the speed source while this macro owns the heading limit.
export function speedTarget(feel, base, readSpeed) {
  const m = feel['Stability at speed'];
  if (m == null || m === 1) return;
  return ['handling.maxHeadingDeg', heading.scale(base.handling.maxHeadingDeg, m, base, readSpeed())];
}

export function targets(name, m, base, kmh) {
  return Object.entries(macros[name]).map(([path, rule]) => {
    const [group, key] = path.split('.');
    const value = base[group][key];
    return [path, m === 1 ? value : rule.scale(value, m, base, kmh)];
  });
}
