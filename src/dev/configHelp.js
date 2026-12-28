// Descriptions are separate from discovery. Shared controls use the same
// explanation, with the full path in the popup identifying the instance.
const time = what => [what + ' (seconds)', 'Slower, smoother response', 'Quicker, sharper response'];
const threshold = what => [what + ' (km/h)', 'Requires more speed', 'Kicks in at a lower speed'];
const amount = what => [what, 'Stronger effect', 'Weaker effect'];
const volume = what => [what, 'Louder', 'Quieter'];
const pitch = what => [what + ' (Hz)', 'Higher pitch', 'Lower pitch'];
const duration = what => [what + ' (seconds)', 'Lasts longer', 'Ends sooner'];
const light = what => [what, 'Brighter', 'Dimmer'];
const size = what => [what, 'Larger', 'Smaller'];
const points = what => [what, 'Awards more points', 'Awards fewer points'];

const packedColour = what => [what + ' as a packed RGB integer',
  'Use 65536 × red + 256 × green + blue, with each channel from 0 to 255.'];

const lens = {
  far: ['Far clipping distance (m)', 'See farther away', 'Distant objects disappear sooner'],
  fov: ['Vertical field of view at rest (°)', 'Wider view, smaller car details', 'Tighter, more zoomed-in view'],
  fovAtSpeed: ['Vertical field of view at top speed before effects (°)', 'Wider at speed', 'Narrower at speed'],
  maxFov: ['Final field of view limit (°)', 'Allows more widening', 'Caps the zoom-out sooner'],
  fovExponent: ['How widening builds with speed', 'Saves widening for higher speeds', 'Widens earlier'],
};
const gears = {
  upshift: ['Automatic upshift point as a share of redline', 'Holds each gear longer', 'Shifts up earlier'],
  downshift: ['Automatic downshift point relative to the lower gear’s redline', 'Shifts down at a higher speed', 'Stays in the taller gear longer'],
  idleRpm: ['Engine speed at idle (RPM)', 'Higher idle note', 'Lower idle note'],
  redlineRpm: ['Engine RPM at the gear’s speed limit', 'More revs at a given speed', 'Fewer revs at a given speed'],
};
const groups = {
  handling: {
    topSpeedKmh: ['Overall speed cap (km/h)', 'Allows a faster top speed if gearing permits', 'Limits speed sooner'],
    referenceKmh: ['Speed used to calibrate drag, steering fade and camera response (km/h)', 'Less drag and milder effects at the same cruising speed', 'More drag and earlier speed effects'],
    boostStartKmh: ['Speed where extra engine power starts blending in (km/h)', 'Delays the boost and narrows its range', 'Adds power earlier over a wider range'],
    limiterPull: ['Target acceleration just before the speed cap (m/s²)', 'Pulls harder through the last few km/h', 'Eases into the limiter'],
    launchAcceleration: ['Maximum thrust at low speed (m/s²)', 'Faster launches', 'Gentler launches'],
    powerPerTon: ['Wheel power per tonne (kW/t). Also recalibrates drag.', 'More thrust once past the launch limit', 'Less midrange thrust'],
    rollingResistance: ['Base road resistance below reference speed (m/s²)', 'Loses speed faster while coasting', 'Coasts farther'],
    engineBraking: ['Extra deceleration off throttle (m/s²)', 'Slows more when you release W', 'Rolls farther on lift-off'],
    brakeDeceleration: ['Extra braking force (m/s²)', 'Shorter stops', 'Longer stops'],
    throttleTime: time('Throttle buildup when pressing W'),
    liftTime: time('Throttle release when lifting off W'),
    brakeTime: time('Brake application and release'),
    lateralSpeed: ['Sideways speed available for lane changes (m/s)', 'Crosses lanes faster', 'Moves sideways more slowly'],
    highSpeedFade: ['Fraction of steering speed lost at top speed', 'Calmer steering at speed', 'More steering authority at speed'],
    maxHeadingDeg: ['Low-speed turning angle limit (°)', 'Sharper turns at low speed', 'Wider turns at low speed'],
    turnInTime: time('Steering buildup on A or D'),
    returnTime: time('Steering unwind on release or reversal'),
    lateralTime: time('Lag from steering to sideways motion'),
    lateralAccel: ['Limit on changes in sideways speed (m/s²)', 'Changes direction more sharply', 'Takes longer to reverse direction'],
    edgeCushion: ['Distance over which steering eases near a guardrail (m)', 'Starts easing farther from the rail', 'Allows full steering closer to the rail'],
    wheelLockDeg: size('Visible front-wheel steering angle at low speed (°)'),
    rollDeg: amount('Body lean in corners (°)'),
    pitchDeg: amount('Nose lift under power and dive under braking (°)'),
    suspensionTime: time('Body response to cornering and braking'),
  },
  'handling.gearbox': {
    ...gears,
    fullPull: ['Fraction of redline needed for full manual thrust', 'Taller gears feel weaker at low revs', 'Full thrust arrives earlier'],
    shiftTime: duration('Manual clutch disengagement during a shift'),
    grindDelay: duration('Extra delay for shifting again too soon'),
    blipRpm: ['Downshift rev-matching overshoot (RPM)', 'Bigger rev flare', 'Subtler rev flare'],
    kickTime: duration('Post-shift thrust kick'),
    kickPull: amount('Extra thrust just after engaging a gear'),
    limiterBandKmh: ['Speed range where manual acceleration tapers near redline (km/h)', 'Starts easing earlier', 'Pulls hard closer to the limit'],
    limiterPeriod: ['Time between limiter pops (seconds)', 'Slower pops', 'Faster pops'],
    limiterCut: duration('Engine sound dip during each limiter pop'),
  },
  'handling.oversteer': {
    startKmh: threshold('Rear slip begins with assists off'),
    fullKmh: threshold('Full speed contribution to rear slip'),
    breakaway: ['Steering input needed to start sliding with assists off', 'Requires more steering lock', 'Slides with lighter steering'],
    buildTime: time('Rear slip buildup'),
    settleTime: time('Recovery when you release steering'),
    catchTime: time('Recovery when you countersteer'),
    yawDeg: amount('Extra body rotation during a slide (°)'),
    drift: amount('Extra sideways motion while sliding'),
  },
  freeLook: {
    sideDeg: amount('Chase side and held cockpit angle (°)'),
    headDeg: amount('Initial cockpit glance (°)'),
    holdToSide: duration('Hold before the side-window turn'),
    diagonalDeg: amount('Down plus side angle (°)'),
    snapTime: time('Snap to each view'),
    returnTime: time('Return to forward view'),
    radius: size('Side view distance (m)'),
    height: size('Side view height (m)'),
    rearDistance: size('Look-back distance in front of the car (m)'),
    rearHeight: size('Look-back height (m)'),
    rearFov: ['Look-back vertical FOV (°)', 'Wider view', 'Tighter framing'],
    plateFov: ['Full-screen plate camera FOV (°)', 'Wider view', 'Tighter framing'],
    mirrorFov: ['Live mirror vertical FOV (°)', 'Wider view', 'Larger vehicles'],
    rearMargin: size('Clear distance beyond police start gap (m)'),
    overlapFade: size('Police mesh fade before traffic overlap (m)'),
    fadeDistance: size('Rear traffic fade length (m)'),
  },
  camera: {
    ...lens,
    distance: ['Chase distance behind the car (m)', 'Moves back', 'Moves closer'],
    height: ['Chase height above the road (m)', 'More overhead view', 'Closer to road level'],
    tiltDeg: ['Chase camera pitch (°)', 'Looks farther down', 'Looks toward the horizon'],
    fovTime: time('Lens response to speed in both views'),
    pullBack: amount('Extra chase distance at speed (m)'),
    rise: amount('Extra chase height at speed (m)'),
    speedTime: time('Chase height and distance changes with speed'),
    followTime: time('Sideways camera follow during lane changes'),
    aimTime: time('Camera pan into a lane change'),
    panDeg: amount('Look into the direction of a lane change (°)'),
    throttleBack: amount('Camera pullback at full throttle (m)'),
    brakeIn: amount('Camera push toward the car under braking (m)'),
    surgeTime: time('Camera movement under throttle and braking'),
    brakeFadeKmh: threshold('Speed needed for full braking camera movement'),
    passGap: ['Side clearance needed for a close-pass jolt (m)', 'Wider passes trigger it', 'Only tighter passes trigger it'],
    passKick: amount('Vertical close-pass jolt relative to wind shake'),
    passDecay: duration('Close-pass camera jolt'),
  },
  'camera.passResponse': {
    quietKmh: threshold('Closing speed where the jolt starts building beyond the quiet level'),
    fullKmh: threshold('Closing speed for maximum jolt'),
    quietLevel: amount('Jolt at low closing speeds'),
    farLevel: amount('Jolt retained at the outer gap'),
    maxGap: ['Clearance over which the jolt weakens (m)', 'Keeps more kick at wider gaps', 'Fades faster with distance'],
  },
  'camera.roll': {
    chaseDeg: amount('Chase camera lean at full steer (°)'),
    cockpitDeg: amount('Driver head tilt at full steer (°)'),
    startKmh: threshold('Camera lean begins'),
    fullKmh: threshold('Full camera lean becomes available'),
    leanTime: time('Lean into a turn'),
    returnTime: time('Return to level'),
    percent: amount('Default camera roll strength (%)'),
    maxPercent: ['Upper limit of the roll slider (%)', 'Allows stronger lean', 'Restricts maximum lean'],
  },
  'camera.highSpeed': {
    percent: amount('Default high-speed effect strength (%)'),
    startKmh: threshold('Overdrive begins'),
    fullKmh: threshold('Overdrive and lens ramp reach full strength'),
    kneeStart: threshold('Extra FOV, pullback and blur start building'),
    kneeEnd: threshold('Extra FOV, pullback and blur reach full strength'),
    chaseFov: amount('Extra chase widening through the high-speed transition (°)'),
    cockpitFov: amount('Extra cockpit widening through the high-speed transition (°)'),
    chaseBack: amount('Chase pullback through the speed transition (m)'),
    eyeBack: amount('Driver head pullback through the speed transition (m)'),
    pitchUp: amount('Upward head tilt at high speed (°)'),
    kneeBlur: amount('Extra blur through the speed transition'),
    accelStart: threshold('Acceleration starts affecting the camera'),
    accelEnd: threshold('Acceleration gets full camera influence'),
    accelTime: time('Smoothing of positive acceleration'),
    fullAccel: ['Acceleration needed for maximum camera effect (m/s²)', 'Requires harder acceleration', 'Reacts more to gentle acceleration'],
    accelFov: amount('Extra widening under acceleration (°)'),
    accelBack: amount('Extra pullback under acceleration (m)'),
    cockpitScale: amount('Cockpit share of acceleration widening and pullback'),
    rampKmh: threshold('Additional speed-based lens widening begins'),
    rampExponent: ['Shape of the extra lens widening curve', 'Delays widening until near top speed', 'Widens earlier in the ramp'],
    chaseRampFov: amount('Chase widening from the speed ramp (°)'),
    cockpitRampFov: amount('Cockpit widening from the speed ramp (°)'),
    overdriveBack: amount('Extra chase pullback at full overdrive (m)'),
    overdriveBlur: amount('Extra blur at full overdrive'),
  },
  'camera.vignette': {
    startKmh: threshold('Screen edges begin darkening'),
    fullKmh: threshold('Edges reach maximum darkness'),
    opacity: ['Maximum edge shading', 'Darker edges', 'Lighter edges'],
    clear: ['Fraction of the view kept clear at the centre', 'Shading stays nearer the edges', 'Shading reaches farther inward'],
  },
  'camera.blur': {
    percent: amount('Default motion blur (%)'),
    startKmh: threshold('Motion blur starts'),
    fullKmh: threshold('Motion blur reaches full strength'),
    speedTime: time('Blur response to speed'),
    throttleBoost: amount('Burst of blur on a sudden throttle press'),
    throttleTime: duration('Throttle blur burst'),
    chase: amount('Chase blur exposure in frames'),
    cockpit: amount('Cockpit blur exposure in frames'),
    referenceFps: ['Frame rate used to calculate exposure', 'Shorter, sharper streaks', 'Longer streaks'],
    antialiasSamples: ['Edge samples before blur', 'Smoother edges, more GPU work', 'Faster rendering, rougher edges'],
    samples: ['Samples along each blur streak', 'Smoother streaks, more GPU work', 'Less GPU work, more visible steps'],
    maxHeight: ['Maximum streak length relative to screen height', 'Allows longer streaks', 'Clips long streaks sooner'],
    sharpRadius: ['Radius of the sharp centre', 'Larger clear centre', 'Blur starts closer to the centre'],
    edgeRadius: ['Radius where blur reaches full strength', 'Transitions more gradually', 'Reaches full blur nearer the centre'],
    trafficStrength: amount('Share of normal blur applied to traffic'),
    trafficMinHeight: ['Bottom of the reduced-blur band (m)', 'More tyre area gets full blur', 'Keeps more of the tyres sharp'],
    trafficMaxHeight: ['Top of the reduced-blur band (m)', 'Protects taller objects', 'Blurs tall objects more'],
    trafficMargin: ['Extra reduced-blur area beyond outer lanes (m)', 'Protects more roadside detail', 'Keeps protection closer to traffic'],
    nearMetres: ['Distance where blur starts fading (m)', 'Full blur extends farther', 'Fading starts closer'],
    farMetres: ['Distance where blur disappears (m)', 'Distant objects stay blurred', 'Distant objects sharpen sooner'],
  },
  cockpit: {
    ...lens,
    near: ['Closest visible distance (m)', 'Clips nearby cabin parts sooner', 'Shows objects closer to the eye'],
    wheelLockDeg: amount('Visible steering wheel travel each way (°)'),
    eyeRight: ['Driver position across the car (m)', 'Moves right', 'Moves left'],
    eyeUp: ['Eye height above the road (m)', 'Raises the view', 'Lowers the view'],
    eyeForward: ['Seat position along the car (m)', 'Moves toward the windshield', 'Moves back toward the seat'],
    pitchDeg: ['Vertical viewing angle (°)', 'Looks down', 'Looks up'],
    shake: amount('Wind and close-pass shake reaching the driver'),
    shakeLateral: amount('Sideways vibration in the cockpit'),
    shakeRoll: amount('Head tilt from sideways vibration (° per metre)'),
    movement: amount('Head movement under braking and cornering (m)'),
    movementTime: time('Head response to acceleration'),
    lookLimit: size('Maximum head turn to each side (°)'),
    steeringWeight: ['What guides the driver’s gaze', 'Follows steering input more', 'Follows actual sideways motion more'],
    lookTime: time('Turning the head into a lane change'),
    recenterTime: time('Looking straight ahead again'),
  },
  'cockpit.hands': {
    gloveLength: size('Wrist to middle fingertip length (m)'),
    gloveWidth: size('Glove width and thickness'),
    sleeveWidth: size('Sleeve and forearm thickness'),
    thumbTwistDeg: ['Thumb pad twist (°)', 'Turns toward the front of the rim', 'Turns away from the front'],
  },
  grip: {
    angleDeg: ['Grip position measured from 12 o’clock (°)', 'Moves clockwise', 'Moves counterclockwise'],
    offset: ['Palm offset from the rim centre (m)', 'Moves toward the driver', 'Moves away from the driver'],
    wrapDeg: ['Grip around the rim tube (°)', 'Wraps the wrist down and inward', 'Unwraps the wrist up and outward'],
    rollDeg: ['Hand rotation around the palm contact point (°)', 'Rolls farther in the positive direction', 'Rolls back in the opposite direction'],
    tiltDeg: ['Finger angle relative to the wrist (°)', 'Raises the fingers', 'Lowers the fingers'],
  },
  'cockpit.hands.regrip': {
    startDeg: ['Wheel angle where the descending hand releases (°)', 'Releases later', 'Releases earlier'],
    switchDeg: ['Wheel angle where the second hand takes over (°)', 'Later handoff', 'Earlier handoff'],
    endDeg: ['Wheel angle where both hands grip again (°)', 'Finishes later', 'Finishes earlier'],
    lift: amount('Palm lift off the rim while changing grip (m)'),
    fingerCurl: ['Finger bend retained on release', 'Fingers stay curled', 'Fingers straighten more'],
    thumbCurl: ['Thumb bend while clearing the spoke', 'Curls the thumb more', 'Straightens the thumb'],
  },
  wind: {
    startKmh: threshold('Chase wind streaks begin on the adjusted speed curve'),
    shake: amount('Camera vibration and pass jolts (m)'),
    shakeHz: ['Base camera vibration frequency (Hz)', 'Faster shaking', 'Slower shaking'],
    fineHz: ['Fine camera vibration frequency (Hz)', 'Faster tremor', 'Slower tremor'],
    fineAmplitude: amount('Fine vibration relative to base shake'),
    streakScale: ['Peak streak length and count multiplier. Keep at least 1.', 'More, longer streaks', 'Fewer, shorter streaks'],
    cockpitEdge: ['Fraction of each windshield edge used by streaks', 'Reaches farther inward', 'Stays closer to the sides'],
    count: ['Base streak count. Zero turns streaks off.', 'Denser streaks', 'Sparser streaks'],
    opacity: light('Peak streak brightness'),
    width: size('Streak thickness relative to screen height'),
    length: size('Streak length relative to screen width'),
    innerEdge: ['Chase streak starting radius', 'Starts nearer the screen edge', 'Starts nearer the vanishing point'],
    outerEdge: ['Radius where streaks recycle', 'Travels farther before recycling', 'Recycles closer to the centre'],
    cycleMetres: ['Driving distance per streak cycle (m)', 'Streaks move more slowly', 'Streaks move faster'],
    spread: ['Vertical streak distribution', 'Spreads across more of the screen', 'Concentrates near the horizon'],
  },
  'wind.cockpitStreaks': {
    startKmh: threshold('Windshield streaks appear'),
    fullKmh: threshold('Windshield streaks reach full strength'),
  },
  sound: {
    ...gears,
    master: volume('Overall output gain'),
    softKnee: ['Amplitude where loud peaks begin to soften', 'Lets stronger peaks through before compression', 'Softens peaks sooner'],
    ceiling: ['Maximum output amplitude', 'Allows louder peaks', 'Leaves more headroom'],
    fadeTime: time('Mute and unmute fade'),
    levelTime: time('Volume and tone changes'),
    noiseSeconds: ['Length of the looping wind and rumble noise (seconds)', 'Less repetition, more memory', 'Repeats sooner, less memory'],
    shiftTime: duration('Automatic shift sound dip'),
    shiftDrop: ['Fraction of volume lost during automatic shifts', 'Deeper dip', 'Shallower dip'],
    launchRpm: ['Automatic engine note under throttle at low speed (RPM)', 'Higher launch note', 'Lower launch note'],
    rpmTime: time('Automatic engine pitch changes'),
    idleLevel: volume('Base engine sound'),
    revLevel: volume('Extra engine sound as revs climb'),
    throttleLevel: volume('Extra engine sound under load'),
    idleCutoffHz: ['Engine filter cutoff at idle (Hz)', 'Brighter idle tone', 'More muffled idle'],
    revCutoffHz: ['Extra filter opening at high RPM (Hz)', 'Brighter at high revs', 'Darker at high revs'],
    throttleCutoffHz: ['Extra filter opening under throttle (Hz)', 'Brighter under power', 'Softer under power'],
    rumbleLevel: volume('Combustion rumble beneath the exhaust'),
    rumbleOrder: ['Rumble frequency relative to crank speed', 'Higher rumble pitch', 'Deeper rumble'],
    rumbleQ: ['Rumble filter resonance', 'Narrower, more tonal rumble', 'Broader, noisier rumble'],
    flutterCents: amount('Engine pitch wobble in cents'),
    flutterHz: ['Engine pitch wobble frequency (Hz)', 'Faster wobble', 'Slower wobble'],
    windLevel: volume('Wind sound at speed'),
    windCurve: ['How wind volume builds with speed', 'Stays quiet longer', 'Gets louder earlier'],
    windLowHz: ['Low frequencies removed from wind (Hz)', 'Cuts more bass', 'Keeps more bass'],
    windCutoffHz: ['Upper wind frequency at low speed (Hz)', 'Brighter breeze', 'More muffled breeze'],
    windTopHz: ['Upper wind frequency at speed (Hz)', 'More high-speed hiss', 'Less high-speed hiss'],
    windBoost: volume('Extra wind at full overdrive'),
    windExtraHz: ['Extra wind filter opening in overdrive (Hz)', 'Brighter rush', 'Darker rush'],
    windBassHz: pitch('Low wind rumble centre frequency'),
    windBassLevel: volume('Low wind rumble at full overdrive'),
  },
  'sound.manual': {
    rpmTime: time('Manual engine pitch changes'),
    cutTime: time('Manual engine volume during ignition cuts'),
    shiftLevel: volume('Unloaded engine during a manual shift'),
    blipLevel: volume('Downshift rev-matching blip'),
    limiterLevel: volume('Engine sound remaining during limiter cuts'),
  },
  effect: {
    duration: duration('Sound effect'),
    level: volume('Sound effect gain'),
    bodyHz: pitch('Main impact tone'),
    ringHz: pitch('Metallic ringing tone'),
    teethHz: ['Gear tooth pulse rate (Hz)', 'Faster chatter', 'Slower chatter'],
    pitchFall: amount('Pitch drop over the sound'),
    crackLevel: volume('Initial exhaust crack'),
    crackDecay: duration('Exhaust crack tail'),
    bangChance: ['Probability of a loud bang instead of a soft pop', 'More bangs', 'More soft pops'],
    popLevel: volume('Soft exhaust pop relative to a bang'),
    pitchVariation: ['Random exhaust pitch range', 'More variation between pops', 'More consistent pops'],
    impactLevel: volume('Noisy attack of the gear clunk'),
    impactDecay: duration('Initial clunk impact'),
    ringLevel: volume('Metallic ring in the grind'),
    pulseDepth: ['Separation between grinding pulses', 'More pronounced individual pulses', 'More continuous grinding'],
  },
  'sound.thump': {
    enabled: ['Low thump when pressing W at high speed', 'Plays the thump', 'Silences the thump'],
    thumpHz: pitch('Opening note of the thump'),
    endHz: pitch('Final note of the thump'),
    thumpLevel: volume('Peak thump volume before SFX scaling'),
    thumpAttack: time('Rise to peak thump volume'),
    thumpTime: duration('Whole throttle thump'),
  },
  cluster: {
    width: ['CSS width of the instrument cluster', 'Larger dimensions enlarge all instruments', 'Smaller dimensions shrink all instruments'],
    bottom: ['CSS distance above the bottom edge', 'Moves the instruments up', 'Moves them down'],
    fadeMs: ['Instrument fade time (ms)', 'Slower fades', 'Faster fades'],
  },
  position: {
    x: ['Horizontal position within the cluster (%)', 'Moves right', 'Moves left'],
    y: ['Vertical position within the cluster (%)', 'Moves down', 'Moves up'],
    width: ['Width within the cluster (%)', 'Wider bounds', 'Narrower bounds'],
    height: ['Height within the cluster (%)', 'Taller bounds', 'Shorter bounds'],
  },
  'cluster.panel': {
    blur: ['CSS backdrop blur radius, such as 14px', 'Softens more detail behind glass', 'Keeps the background sharper'],
    saturation: ['Colour intensity behind the glass', 'Richer colours', 'Closer to greyscale'],
    darkness: amount('Black tint with glass enabled'),
    flatDarkness: amount('Black tint with glass disabled'),
    borderOpacity: amount('Visibility of the cluster outline'),
  },
  'cluster.arc': {
    segments: ['RPM segment count must match rev-arc.svg', 'Requires adding matching SVG paths', 'Requires removing matching SVG paths'],
    redlineStart: ['Fraction of redline where the arc starts glowing', 'Glow starts later', 'Glow starts earlier'],
    unlitOpacity: light('Inactive RPM segments'),
    flashOpacity: ['Brightness during the dim part of a limiter flash', 'Subtler flashing', 'Stronger flashing'],
    tickOffset: ['Shift tick offset as a fraction of the arc', 'Moves toward higher RPM', 'Moves toward lower RPM'],
    tickLength: size('Shift tick length in SVG units'),
    tickWidth: size('Shift tick thickness in SVG units'),
  },
  traffic: {
    baseSpeedMultiplier: ['Scale applied to all traffic speeds', 'Traffic runs faster, reducing closing speed', 'You catch traffic sooner'],
    suvShare: ['SUV share of passenger cars', 'More SUVs', 'More sedans'],
    busShare: ['Bus share of heavy vehicles', 'More buses', 'More trucks'],
    containerShare: ['Container share of trucks', 'More long trailers', 'More box trucks'],
    truckRightShare: ['Truck bias toward the right two lanes', 'More trucks on the right', 'More trucks on the left'],
    headwaySigma: ['Variation in following times', 'More uneven gaps', 'More uniform gaps'],
    revealSeconds: ['Required advance visibility on a planned route (seconds)', 'Requires earlier sight of traffic', 'Allows later reveals'],
    revealReserve: ['Extra time for the visibility check (seconds)', 'Adds warning time', 'Allows tighter placements'],
    panelWindow: ['Rear panel sight check after the warning (seconds)', 'Checks later into the turn', 'Checks closer to the warning'],
    labelHeight: ['Minimum vehicle label height and clearance (m)', 'Larger, higher labels', 'Smaller, lower labels'],
    labelScale: ['How label size grows with distance', 'Larger distant labels', 'Smaller distant labels'],
    overlaySeconds: ['Route overlay lookahead (seconds)', 'Shows more road ahead', 'Shows only nearby guidance'],
    firstMetres: ['Initial clear stretch of road (m)', 'More room before traffic', 'Traffic appears closer'],
    viewDistance: ['How far ahead traffic is planned (m)', 'Plans farther ahead at extra cost', 'Plans closer to the car'],
    fullThrottleMargin: ['Side clearance around the full-throttle route (m)', 'Leaves more room', 'Allows tighter passes'],
    easyBendShare: ['Chance of an outside approach on Easy (0–1)', 'More bends', 'More straight approaches'],
    easyBendMetres: ['Minimum outward aim on Easy (m)', 'Moves toward the divider', 'Stays near lane centre'],
    easyBendVariation: ['Extra random outward aim on Easy (m)', 'Wider variation', 'More consistent bends'],
    easyTimingSpread: ['Range of crossing and departure times on Easy (seconds)', 'More varied timing', 'More regular timing'],
    openSpacings: ['Average spacings allowed before a gap counts against a layout', 'Longer breaks', 'More evenly spaced groups'],
    passPreference: ['Preference for layouts with a close passing option', 'More nearby traffic', 'Less weight on close passes'],
    laneOffset: ['Maximum traffic displacement from lane centre (m)', 'More varied positions', 'Keeps traffic centred'],
    mirrorSpace: ['Reserved side clearance inside a lane (m)', 'Keeps cars nearer the centre', 'More room for off-centre positions'],
    joinBuffer: ['Empty space at route joins (m). Edit config.js and reload.', 'More room at joins', 'Traffic closer to joins'],
    sweepMargin: ['Extra distance for checking a moving pass (m)', 'Checks a wider zone', 'Checks a shorter zone'],
    gapAttempts: ['Placement retries before changing the search', 'Tries more gaps', 'Moves on sooner'],
    siteStep: ['Distance between candidate positions (m). Keep positive.', 'Scans faster but can miss openings', 'Checks smaller openings at extra cost'],
    rowOffset: ['Minimum stagger between nearby cars (m)', 'Forces more stagger', 'Allows closer alignment'],
    rowSpan: ['Range used to avoid three cars abreast (m)', 'Spreads groups farther apart', 'Allows tighter rows'],
    planAttempts: ['Maximum tries to build a traffic layout', 'More chances at extra cost', 'Gives up sooner'],
    retryEvery: ['Failed attempts before revising route timing', 'Keeps the same timing longer', 'Revises timing sooner'],
    retryExtension: ['Extra time per later retry batch (seconds)', 'Adds more room to merge', 'Keeps retries shorter'],
    planChoices: ['Successful layouts compared before choosing one', 'Compares more options at extra cost', 'Accepts a layout sooner'],
    transitionSeconds: ['Blend window for section density and clearance (seconds)', 'More gradual transition', 'More abrupt change'],
    approachSeconds: ['Steering lead before the first fork (seconds)', 'More setup time', 'First manoeuvre starts sooner'],
    retimeSeconds: ['Allowed timing drift before replanning (seconds)', 'Tolerates more drift', 'Corrects timing sooner'],
    speedVariationKmh: ['Random speed added to braking targets (km/h)', 'More variation and potentially less braking', 'More consistent braking speeds'],
  },
  vehicle: {
    label: ['Vehicle name on the route overlay', 'Enter the text to show above this class of vehicle.'],
    length: ['Vehicle body length (m)', 'Takes more space front to back', 'Leaves bigger gaps between bumpers'],
    width: ['Vehicle body width (m)', 'Less room to pass alongside', 'More room to squeeze past'],
    height: ['Vehicle height (m)', 'Blocks more of the view', 'Easier to see over'],
    roofEnd: ['Rear edge of the passenger cabin (m)', 'Extends the roof rearward', 'Shortens the roof'],
    speed: ['Class speed before scaling (km/h). Clear to inherit section speed.', 'Faster vehicles', 'Slower vehicles'],
  },
  'traffic.models': {
    cabLength: size('Rigid truck cab length (m)'),
    tractorLength: size('Container truck tractor length (m)'),
    trailerGap: ['Clearance behind the cab (m)', 'More gap and less cargo space', 'Less gap and more cargo space'],
    deckHeight: ['Truck cargo floor height (m)', 'Raises the cargo floor', 'Lowers the cargo floor'],
    busFloor: ['Bus floor height (m)', 'Raises the floor', 'Lowers the floor'],
    windowBand: size('Window height relative to vehicle height'),
    pillarSpacing: ['Bus window pillar spacing (m). Keep positive.', 'Fewer, wider windows', 'More, narrower windows'],
    ribSpacing: ['Container rib spacing (m). Keep positive.', 'Fewer ribs', 'More ribs'],
    wheelRadius: size('Passenger vehicle wheel radius (m)'),
    heavyRadius: size('Heavy vehicle wheel radius (m)'),
  },
  section: {
    flowSpeed: ['Section traffic speed before scaling (km/h)', 'Traffic is harder to catch', 'You close on traffic faster'],
    headway: ['Average following time within a group (seconds)', 'More space between vehicles', 'Tighter groups'],
    minGap: ['Minimum bumper clearance (m)', 'Wider gaps', 'Closer following'],
    heavyShare: ['Heavy vehicle share', 'More trucks and buses', 'More passenger cars'],
    density: ['Target cars per 100 m across all lanes', 'Busier road', 'More open space'],
    routes: ['Guided route pattern', 'Use 3 for staggered routes', 'Use 2 for paired routes'],
    margin: ['Planned side clearance on guided routes (m)', 'Wider driving corridor', 'Tighter passes'],
    forkSeconds: ['Base duration of a route split (seconds)', 'More time before merging', 'Quicker changes of direction'],
    brakeEvery: ['Braking interval on guided routes. Zero disables braking.', 'Less likely to brake twice', 'Short positive intervals can add a second braking point'],
    approachKmh: ['Braking target above traffic speed (km/h)', 'Brakes to a faster speed', 'Slows closer to traffic speed'],
  },
  rules: {
    playerWidth: ['Player body width for contact and clearance (m)', 'Fits through fewer gaps', 'Fits through narrower gaps'],
    playerLength: ['Player body length for contact and planning (m)', 'Needs more bumper clearance', 'Fits shorter openings'],
    sideInset: ['Side collision forgiveness (m)', 'Allows closer side contact', 'Registers side contact earlier'],
    endInset: ['Bumper collision forgiveness (m)', 'Allows closer bumper contact', 'Registers bumper hits sooner'],
    freezeSeconds: ['Delay before restarting after a crash (seconds)', 'Longer wait', 'Restart sooner'],
  },
  'rules.paint': {
    normalDeg: ['Angle tolerance for a side scrape (°)', 'More oblique hits qualify as scrapes', 'Requires more direct side contact'],
    depth: ['Maximum scrape overlap after collision insets (m)', 'Tolerates deeper scrapes', 'Crashes on shallower contact'],
    resetGap: ['Separation needed to rearm a scrape (m)', 'Requires pulling farther away', 'Rearms closer to the car'],
    speedLossKmh: ['Speed lost on a scrape (km/h)', 'Bigger speed penalty', 'Smaller speed penalty'],
    yawDeg: amount('Rotation away from a scrape (°)'),
    yawDecay: duration('Scrape rotation'),
  },
  police: {
    threadDelayGapM: ['Maximum clearance on a scored pass that slows the cop (m)', 'More passes qualify', 'Requires a closer pass'],
    threadDelaySeconds: duration('Speed loss after a tight pass. Each pass refreshes the timer'),
    threadSpeedLossKmh: ['Speed lost during the delay (km/h)', 'Gives you more room', 'Gives you less room'],
    sirenRangeM: ['Distance where the siren fades out (m)', 'Audible from farther away', 'Audible only closer up'],
    pulseRangeM: ['Distance where the red and blue edges appear (m)', 'Earlier warning', 'Later warning'],
  },
  policeLevel: {
    topSpeedKmh: ['Police cruising limit (km/h)', 'Closes faster', 'Easier to outrun'],
    accelMps2: ['Police acceleration (m/s²)', 'Reaches the limit sooner', 'Takes longer to reach the limit'],
    startGapM: ['Initial bumper gap if the run starts at this level (m)', 'Longer head start', 'Shorter head start'],
    catchGapM: ['Bumper gap below which capture time counts (m)', 'Larger capture zone', 'Smaller capture zone'],
    catchHoldSeconds: ['Uninterrupted time inside the capture zone (seconds)', 'More time to recover', 'Captured sooner'],
  },
  scoring: {
    nearGap: ['Maximum side clearance for a scoring pass (m)', 'Wider passes score', 'Only closer passes score'],
    minPassKmh: ['Required speed advantage for a scoring pass (km/h)', 'Requires a faster overtake', 'Slower overtakes qualify'],
    closenessMin: points('Points at maximum clearance'),
    closenessMax: points('Points at zero clearance'),
    speedStartKmh: threshold('Speed bonus begins'),
    speedMax: points('Speed bonus at top speed'),
    manualPercent: points('Manual gearbox bonus (%)'),
    assistsOffPercent: points('Bonus for driving without assists (%)'),
    streakBonusPerPass: points('Flat bonus per consecutive pass after the first'),
    slowSeconds: ['Grace below nearby traffic speed (seconds)', 'More time to recover', 'Breaks the streak sooner'],
    ahead: ['Adjacent lane traffic ahead (m)', 'Includes cars farther ahead', 'Uses nearer cars ahead'],
    popupSeconds: duration('Score message'),
    popupLimit: ['Maximum simultaneous score messages', 'Keeps more messages visible', 'Clears older messages sooner'],
    debugStep: ['Points per debug score adjustment', 'Larger jumps', 'Finer adjustments'],
  },
  lights: {
    running: light('Rear LEDs while cruising'),
    braking: light('Rear LEDs at full brake'),
    lensGlow: light('Brake lens glow'),
    lensOpacityBoost: ['Extra brake lens opacity', 'More solid lenses under braking', 'More transparent lenses under braking'],
  },
};

