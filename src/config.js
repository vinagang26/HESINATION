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
    limiterBandKmh: 2,    // taper manual acceleration over the final km/h
    limiterPeriod: 0.10,  // seconds between exhaust pops
    limiterCut: 0.058,    // seconds of reduced engine audio per pop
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
export const menu = {
  menuSpeedKmh: 160,
  logoImage: '', // Optional public URL. Leave empty for the Inter wordmark.
  strings: {
    title: 'HESINATION', play: 'PLAY', settings: 'SETTINGS',
    main: 'MAIN', endless: 'ENDLESS', back: 'BACK',
  },
  camera: {
    distance: 7.2, height: 1.42, aimHeight: 0.48, fov: 39,
    drift: 0.85, driftSeconds: 16,
  },
  cinematic: {
    duration: 3, hold: 0.8, returnTime: 0.85, // remaining time is the outbound shot
    gap: 14, // bumper gap for the stand-in, independent of the pursuit
    side: 4.35, ahead: 3.6, height: 0.86, fov: 46,
  },
};

export const freeLook = {
  sideDeg: 90,         // chase side view and held cockpit turn
  headDeg: 45,         // initial cockpit glance
  holdToSide: 0.35,    // seconds from key press to the second turn
  diagonalDeg: 135,
  snapTime: 0.2,       // seconds per view change
  returnTime: 0.2,     // seconds to recenter
  radius: 6.5,         // metres from the car centre
  height: 2.5,
  rearDistance: 8.5,   // metres in front of the car centre
  rearHeight: 2.8,
  rearFov: 85,         // independent vertical FOV in degrees
  plateFov: 65,        // full-screen cockpit rear camera
  mirrorFov: 28,       // vertical FOV in the wide glass panel
  rearMargin: 30,      // fully visible metres beyond the longest police start gap
  fadeDistance: 45,    // additional metres before retiring NPCs
};

