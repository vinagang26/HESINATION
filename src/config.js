export const handling = {
  // Straight-line performance. Times are in seconds, where smaller = quicker.
  topSpeedKmh: 325,
  // Keep the original drag, steering and sensory response through 200 km/h.
  referenceKmh: 285,
  boostStartKmh: 200,
  limiterPull: 0.5,        // m/s² still available when the limiter engages
  launchAcceleration: 9.4,  // m/s² of launch thrust
  powerPerTon: 298,         // kW/t at the wheels. Affects high-speed pull.
  rollingResistance: 0.38,  // m/s², plus aerodynamic drag at the reference tune
  engineBraking: 0.65,      // extra m/s² when off the throttle
  brakeDeceleration: 10.6,  // m/s² in addition to drag
  throttleTime: 0.09,
  liftTime: 0.035,          // response when you release W
  brakeTime: 0.055,

  gearbox: {
    // Effective gear ratios expressed as road speed at redline, first to seventh.
    redlineKmh: [66, 105, 146, 186, 225, 265, 353],
    idleRpm: 900,
    redlineRpm: 7200,
    upshift: 0.965,       // fraction of current gear's redline
    downshift: 0.78,      // fraction of lower gear's redline
    fullPull: 0.92,       // fraction of redline for full manual thrust
    shiftTime: 0.18,      // manual clutch open, seconds
    grindDelay: 0.30,     // extra time per premature shift
    blipRpm: 650,         // downshift rev match overshoot
    kickTime: 0.105,      // taper out the extra thrust after engagement
    kickPull: 0.32,       // fraction of on-throttle thrust
    limiterPeriod: 0.10,  // shortest interval between ignition cuts
    limiterCut: 0.033,    // seconds without ignition at redline
  },

  // Steering. Raise lateralSpeed for quicker lane changes.
  lateralSpeed: 6.5,       // m/s before speed-dependent limits
  highSpeedFade: 0.20,     // fraction of lateral speed removed at top speed (0–1)
  maxHeadingDeg: 18,       // low-speed limit on how far the car can turn
  turnInTime: 0.12,        // seconds for steering input to build
  returnTime: 0.065,       // seconds to unwind on release or reversal
  lateralTime: 0.075,         // seconds of lag between steering and lateral motion
  lateralAccel: 19,        // m/s² limit on changes of lateral speed
  edgeCushion: 1.45,       // metres to ease off before a guardrail

  oversteer: {
    startKmh: 150,
    fullKmh: 260,
    breakaway: 0.86,      // smoothed steering demand, keeping taps below onset
    buildTime: 0.15,
    settleTime: 0.44,     // seconds to shed slip on release
    catchTime: 0.065,     // faster recovery with opposite lock
    yawDeg: 13,
    drift: 0.55,          // extra sideways demand as a fraction of lateral speed
  },

  // Visible steering and suspension travel.
  wheelLockDeg: 27,        // maximum front-wheel angle at rest
  rollDeg: 2.15,            // maximum body lean to either side
  pitchDeg: 1.4,          // nose lift or dive under acceleration or braking
  suspensionTime: 0.11,   // seconds for the body to settle toward its new angle
};

// Save this file with the dev server running to tune the current drive in place.
// All distances are metres. All response times are seconds (smaller = snappier).
export const camera = {
  far: 650,             // far clipping plane in metres
  distance: 6.25,        // behind the centre of the car
  height: 2.14,          // above the road
  tiltDeg: 8.3,          // positive looks down
  fov: 55,               // vertical field of view, in degrees
  fovAtSpeed: 78,        // at top speed
  pullBack: 0.22,        // extra distance at top speed
  rise: 0.14,            // extra height at top speed
  speedTime: 0.35,       // smooths changes in FOV, distance and height
  followTime: 0.11,      // lateral camera lag when steering
  aimTime: 0.16,         // smoothing for pan and bank
  panDeg: 1.55,          // look into a lane change
  bankDeg: 0.42,         // camera roll during a lane change

  // Longitudinal camera motion. Positive distances are magnitudes.
  throttleBack: 0.32,    // extra metres behind the car at full throttle
  brakeIn: 0.40,         // metres closer when braking
  surgeTime: 0.17,       // response time of the camera mount
  brakeFov: 4.2,         // degrees removed under full braking
  brakeFadeKmh: 38,      // ease brake effects out below this speed
  kickFov: 9,            // peak extra degrees on hard acceleration
  kickStart: 3.5,        // acceleration in m/s² where the kick begins
  kickFull: 8,           // m/s² for full effect
  kickAttack: 0.065,     // seconds to open up
  kickDecay: 0.58,       // seconds to settle back toward speed-based FOV
  passGap: 0.30,         // kick below this side clearance in metres
  passKick: 1.25,        // vertical impulse in multiples of wind.shake
  passResponse: { quietKmh: 20, fullKmh: 180, quietLevel: 0.015, farLevel: 0.38, maxGap: 1 },
  passDecay: 0.055,      // seconds to settle after a close pass
};