const rates = { fov: 'Lens widening', back: 'Chase pullback', eyeBack: 'Head pullback',
  pitch: 'Head pitch', blur: 'Blur', overdrive: 'Overdrive strength' };
const bounds = {
  platoonSize: ['cars per group', 'Larger groups', 'Smaller groups'],
  hardInterval: ['seconds between Hard starts', 'Hard sections farther apart', 'Hard sections closer together'],
  between: ['seconds between groups', 'Longer gaps', 'Shorter gaps'],
  duration: ['section duration in seconds', 'Longer sections', 'Shorter sections'],
  timing: ['fork duration multiplier', 'Longer forks', 'Shorter forks'],
};

export function describe({ parents, key, path, initial }) {
  const group = parents.join('.');
  const name = parents.at(-1);
  const n = Number(key) + 1;
  if (group.startsWith('police.levels.')) return groups.policeLevel[key];
  if (group === 'police.thresholds') return ['Score for star ' + n + '. Keep thresholds in order.', 'Earned later', 'Earned sooner'];
  if (group === 'police.stars') return ['Star position from the ' + key + ' edge', 'Use a CSS length or percentage.'];
  if (group === 'camera.highSpeed.rates') return [rates[key] + ' change limit per second', 'Can change faster', 'Eases toward the target more slowly'];
  if (group.startsWith('traffic.vehicles.')) return groups.vehicle[key];
  if (group.startsWith('traffic.sections.') && parents.length === 3) return groups.section[key];
  if (group.startsWith('cluster.positions.')) return groups.position[key];
  if (group.startsWith('sound.manual.')) return groups.effect[key];
  if (group === 'cockpit.hands.left' || group === 'cockpit.hands.right') return groups.grip[key];
  if (group.startsWith('cockpit.hands.curl.')) return [name + ' joint ' + n + ', counting from the palm (°)', 'Bends the joint more', 'Straightens the joint'];
  if (parents[0] === 'wind' && ['shakeCurve', 'fineCurve'].includes(parents[1])) {
    return key === '0' ? ['Speed of this vibration point (km/h). Keep speeds in order.', 'Moves the point to a higher speed', 'Moves the point to a lower speed']
      : amount((parents[1] === 'shakeCurve' ? 'Base' : 'Fine') + ' vibration at point ' + (Number(name) + 1));
  }
  if (bounds[name]) {
    const [what, up, down] = bounds[name];
    return [(key === '0' ? 'Minimum ' : 'Maximum ') + what, up, down];
  }
  if (group === 'wind' && key === 'color') return packedColour('Wind streak colour');
  switch (name) {
    case 'redlineKmh': case 'gearSpeedsKmh':
      return [(name === 'gearSpeedsKmh' ? 'Audio only. ' : '') + 'Gear ' + n + ' speed at redline (km/h)', 'Taller gear, fewer revs at the same speed', 'Shorter gear, reaches redline sooner'];
    case 'harmonics': return volume('Exhaust harmonic ' + n + ' at ' + n + '× crank frequency');
    case 'gloveTint': case 'sleeveTint':
      return light(['Red', 'Green', 'Blue'][key] + ' channel of the ' + (name === 'gloveTint' ? 'glove' : 'sleeve') + ' tint');
    case 'elbow': return ['Elbow position relative to the hub (m)', ['Right', 'Up', 'Toward the driver'][key], ['Left', 'Down', 'Away from the driver'][key]];
    case 'spreadDeg': return [ ['Thumb', 'Index finger', 'Middle finger', 'Ring finger', 'Little finger'][key] + ' spread at the palm (°)', 'Rotates toward positive spread', 'Rotates toward negative spread'];
    case 'stepDeg': return size('Hand travel around the wheel on grip change ' + n + ' (°)');
    case 'pull': return amount('Hand pull toward the driver on grip change ' + n + ' (m)');
    case 'shakeX': case 'shakeY':
      return key === '0' ? ['Blend between two vibration waves', 'Favours the first wave', 'Favours the second wave']
        : ['Frequency multiplier for wave ' + key, 'Faster vibration', 'Slower vibration'];
    case 'paints': return packedColour('Traffic paint ' + n);
    case 'order': return ['Section ' + n + ' in the automatic cycle', 'Enter a section key such as easy, medium or hard.'];
  }

  const help = groups[group]?.[key];
  if (help && group === 'sound' && Object.hasOwn(gears, key)) return ['Automatic engine sound only. ' + help[0], ...help.slice(1)];
  return help ?? [path, 'File value ' + initial];
}