export const camera = {
  far: 650,             // far clipping plane in metres
  distance: 6.25,        // behind the centre of the car
  height: 2.14,          // above the road
  tiltDeg: 8.3,          // positive looks down
  fov: 55,               // vertical field of view, in degrees
  fovAtSpeed: 88,        // Steady chase angle in degrees at the limiter before overdrive.
  fovExponent: 2.2,      // Higher values save more chase widening for high speeds.
  fovTime: 0.35,         // Seconds for both views to follow changes in speed.
  pullBack: 0.22,        // extra distance at top speed
  rise: 0.14,            // extra height at top speed
  speedTime: 0.35,       // Smooth changes in chase distance and height.
  followTime: 0.11,      // lateral camera lag when steering
  aimTime: 0.16,         // smoothing for pan
  panDeg: 1.55,          // look into a lane change
  roll: {
    chaseDeg: 3,        // Degrees to lean into a full turn in chase view.
    cockpitDeg: 2.5,    // Degrees to tilt the driver's head at full steer.
    startKmh: 20,       // Keep the camera level below this speed.
    fullKmh: 155,       // Reach the full steering response at this speed.
    leanTime: 0.13,     // Seconds to ease into the turn.
    returnTime: 0.19,   // Seconds to ease back to level.
    percent: 100,       // Default share of the configured roll angles.
    maxPercent: 150,    // Upper end of the camera roll slider.
  },
  maxFov: 98,            // Limit the chase angle in degrees after all effects and offsets.
  highSpeed: {
    percent: 100,       // Default strength of all high-speed effects.
    startKmh: 300,      // Start of the overdrive curve in km/h.
    fullKmh: handling.topSpeedKmh, // Reach full overdrive at the limiter.
    kneeStart: 290,     // Begin widening the view and adding blur in km/h.
    kneeEnd: 318,       // Reach the full knee effect in km/h.
    chaseFov: 2.5,      // Extra chase degrees at the top of the knee.
    cockpitFov: 2,      // Extra cockpit degrees at the top of the knee.
    chaseBack: 0.7,     // Metres of chase pullback from the knee.
    eyeBack: 0.02,      // Metres the eye moves back from the knee.
    pitchUp: 0.3,       // Degrees the eye pitches up from the knee.
    kneeBlur: 0.2,      // Extra blur fraction at the top of the knee.
    accelStart: 150,    // Begin feeling acceleration in km/h.
    accelEnd: 300,      // Apply full acceleration weighting in km/h.
    accelTime: 0.4,     // Seconds to smooth positive acceleration.
    fullAccel: 2,       // Positive acceleration in m/s² for maximum response.
    accelFov: 1.5,      // Maximum extra chase degrees under acceleration.
    accelBack: 0.2,     // Maximum extra chase pullback in metres under acceleration.
    cockpitScale: 0.5,  // Cockpit share of acceleration FOV and pullback.
    rates: {
      fov: 10,          // Maximum extra lens change in degrees per second in either view.
      back: 1.5,        // Maximum chase offset change in metres per second.
      eyeBack: 0.25,    // Maximum eye offset change in metres per second.
      pitch: 0.6,       // Maximum eye pitch change in degrees per second.
      blur: 0.8,        // Maximum blur multiplier change per second.
      overdrive: 2,     // Maximum overdrive strength change per second.
    },
    rampKmh: 275,       // Begin the existing lens ramp in km/h.
    rampExponent: 1.2,  // Lower values widen the view earlier in the ramp.
    chaseRampFov: 7.5,    // Extra chase degrees from the speed ramp at the limiter.
    cockpitRampFov: 6,  // Extra cockpit degrees from the speed ramp at the limiter.
    overdriveBack: 0.5, // Metres of chase pullback at full overdrive.
    overdriveBlur: 0.25, // Extra fraction of blur at full overdrive.
  },
  vignette: {
    startKmh: 220,      // Start darkening the edges above this speed.
    fullKmh: handling.topSpeedKmh, // Reach maximum darkness at the limiter.
    opacity: 0.18,      // Remove up to 18% of edge brightness.
    clear: 0.52,        // Keep this fraction of the distance to the edge clear.
  },
  blur: {
    percent: 60,         // Default motion blur slider position.
    startKmh: 120,       // Begin blurring above this speed.
    fullKmh: handling.topSpeedKmh, // Reach full blur at the limiter.
    speedTime: 0.16,     // Seconds to smooth speed changes.
    throttleBoost: 0.22, // Extra fraction of blur on a sudden throttle press.
    throttleTime: 0.38,  // Seconds for the throttle boost to settle.
    chase: 1.20,         // Frames of chase motion to smear at 100% before boosts.
    cockpit: 1.56,       // Frames of cockpit motion to smear at 100% before boosts.
    referenceFps: 60,    // Use one frame at this rate as the exposure time.
    antialiasSamples: 2, // Smooth distant road edges before blurring.
    maxHeight: 144 / 1080, // Longest smear as a fraction of screen height.
    samples: 16,         // Jittered samples along each smear.
    sharpRadius: 0.24,   // Keep the centre clear out to this fraction of half the screen height.
    edgeRadius: 0.88,    // Reach full blur at this fraction of half the screen height.
    trafficStrength: 0.30, // Keep this fraction of the normal smear on vehicles.
    trafficMinHeight: 0.25, // Leave the road and the bottom of the tyres at full blur below this height in metres.
    trafficMaxHeight: 6, // Keep lamps over the lanes at full blur above this height in metres.
    trafficMargin: 1,    // Extend the vehicle mask this many metres beyond each outer lane line.
    nearMetres: 10,      // Nearby objects get the full effect up to this distance.
    farMetres: 52,       // Fade out the effect completely at this distance.
  },

  // Longitudinal camera motion. Positive distances are magnitudes.
  throttleBack: 0.32,    // extra metres behind the car at full throttle
  brakeIn: 0.40,         // metres closer when braking
  surgeTime: 0.17,       // response time of the camera mount
  brakeFadeKmh: 38,      // ease brake effects out below this speed
  passGap: 0.30,         // kick below this side clearance in metres
  passKick: 1.25,        // vertical impulse in multiples of wind.shake
  passResponse: { quietKmh: 20, fullKmh: 180, quietLevel: 0.015, farLevel: 0.38, maxGap: 1 },
  passDecay: 0.055,      // seconds to settle after a close pass
};