export const wind = {
  startKmh: 180,         // streaks and shake fade in above this speed
  shake: 0.014,          // peak camera offset in metres at top speed
  shakeHz: 11,
  // A pair of overlaid waves per axis. Set shake to 0 to disable both.
  shakeX: [0.61, 1, 1.73],  // first wave weight, frequency ratios
  shakeY: [0.73, 1.27, 2.11],
  count: 36,             // peripheral streaks, 0 disables
  opacity: 0.16,         // peak brightness at top speed
  color: 0xe2efff,
  width: 0.0015,         // fraction of screen height
  length: 0.115,         // fraction of screen width
  innerEdge: 0.40,       // 0 = vanishing point, 1 = edge of screen
  outerEdge: 1.28,       // recycle when the tail is off screen
  cycleMetres: 20,       // distance for one streak to cross the periphery
  spread: 0.86,          // vertical spread as fraction of screen height
};

const swishes = (...ids) => ids.map(id => `/audio/swishes/swish-${id}.wav`);

export const sound = {
  master: 0.48,          // linear gain for the whole mix
  softKnee: 0.80,        // round off combined peaks above this amplitude
  ceiling: 0.96,         // leave output headroom even with all voices on one side
  fadeTime: 0.018,       // seconds for mute and unmute
  levelTime: 0.045,      // smooths volume and tone changes
  noiseSeconds: 4,       // length of the stereo air loop

  passBy: {
    // Replace any list with e.g. ['/audio/car.wav']. Peaks are measured on load.
    soft: { files: swishes(2, 4, 5, 6, 8), level: 0.68 },
    mid:  { files: swishes(1, 3, 7, 9), level: 0.86 },
    rip:  { files: swishes(10, 11, 12, 13), level: 1 },
    maxGap: 0.50,        // trigger strictly below this clearance in metres
    mergeSeconds: 0.60,  // time between same-side centre crossings
    cooldown: 0.25,      // seconds of silence per side after the tail
    ripGap: 0.20,        // closer passes also bypass the cooldown
    levelDistance: 1,    // keep the gain and cutoff curve independent of maxGap
    midGap: 0.50,        // below this use mid
    quietKmh: 20,        // relative speed
    fullKmh: 180,
    quietLevel: 0.39,    // fraction at quietKmh, falling to zero at zero
    farLevel: 0.68,      // fraction at levelDistance
    level: 1.65,         // peak-normalized swish gain before master
    duration: 0.9,       // seconds, including the Doppler sweep
    doppler: 0.085,      // fractional pitch shift either side of the peak
    pitchFall: 0.045,     // seconds after the peak
    lowpassHz: 4000,
    brightHz: 10500,
    pan: 0.86,
    reflectionLevel: 0.48, // relative to the live engine
    reflectionHz: 1650,
    delay: 0.012,         // seconds
    preRoll: 0.45,        // maximum audible lead for longer recordings
    lookAhead: 0.035,     // scheduling margin for the next animation frame
    duckDb: 8,            // engine and wind attenuation, shared across overlaps
    duckAttack: 0.055,    // seconds, exponential time constant
    duckHold: 0.17,       // seconds past the peak before recovery
    duckRelease: 0.115,
    cancelTime: 0.008,    // de-click aborted approaches
  },

  manual: {
    rpmTime: 0.018,
    cutTime: 0.006,       // follow brief ignition cuts
    shiftLevel: 0.40,     // unloaded engine gain
    blipLevel: 0.90,
    limiterLevel: 0.08,
    clunk: {
      duration: 0.105, level: 0.68, bodyHz: 125, ringHz: 790,
      pitchFall: 0.48, impactLevel: 0.45, impactDecay: 0.0042,
    },
    grind: {
      duration: 0.26, level: 0.54, teethHz: 47, ringHz: 1660,
      pitchFall: 0.24, ringLevel: 0.45, pulseDepth: 0.75,
    },
  },

  // Audio-only automatic gearbox. Each entry is km/h at redline.
  gearSpeedsKmh: [66, 105, 146, 186, 225, 265, handling.topSpeedKmh / 0.92],
  upshift: 0.965,        // fraction of current gear's redline
  downshift: 0.78,       // fraction of lower gear's redline
  shiftTime: 0.14,       // seconds of reduced load during a shift
  shiftDrop: 0.52,       // fraction of engine volume removed during shift
  idleRpm: 900,
  launchRpm: 2450,       // revs under throttle before road speed takes over
  redlineRpm: 7200,
  rpmTime: 0.065,        // pitch response time in seconds

  // Exhaust harmonics in crankshaft order. The fourth is the V8 firing note.
  harmonics: [0.22, 0.82, 0.15, 1, 0.09, 0.31, 0.08, 0.52,
              0.05, 0.14, 0.03, 0.30, 0.02, 0.07, 0.02, 0.16],
  idleLevel: 0.19,
  revLevel: 0.10,        // extra gain as revs rise
  throttleLevel: 0.24,   // extra gain under load
  idleCutoffHz: 280,
  revCutoffHz: 740,
  throttleCutoffHz: 1050,
  rumbleLevel: 0.60,     // filtered combustion noise relative to exhaust
  rumbleOrder: 3,        // noise resonance in multiples of crank frequency
  rumbleQ: 0.72,
  flutterCents: 4,       // small variation in the engine note
  flutterHz: 6.2,

  windLevel: 0.62,       // wind audio is continuous, independent of streaks
  windCurve: 2.1,        // higher keeps the wind quieter until high speed
  windLowHz: 90,         // remove sub-bass
  windCutoffHz: 620,     // low-speed upper frequency
  windTopHz: 3200,       // top-speed upper frequency
};

export const laneCount = 4;
export const startSpeedKmh = 200;

const cruiseKmh = 140;
const closingKmh = handling.topSpeedKmh - cruiseKmh;
const spacing = closingKmh / (handling.referenceKmh - cruiseKmh);

export const traffic = {
  cruiseKmh,
  // Preserve time to first traffic and lookahead at maximum closing speed.
  firstMetres: 68,
  viewDistance: Math.ceil(220 * spacing),
  fullThrottleMargin: 0.2, // minimum planned side clearance on the extra line
  laneOffset: 0.5,      // metres from lane centre (use at least 0.30 for blockers)
  maxSplitSeconds: 1.5, // maximum clear time on a divider at top speed
  maxEdgeSeconds: 5.6,  // steering limits, roughly one Easy fork
  chaos: 0.85,
  transitionSeconds: 4,
  approachSeconds: 1.85,
  retimeSeconds: 1.5,
  speedVariationKmh: 3,
  order: ['easy', 'medium', 'hard'],
  hardInterval: [30, 60],  // seconds between starts
  // Durations and brake intervals in seconds, density per 100 m, clearances
  // in metres. Density × planned closing speed gives the encounter rate
  // (~2.4 / 1.85 / 2.5 cars per second). Approach speeds are relative to traffic.
  sections: {
    easy: {
      duration: [10, 15], density: 6 / spacing, routes: 3, margin: 1,
      forkSeconds: 5.6, brakeEvery: 0, approachKmh: closingKmh,
      timing: [0.87, 1.2],
    },
    medium: {
      duration: [20, 30], density: 7.9, routes: 2, margin: 0.6,
      forkSeconds: 5, brakeEvery: 5, approachKmh: 66,
      timing: [0.76, 1.24],
    },
    hard: {
      duration: [8, 12], density: 12.6, routes: 2, margin: 0.4,
      forkSeconds: 4, brakeEvery: 2, approachKmh: 64,
      timing: [0.78, 1.22],
    },
  },
};

export const rules = {
  playerWidth: 2.02,      // body width without mirrors, metres
  playerLength: 4.60,
  sideInset: 0.10,        // forgiveness on each car's side, metres
  endInset: 0.18,         // forgiveness at each bumper, metres
  nearGap: 1.0,           // maximum visible side clearance, metres
  minPassKmh: 15,         // minimum closing speed for a near miss
  comboSeconds: 4.8,
  points: 100,            // multiplied by the current chain
  popupSeconds: 1.25,
  freezeSeconds: 0.60,
};

export const lights = {
  running: 1.6,           // AMG rear LED emissive strength
  braking: 13,
  lensGlow: 1.0,
  lensOpacityBoost: 0.47,
};