export const cockpit = {
  wheelLockDeg: 140,   // Steering wheel angle each way at full front-wheel lock.
  hands: {
    gloveLength: 0.195, // Metres from the wrist crease to the extended gloved middle fingertip.
    gloveWidth: 0.79, // Width and thickness relative to the supplied glove.
    sleeveWidth: 0.58, // Forearm and sleeve thickness relative to the supplied model.
    gloveTint: [0.052, 0.069, 0.095], // Linear RGB multipliers for black leather over the glove texture.
    sleeveTint: [0.18, 0.18, 0.24], // Linear RGB multipliers for charcoal over the sleeve texture.
    left: {
      angleDeg: -70, // Degrees clockwise from twelve o'clock, negative on the left.
      offset: 0.015, // Metres toward the driver before wrapping the palm around the rim.
      wrapDeg: 47, // Rotate the grip around the rim tube to bring the wrist down and inward.
      rollDeg: 2, // Roll the hand about its palm contact point in degrees.
      tiltDeg: 34, // Raise the fingers relative to the wrist in degrees.
      elbow: [-0.085, -0.27, 0.32], // Lap point in metres right, up and toward the driver from the hub.
    },
    right: {
      angleDeg: 70, // Degrees clockwise from twelve o'clock, positive on the right.
      offset: 0.015, // Metres toward the driver before wrapping the palm around the rim.
      wrapDeg: 47, // Rotate the grip around the rim tube to bring the wrist down and inward.
      rollDeg: 2, // Roll the hand about its palm contact point in degrees.
      tiltDeg: 34, // Raise the fingers relative to the wrist in degrees.
      elbow: [0.085, -0.27, 0.32], // Lap point in metres right, up and toward the driver from the hub.
    },
    curl: {
      thumb: [42, 21, 10], // Thumb bend in degrees from the base to the tip.
      index: [0, 25, 56, 40], // Index joints in degrees from the palm to the tip.
      middle: [0, 39, 64, 44], // Middle joints in degrees from the palm to the tip.
      ring: [0, 50, 64, 42], // Ring joints in degrees from the palm to the tip.
      pinky: [0, 54, 59, 40], // Little finger joints in degrees from the palm to the tip.
    },
    thumbTwistDeg: -28, // Turn the thumb pad toward the front of the rim in degrees.
    spreadDeg: [56, 7, -1, -5, -12], // Finger spread at the palm from thumb to little finger.
    regrip: {
      startDeg: 60, // Wheel angle where the descending hand starts to release.
      switchDeg: 96, // Wheel angle where the other hand takes its turn.
      endDeg: 138, // Wheel angle where both hands have closed again.
      stepDeg: [73, 146], // Degrees around the rim for the first and second grip changes.
      lift: 0.047, // Metres to lift the palm clear of the rim.
      pull: [0.040, 0.040], // Metres toward the driver during each grip change.
      fingerCurl: 0.35, // Fraction of the closed finger bend during release.
      thumbCurl: 1.08, // Thumb bend multiplier while clearing the spoke.
    },
  },
  eyeRight: -0.425,    // Metres right of the car centre, negative moves left.
  eyeUp: 1.020,        // Metres above the road at rest.
  eyeForward: -0.610,  // Metres forward of the car centre, negative moves back.
  pitchDeg: 0,         // Degrees to look down, negative looks up.
  fov: 65,             // Vertical field of view in degrees before speed and settings.
  near: 0.05,          // Closest visible distance in metres.
  far: 650,            // Farthest visible distance in metres.
  fovAtSpeed: 82,      // Steady cockpit angle in degrees at the limiter before overdrive.
  fovExponent: 2.45,   // Keep at least three degrees of widening from 300 to 325 km/h.
  maxFov: 90,          // Limit the cockpit angle in degrees after all effects and offsets.
  shake: 0.22,         // Fraction of wind shake and close-pass movement, zero disables both.
  shakeLateral: 0.05,  // Keep only this fraction of side-to-side vibration in the cockpit.
  shakeRoll: 10,       // Degrees of roll per metre of shake before reducing sideways motion.
  movement: 0.018,     // Maximum head movement per axis in metres under braking or cornering.
  movementTime: 0.12,  // Seconds for the head to respond to changes in acceleration.
  lookLimit: 10,       // Maximum head turn in degrees to either side of the car.
  steeringWeight: 0.6, // Share of look direction from steering, the rest follows lateral speed.
  lookTime: 0.16,      // Seconds to turn toward the target.
  recenterTime: 0.22,  // Seconds to ease back toward straight ahead.
};

export const wind = {
  startKmh: 180,         // Chase streaks fade in above this speed.
  cockpitStreaks: {
    startKmh: 200,       // Start fading in the windscreen streaks above this speed.
    fullKmh: handling.topSpeedKmh, // Reach full brightness, length and count at the limiter.
  },
  shake: 0.014,          // Metres of camera travel at unit amplitude, zero disables shake.
  shakeHz: 11,           // Base vibration frequency in hertz.
  shakeCurve: [
    [180, 0],            // Start base vibration above 180 km/h.
    [220, 0.08],         // Use 8% of full travel at 220 km/h.
    [260, 0.22],         // Use 22% at 260 km/h.
    [280, 0.33],         // Use 33% at 280 km/h.
    [300, 0.48],         // Use 48% at 300 km/h.
    [handling.topSpeedKmh, 0.65], // Peak at 65% at the limiter.
  ],
  fineHz: 22,            // Frequency of the finer vibration in hertz.
  fineAmplitude: 0.25,   // Maximum fine vibration as a fraction of full travel.
  fineCurve: [
    [280, 0],            // Start fine vibration above 280 km/h.
    [300, 0.35],         // Use 35% of the fine vibration at 300 km/h.
    [handling.topSpeedKmh, 1], // Reach full fine vibration at the limiter.
  ],
  streakScale: 1.6,      // Multiply streak length and count at peak strength.
  cockpitEdge: 0.25,     // Restrict streaks to this fraction of each side of the windscreen.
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

export const sound = {
  master: 0.48,          // linear gain for the whole mix
  softKnee: 0.80,        // round off combined peaks above this amplitude
  ceiling: 0.96,         // leave output headroom even with all voices on one side
  fadeTime: 0.018,       // seconds for mute and unmute
  levelTime: 0.045,      // smooths volume and tone changes
  noiseSeconds: 4,       // length of the stereo air loop

  manual: {
    rpmTime: 0.018,
    cutTime: 0.006,       // follow brief ignition cuts
    shiftLevel: 0.40,     // unloaded engine gain
    blipLevel: 0.90,
    limiterLevel: 0.08,
    exhaust: {
      duration: 0.085, level: 0.78, bodyHz: 155, pitchFall: 0.66,
      crackLevel: 1.1, crackDecay: 0.008, bangChance: 0.28, popLevel: 0.52,
      pitchVariation: 0.16,
    },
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
  windBoost: 0.32,       // Extra fraction of wind volume at full overdrive.
  windExtraHz: 2100,     // Raise the wind cutoff by this many hertz at full overdrive.
  windBassHz: 68,        // Centre frequency of the low wind rumble.
  windBassLevel: 0.86,   // Gain of the narrow bass band at full overdrive.
  thump: {
    enabled: false,      // Play a low thump on accelerator press, weighted by the speed knee.
    thumpHz: 105,        // Starting frequency of the low thump.
    endHz: 42,           // Final frequency of the low thump.
    thumpLevel: 0.62,    // Peak thump gain before the SFX slider.
    thumpAttack: 0.024,  // Seconds to reach full thump volume.
    thumpTime: 0.22,     // Total thump length in seconds.
  },
};

// Bottom-centre instruments. The readout scales with the cluster width.
export const cluster = {
  width: 'clamp(260px, 30vw, 520px)',
  bottom: 'max(16px, 3dvh, env(safe-area-inset-bottom))',
  // cluster-layout.svg relative to the panel at (55, 44), 792 × 192.
  // All coordinates are percentages. The arc includes its 800 × 56 export padding.
  positions: {
    rpm:     { x: -0.505051, y: -0.520833, width: 101.010101, height: 29.166667 },
    speed:   { x: 17.550505, y: 36.369792, width: 28.212121, height: 25.675 },
    gear:    { x: 54.671717, y: 35.937498, width: 13.699495, height: 41.979167 },
    divider: { x: 49.810606, y: 27.083333, width: 0.378788, height: 65.625 },
    kmh:     { x: 38.888889, y: 76.5625, width: 7.19697, height: 9.895833 },
  },
  fadeMs: 150,
  panel: {
    blur: '14px',
    saturation: 1.15,
    darkness: 0.58,     // Black tint behind the instruments with glass enabled.
    flatDarkness: 0.55,
    borderOpacity: 0.08,
  },
  arc: {
    segments: 81,       // one per path in public/hud/rev-arc.svg
    redlineStart: 0.86,
    unlitOpacity: 0.22,
    flashOpacity: 0.35,
    tickOffset: 0,      // fraction of sweep added to the gearbox shift point
    tickLength: 55,     // SVG units
    tickWidth: 4,
  },
};

export const laneCount = 4;
export const startSpeedKmh = 200;

export const traffic = {
  baseSpeedMultiplier: 1.0, // Scales section and optional class speeds together.
  vehicles: {
    // Length, width and height in metres. A null speed inherits section km/h.
    sedan: { label: 'SEDAN', length: 4.7, width: 1.8, height: 1.45, roofEnd: 0.72, speed: null }, // Low saloon.
    suv: { label: 'SUV / VAN', length: 5, width: 1.95, height: 1.8, roofEnd: 1.8, speed: null }, // Upright passenger body.
    box: { label: 'BOX TRUCK', length: 7.5, width: 2.4, height: 3.2, speed: null }, // Rigid delivery truck.
    container: { label: 'CONTAINER', length: 18, width: 2.55, height: 4, speed: null }, // Tractor and trailer.
    bus: { label: 'BUS', length: 12, width: 2.55, height: 3.2, speed: null }, // Coach with a window band.
  },
  models: {
    paints: [0xe7e6e1, 0x545962, 0xa6aaaf, 0x34373b, 0xbfc3c7], // Body paint palette.
    cabLength: 2.35,        // Rigid truck cab length in metres.
    tractorLength: 3.2,     // Container tractor cab length in metres.
    trailerGap: 0.22,       // Air gap behind a truck cab in metres.
    deckHeight: 0.95,       // Freight box floor in metres.
    busFloor: 0.4,          // Coach body base in metres.
    windowBand: 0.29,       // Bus window height as a fraction of body height.
    pillarSpacing: 1.55,    // Metres between coach window pillars.
    ribSpacing: 0.55,       // Metres between container ribs.
    wheelRadius: 0.34,      // Passenger tyre radius in metres.
    heavyRadius: 0.47,      // Commercial tyre radius in metres.
  },
  suvShare: 0.36,          // Fraction of passenger vehicles with the taller body.
  busShare: 0.25,          // Fraction of heavy vehicles that are buses.
  containerShare: 0.35,    // Fraction of trucks with a container trailer.
  truckRightShare: 0.8,    // Fraction of trucks assigned to the two right lanes.
  platoonSize: [1, 5],     // Inclusive vehicle count for each independent lane group.
  headwaySigma: 0.32,      // Standard deviation of the natural log of following time.
  revealSeconds: 0.8,      // Minimum warning before first possible bumper contact.
  revealReserve: 0.05,     // Extra seconds for sampling and exit drift between branches.
  sightPadding: 0.16,      // Lateral ray tolerance for camera motion (m).
  panelWindow: 0.3,        // Keep the rear panel in sight this long after the warning.
  labelHeight: 0.55,       // Metres above the roof for the L overlay.
  labelScale: 0.03,        // Label height per metre of distance in the debug view.
  overlaySeconds: 4.5,     // Seconds of road shown ahead at maximum closing speed.
  firstMetres: 68,         // Minimum clear approach on a fresh run.
  viewDistance: 445,       // Planning horizon in front of the player (m).
  reactionSeconds: 0.95,   // Before braking or lining up for a tight opening.
  brakeReserve: 0.24,      // Extra response time for a delayed pedal (s).
  sightMetres: 375,        // Reject decisions beyond the readable horizon.
  speedVariationKmh: 9,    // Individual spread either side of cruise.
  heavySlowKmh: 6,         // Typical speed difference for heavy vehicles.
  followDecel: 2.2,        // Civilian comfortable slowing (m/s²).
  followAccel: 1.1,        // Recovery toward cruise (m/s²).
  transitionMetres: 520,   // Blend straddles each boundary.
  flowStepKmh: 16,         // Limit cruise changes between neighbouring groups.
  repeatWeight: 0.42,      // One repeat allowed, then a change.
  threadClearance: [0.28, 0.59], // Nominal spare width on each side (m).
  threadMaxGap: 0.75,      // Maximum mean clearance per side for diagnostics.
  commitmentSeconds: 0.8, // Probe escape from the chosen line this far before a split.
  threadStagger: 8,        // Maximum separation of paired centres (m).
  laneOffset: 0.78,        // Within the lane, also limited by mirrors.
  mirrorSpace: 0.1,
  joinBuffer: 14,          // End reserve for long vehicles and yaw.
  timingReserve: 0.10,    // Additional steering time on either side of ordinary traffic.
  sweepMargin: 0.3,
  siteStep: 2,
  rowOffset: 0.6,
  rowSpan: 4.6,
  planAttempts: 12,
  planChoices: 2,
  approachSeconds: 1.85,
  order: ['flatOut', 'mediumDense', 'dense'],
  sections: {
    flatOut: {
      metres: [1500, 3000], weight: 1, flowSpeed: 140, headway: 2.2,
      between: [3.5, 8], minGap: 30, heavyShare: 0.05, density: 2.1,
      margin: 0.55, brakeSpacing: [47, 56], forkSeconds: 5.6, timing: [0.86, 1.2],
      threadChance: 0.52, requiredShare: 0.09, brakeChance: 0, liftChance: 0,
    },
    mediumDense: {
      metres: [1000, 2000], weight: 1.2, flowSpeed: 110, headway: 1.6,
      between: [2.5, 5], minGap: 20, heavyShare: 0.08, density: 3.9,
      margin: 0.44, brakeSpacing: [46, 54], forkSeconds: 4.7, timing: [0.85, 1.18],
      threadChance: 0.74, requiredShare: 0.24, brakeChance: 0.055, liftChance: 0.26,
    },
    dense: {
      metres: [600, 1200], weight: 1, flowSpeed: 100, headway: 1.4,
      between: [2, 3.5], minGap: 12, heavyShare: 0.12, density: 4.7,
      margin: 0.34, brakeSpacing: [37, 49], forkSeconds: 4, timing: [0.86, 1.2],
      threadChance: 0.96, requiredShare: 0.36, brakeChance: 0.19, liftChance: 0.16,
    },
  },
  minimap: {
    size: 120, left: 0, bottom: 14, lookahead: 360, sensitivity: 1,
    green: '#326349', amber: '#94611f', red: '#902f36',
    smoothing: 0.15, hz: 30, window: 64,
  },
};

export const flowKmh = (profile, type) => (type?.speed ?? profile.flowSpeed) * traffic.baseSpeedMultiplier;

export const rules = {
  playerWidth: 2.02,      // body width without mirrors, metres
  playerLength: 4.60,
  sideInset: 0.10,        // forgiveness on each car's side, metres
  endInset: 0.18,         // forgiveness at each bumper, metres
  freezeSeconds: 0.60,
  paint: {
    normalDeg: 35,        // maximum angle from the NPC's lateral axis
    depth: 0.35,          // metres beyond the collision insets
    resetGap: 1,          // metres of visible separation to rearm
    speedLossKmh: 10,
    yawDeg: 2,
    yawDecay: 0.10,       // seconds
  },
};

export const police = {
  thresholds: [0, 6000, 15000, 30000, 50000],
  // Inherit a private copy of Drive's remaining handling and gearbox settings.
  patrol: {
    lateralAccel: 17.5, turnInTime: 0.145, brakeDeceleration: 10.2,
    breakaway: 0.91, drift: 0.34, yawDeg: 9,
  },
  driver: {
    perceptionHz: 12, reactionSeconds: 0.125, memorySeconds: 1.15,
    prediction: 0.68, commitmentSeconds: 0.44, reconsider: 0.55,
    interceptSeconds: 0.05, // Keep an executed interception line briefly as the forecast recedes.
    precision: 0.86, risk: 0.64, recovery: 0.75, errorChance: 0.09, stability: 0.72,
  },
  // Only the starting level supplies the initial gap. Promotions preserve the lead.
  levels: {
    1: { topSpeedKmh: 335, startGapM: 70, catchGapM: 3, catchHoldSeconds: 0.8 },
    2: { topSpeedKmh: 345, startGapM: 70, catchGapM: 3, catchHoldSeconds: 0.8 },
    3: { topSpeedKmh: 355, startGapM: 70, catchGapM: 3, catchHoldSeconds: 0.8 },
    4: { topSpeedKmh: 365, startGapM: 70, catchGapM: 3, catchHoldSeconds: 0.8 },
    5: { topSpeedKmh: 380, startGapM: 70, catchGapM: 3, catchHoldSeconds: 0.8 },
  },
  sirenRangeM: 150,
  pulseRangeM: 25,
  stars: { top: '5dvh', right: 'var(--edge)' },
};

export const scoring = {
  distancePointsPerMetre: 1,
  distanceThresholdKmh: 140, // strictly above, live for subsequent movement
  nearGap: 1.0,          // maximum visible clearance in metres
  minPassKmh: 15,        // minimum closing speed
  closenessMin: 10,
  closenessMax: 100,
  speedStartKmh: 150,    // full bonus at handling.topSpeedKmh
  speedMax: 50,
  manualPercent: 10,
  assistsOffPercent: 20,
  streakBonusPerPass: 0, // flat bonus for each pass after the first
  slowSeconds: 1,
  ahead: 80,             // metres ahead in neighbouring lanes
  popupSeconds: 1.25,
  popupLimit: 3,
  debugStep: 5000,
};

export const lights = {
  running: 1.6,           // AMG rear LED emissive strength
  braking: 13,
  lensGlow: 1.0,
  lensOpacityBoost: 0.47,
};
