# Hesination · Highway drive

## Run and deploy

On macOS with Node.js and npm installed, double-click `play.command`. It installs
missing dependencies, starts Vite and opens the game in your browser. To start
from a terminal on a fresh checkout, run `npm ci` and then `npm run dev`.

Run `node --test` to check the game. Run `npm run build` to generate `dist/`.
Use `npm run preview` to check that build locally. Drag the entire `dist/`
folder onto Netlify Drop to deploy. Rebuild before each upload.

## Game modes

Choose **PLAY** on the animated highway to open the mode menu. Both modes
start at **200 km/h** with the same civilian traffic, Auto sectors, minimap,
handling, transmission, cameras, driving sounds and scoring rules.

- **MAIN** opens with the police fly-by. Press Enter or Space to skip it.
  A crash or capture (**NHẬP KHO**) ends the attempt.
- **ENDLESS** goes straight to driving. There is no police pursuit, siren,
  wanted level or capture. A crash ends the attempt.
- **BACK** or **Esc** returns to the title screen. **SETTINGS** applies to both modes.

**R** retries the same mode without the opening. To switch, choose **Back**
while paused or **Menu** after a crash, then choose **PLAY** again.

Each mode shows its own best score and time during play and on the results
screen. Distance scoring starts fresh in `hesination.best.v2` (Main) and
`hesination.best.endless.v2` (Endless). The previous `hesination.best` and
`hesination.best.endless` values remain untouched. Use the same browser profile,
host and port. If storage is blocked, records last for the current page session.
The live best tracks the time of the last point earned, even with zero passes.
Eligible improvements save on pause, end, restart, menu exit or page hide.
A sudden process kill can lose progress since the last save.

## Controls

Number shortcuts also work on the numeric keypad.

| Key | Action |
| --- | --- |
| W / S | Accelerate / brake. Release both to coast. |
| A / D | Steer left / right. |
| Q / E | Shift down / up in Manual. |
| M | Mute or restore sound. |
| C | Switch between chase and cockpit views. |
| Mouse or ↑ / ↓ then Enter or Space | Select an item on the title screen or mode menu. Enter or Space also skips the Main opening. |
| R | Retry the selected mode immediately after capture or after the crash delay. |
| Esc | Back out of mode selection or Settings. While driving, pause or resume. |
| ↑ / ↓ and Enter | Choose Continue, Back to the title screen, or Settings while paused. |
| U | Hide or show the HUD. |
| F | Toggle performance stats and the shortcut guide. |
| L / P | Toggle planned routes / current traffic pattern. |
| K | Highlight the steering wheel and its axis. |
| 0 / 1 / 2 / 3 | Select Auto / Flat Out / Medium Dense / Dense traffic. |
| 5 / 6 | Toggle motion blur / camera roll. |
| 7 | Toggle the high-speed effect while driving with the F guide visible. |
| [ / ] | In the production build, subtract / add 5,000 points while driving with the F guide visible. This invalidates records. |

### Development server only

| Key | Action |
| --- | --- |
| Backtick (&#96;) | Toggle the tuning panel. Esc also closes it. Close Lab first. |
| B | Open Driving Lab from a run. Choose Pursuit Lab for isolated experiments. B closes Pursuit or returns to an active Driving Lab trial. |
| [ / ] | Step one frame in Pursuit replay. Cycle variants in Driving Lab. Outside Lab, switch tuning slots A / B. |
| Esc / R | In Pursuit Lab, pause or resume locally / retry the scenario. In a seed field, Esc cancels the edit and Enter applies a changed seed with a fresh run. |
| Space | Enter Pursuit replay paused, then play or pause. Play at the end restarts at the first retained frame. |
| Enter / X | Promote / discard the active Driving Lab challenger. |
| Enter / Esc | Leave a Lab text field. Esc restores the previous speed in the speed field. |

Horizontal scrolling cycles Driving Lab variants. Driving Lab reads
`lab/variants/*.json` and appends verdicts to `lab/log.jsonl`.
Pursuit Lab has ten repeatable scenarios, six cameras, a 5–20 s replay,
seekable events, AI overlays and provisional **FEINT** diagnostics. Use
**Exact reproduction** before comparing an officer or a steering change.
Vehicle and driver slider edits apply on **Retry**. See the
[Pursuit Lab guide](GAMEPLAY-05B.md) and [playtest steps](PLAYTEST-05B-PURSUIT-LAB.md).

## Driving and scoring

Runs start at 200 km/h with 68 metres of clear road ahead. Top speed is
**325 km/h**. Extra power fades in above 200 km/h. From rest in Auto,
the car reaches 200 in 8.275 seconds and 325 in about 29 seconds.
Hold **W** to accelerate or **S** to brake. S takes priority. Release both
to coast. Use **A / D** for continuous steering. Release to straighten
at the current lateral position. Steering eases off near the guardrails.

The game saves **Transmission** and **Assists** independently. Auto and
Assists On are the defaults. Manual starts in fifth at 200 km/h. Press **E**
to shift up or **Q** to shift down. The gearbox blocks downshifts that
would exceed 7,200 RPM and grinds on a refused downshift. Each shift cuts
power for 180 ms. Listen for the clunk and feel the kick as power returns.
Shifting early adds 300 ms to the pending shift and makes the gears grind.
Manual acceleration eases off over the last 2 km/h of each gear. Hold
the limiter and speed stays steady while the exhaust pops. Shift up
to keep accelerating.
The arc above speed and gear tracks RPM in both transmissions, brightens
near redline and flashes at the limiter. In Manual the tick marks where
the next gear matches the current gear's pull, or redline if it never
catches up. Only the tick disappears in seventh.

With Assists Off, holding a hard turn above 150 km/h can slide the rear out.
Tap the opposite direction to catch it. Short steering taps stay precise.

The view widens and pulls back smoothly from 290 to 318 km/h. Accelerating
adds to both effects above 150 km/h. Overdrive builds from 300 to 325 km/h.
**High-speed effect** scales these effects and defaults to 100%. **Motion blur**
defaults to 60%. Set it to 0% to skip the blur pass entirely.
While the **F** guide is visible, **7** toggles the high-speed effect without
changing saved settings.

Press **M** to mute or unmute all sound. Audio starts when you select a mode.
**SFX volume** adjusts the gearbox, limiter pops and Main's police siren.
Passing with less than 0.3 m of side clearance gives the camera a small kick.

Every **Main** run starts with one star and a 70 m lead. The patrol
uses its own steering, throttle and brake inputs. It can take a different
opening, brake behind a truck, pass you or miss a turn. A tight pass earns
points. Any time you gain comes from the driving itself.

**COP** shows proximity and whether the cruiser is closing, falling back,
alongside or ahead. At one star it can reach 335 km/h. At five it can
reach 380 km/h. Stars rise with score and last until retry. **NHẬP KHO**
requires 0.8 uninterrupted seconds with the cruiser behind, less than
3 m between bumpers, overlapping widths and a clear corridor. Contact
alone cannot end the run. Turning the camera or hiding the HUD has no
effect on capture. See [the patrol playtest guide](GAMEPLAY-05.md).

Both modes earn **1 point per forward metre strictly above 140 km/h**.
At or below the limit, the distance counter waits and keeps partial credit.
Only a fresh attempt resets it. The speed test uses unrounded speed, so the
cluster may still show 140 when you have just crossed the limit. Distance
earns no streak, popup or bonus. Main checks the combined score each tick
at 0 / 6,000 / 15,000 / 30,000 / 50,000. Slowing down does not end pursuit.

Close by at least 15 km/h and pass within one metre to score when your
rear bumper clears the other vehicle. In both modes, clearance earns 10–100 points,
with tighter passes worth more. Speed adds up to 50 points from 150 to
325 km/h. Manual adds 10% and Assists Off adds 20% at the time of the pass.
A scrape breaks the streak and earns no pass points. Driving below nearby
traffic speed for a second also breaks the streak. You keep earned points.

**CRASH** and **NHẬP KHO** show the total, distance **points**, pass points,
time, combined points per minute and the local best with its time. Debug
adjustments appear separately. Forced sectors (even after returning to Auto),
score adjustments, altered distance rules, tuned pass awards and Lab trials
are ineligible. An earlier eligible best already saved stays intact.
On the development server, Lab and tuning take priority over score shortcuts.

For per-run notifications, listen on `run.scoring` using `addEventListener`.
The `pass` event carries `{ points, clearance, speed }` in `event.detail`,
with metres and player km/h. The `streakStarted` and `streakBroken` events have no payload.

A crash freezes the view. After 0.6 seconds, click **R Restart** or press **R**
to start a fresh run. Click **Menu** to return to the main menu.
**P** toggles the current pattern, including on the
crash frame. **L** shows planned lines and vehicle classes in chase view.
Blue means throttle, pale yellow means lift and orange means brake. A line
shows one simulated arrival. If you arrive later, time your turn from the
moving cars. **F** shows the sector name and shortcuts. These overlays
and your manual selection persist across restarts.

### Traffic sectors

| Key | Sector | Length in Auto | Cruise km/h | Target per 100 m | Minimum bumper gap | Heavy share target |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| 1 | Flat Out | 1,500–3,000 m | 140 | 2.1 | 30 m | 5% |
| 2 | Medium Dense | 1,000–2,000 m | 110 | 3.9 | 20 m | 8% |
| 3 | Dense | 600–1,200 m | 100 | 4.7 | 12 m | 12% |

**0** follows the road odometer. A new Auto run starts in Flat Out or
Medium Dense. Every join can occur, including one repeat in a row.
Selection uses its own random stream. Stopping freezes sector progress
while civilians continue driving. Manual keys start a fresh approach
without resetting the score, clock or car. Returning to Auto resumes at
the current road distance. Sectors are independent of game difficulty.

Flat Out keeps a maximum-speed line open. In Medium Dense, set up early
for an offset pair or lift for a different line. Dense can put the next
opening across the road with too little time to cross at full speed.
Brake before the first group and turn as you clear its rear. The planner
simulates the actual car, including yaw and lateral momentum, and checks
moving sightlines from chase and cockpit. Only the debug guide shows routes.
Traffic never reads points, heat, police pressure or previous crashes.

The bottom-left circle shows 360 m of upcoming road. From the white marker,
read upward. Green indicates flow, amber indicates denser traffic and red
indicates congestion. Colours follow local spacing, occupied lanes, speed
and density. Use the road itself to time your braking. Hide the map with
the HUD using **U**. It clears on crash, capture and menu, and hides on pause.

## Tuning

Edit **src/config.js** while the dev server is running. Handling and camera
adjustments apply live. Reload to regenerate all traffic with new settings.

- `handling.topSpeedKmh` sets the limiter. Keep `referenceKmh` fixed to
  preserve the original drag, steering, FOV and wind through `boostStartKmh`.
- `handling.gearbox` sets each gear's redline speed, shift points, manual pull,
  shift and grind timing, engagement kick, blip RPM, limiter taper and pop timing.
- `cluster` sizes and positions the instruments. `cluster.arc` controls the SVG
  segment count, tick placement and redline glow. The artwork lives in
  `public/hud/`. The mask and edge share `panel-shape.svg`. Adjust
  `cluster.positions` for percentages from `cluster-layout.svg` and `cluster.panel` for glass. Glass is on
  by default. Switch it off in Settings for a flat background. Press **F**
  while driving to compare frame times.
- `handling.oversteer` sets the speed and steering thresholds, slide and recovery.
- `laneCount` sets the highway width. The driving line is tuned for four lanes.
- `traffic.sections.flatOut`, `mediumDense` and `dense` hold length ranges
  (`metres`), selection `weight`, density, following gaps, truck share,
  `threadChance`, `requiredShare`, `liftChance`, `brakeChance` and the
  spacing between successive openings (`brakeSpacing` in metres).
- `traffic.transitionMetres` blends neighbouring profiles. `flowStepKmh`
  limits how quickly the base cruise changes. `speedVariationKmh` and
  `heavySlowKmh` vary individual cruise speeds. An explicit vehicle-class
  speed overrides inheritance. `followDecel` and `followAccel` tune following.
- `traffic.threadClearance` gives the nominal side gap range in metres.
  `reactionSeconds`, `brakeReserve`, `sightMetres`, `revealSeconds`,
  `sightPadding` and `panelWindow` govern approach and visibility checks.
- Restart for a comparable road after changing traffic. Existing vehicles
  and queued boundaries are retained during live edits. Geometry changes
  need a reload. The backtick panel marks cached values.
- `traffic.minimap` updates live. Adjust size, left and bottom offsets in
  pixels, three hex colours, lookahead and window in metres, sensitivity,
  smoothing and redraw rate. The HUD limits the diameter on smaller screens.
- `rules` sets collision margins, pass thresholds, paint contact limits and effects, and restart delay.
- In the backtick panel, search for `scoring.distance`. Both
  `distancePointsPerMetre` (1) and `distanceThresholdKmh` (140) apply on the
  next tick. Existing points and fractional credit keep their original value.
  Restore defaults and retry for a record-eligible attempt.
- `police.driver` adjusts observation, prediction, commitment and recovery live.
  Start with `reactionSeconds`, `commitmentSeconds` and `risk`. Change
  `police.patrol` and retry for vehicle handling. `police.levels` sets
  performance, initial leads and capture thresholds. The driver's skill
  stays independent of stars. In development, **F** shows patrol speed,
  the current decision, target lateral position and pedal.
- `lights` adjusts rear LED and lens intensity.

- Increase `turnInTime` for a slower steering response. Reduce `returnTime` for quicker recovery.
- Increase `lateralSpeed` to cross lanes faster. Increase `highSpeedFade` for finer control at speed.
- Adjust `brakeDeceleration` for stopping power and `brakeTime` for how quickly it builds.
- Adjust `rollDeg` and `pitchDeg` for visible weight transfer.
- Reduce `followTime` for a tighter camera. Set `wind.shake` to 0 to remove vibration.
- The base vertical FOV widens from 55° to 78° at 325 km/h. Tune the acceleration and braking response with `kickFov`, `brakeFov`, `throttleBack` and `brakeIn`.
- `camera.blur.maxHeight` caps smear as a share of screen height. The default is 144 pixels at 1080p.
- `sound.thump.enabled` adds a low thump when pressing W, scaled by the speed knee. Defaults to off.
- `camera.highSpeed` controls the speed curves, acceleration response and rate limits. `camera.maxFov` limits both views after all offsets.
- `wind.startKmh` sets when chase streaks appear. Cockpit streaks fade in from
  200 km/h and the monochrome vignette from 220 km/h. Both reach full strength
  at 325 km/h independently of overdrive. Tune `wind.cockpitStreaks` and `camera.vignette`.
- `wind.shakeCurve` and `wind.fineCurve` pair speed in km/h with vibration strength.
  `wind.fineAmplitude` sets the maximum travel of the 22 Hz vibration relative to `wind.shake`.
- `camera.blur.trafficStrength` keeps vehicle blur at 30% of the normal length.
  The mask extends one metre past each outer lane line and covers heights above
  0.25 m and below 6 m to exclude the road, guardrails and overhead lamps.
- `sound.master` controls total volume. `sound.windLevel` and `sound.windCurve` shape the rush of air.
- `sound.manual` controls the clunk, grind, exhaust pops and engine response to actual RPM
  and ignition cuts. Auto keeps its own simulated gear and RPM sound.
- `camera.passKick` scales the brief vertical kick. Setting `wind.shake` to zero
  disables it along with normal camera vibration.

## Distance scoring checks · 04B.1

Drive integrates longitudinal movement separately from sideways travel.
Traffic checks the supplied step against Drive’s unrounded increment and
deducts any backward police correction. Contact speed changes take effect
on the next movement. The terminal tick counts once. Menus, pauses, replay
playback and time after a crash or arrest add nothing.

At a crossing, assume linear speed and a constant forward share during
the tick. Multiply the corrected displacement by the area above the speed
cutoff in time (integrate **full** speed only while speeding), divided by
the full speed integral. A crossing at a single endpoint has zero duration.
Accumulate fractional points, flooring with a 1e-9 point allowance at whole
boundaries. Retain the residual so repeated crossings cannot compound rounding.

Run `node --test test/distance.test.js`. At 30, 60, 120 and 240 Hz the
steady-speed fixtures yield 2,000 at 200 km/h for 36 s, 5,000 at 300 for
60 s and 6,500 at 325 for 72 s. The tolerance of 1e-8 point covers floating
point accumulation across tens of thousands of additions, far below one
displayed point. Speed ramps use identical prescribed motion. Real drives
always use 120 Hz, and changing the physics timestep can change the trajectory.

For the seeded comparison run
`SCENARIO=launch,exact TRAFFIC_SEEDS=32 DETAIL=1 node scripts/gameplay.js`.
Across these 64 planned drives capped at 60 s, distance supplied 237,856 of
303,527 points (78.4%). Compared with 5b7134f, two-star runs rose from 0 to
21 and captures from 34 to 35. Launch seed 29 reached 6,000 at 51.09 s
and ended in capture at 56.90 s. With distance disabled it survived the cap.
These are scripted outcomes. Developer review is pending for pass value,
star pacing and how easy it is to read the two subtotals.

## Traffic checks and benchmarks

See [traffic results](GAMEPLAY-01-02.md) and [physical pursuit results](GAMEPLAY-05.md)
for measurements and caveats.
These diagnostics run under Node only. The `POLICE` flag controls the replay
script independently of the mode selected in the browser.

```sh
npm test
npm run build
TRAFFIC_SEEDS=128 node --test test/traffic.test.js test/police.test.js test/sectors.test.js
node scripts/pursuit-bench.js
LONG_SECONDS=1200 node --expose-gc scripts/pursuit-bench.js
node scripts/pursuit-browser.js
node scripts/straight.js
node scripts/traffic.js
TRAFFIC_KMH=400 node scripts/traffic.js
DETAIL=1 node scripts/sectors.js
SURVEY=full SCENARIO=launch,exact,brake node scripts/gameplay.js
POLICE=0 SCENARIO=early,late,recover,correct node scripts/gameplay.js
SECTION=dense SEED=14 DETAIL=1 SCENARIO=exact node scripts/gameplay.js
```

The 200-seed traffic benchmark replays the reference and alternate routes
at 120 Hz, then repeats with 125% density and 70% ordinary clearance.
It checks live spacing, first reveal, impact, paint and a separate emergency
stop. Only Flat Out requires a continuous 325 or 400 km/h replay. The
400 km/h override is process-local. The normal driving limit stays 325.
The straight benchmark compares fixed lateral positions with planned inputs.

The sector survey checks adjacent pairs against body width, longitudinal
overlap and real driving inputs. `SCENARIO=exact` follows all planned pedals.
`flatPedal` ignores lifts and brakes. `brake` alternates available paths.
`SECTION=dense` starts with the normal score. `SCENARIO=dense` starts
at three stars. `POLICE=0` isolates the road. Set `TRAFFIC_SEEDS`,
`GAMEPLAY_SECONDS` and `SEED` for reproducible comparisons.

## Project structure

### src/

- `main.js` starts the game and coordinates frames. `clock.js` schedules simulation steps. `input.js` tracks driving keys.
- `config.js` defines tuning defaults. `settings.js` connects preferences to controls and storage.
- `drive.js` simulates handling and gears. `scoring.js` tracks awards and streaks. `sound.js` synthesizes driving audio.
- `game/` owns mode selection, state transitions, the opening and shared attempt setup.
- `police/` runs the patrol Drive, perception, route selection, control, contact, capture, model and siren. Tune the chase in `config.js` under `police`.
- `collision.js` measures oriented body clearance. `traffic.js` coordinates traffic and collisions. `sections.js` schedules distance-based sectors. `vehicles.js` renders the fleet.
- `path.js` plans forks. `scatter.js` places traffic and checks visibility. `pathOverlay.js` draws routes.
- `highway.js` builds the road. `roadside.js` adds scenery. `lighting.js` sets up rendering and lights.
- `amg.js` loads and animates the car. `rim.js` measures the wheel. `hands.js` poses the driver’s hands and arms.
- `chase.js` positions the chase camera. `cockpit.js` controls the driver’s view. `highSpeed.js` smooths speed effects.
- `speedCues.js` evaluates speed and vibration curves. `wind.js` draws wind effects. `motionBlur.js` applies blur.
- `hud.js` updates instruments, stats and results. `hud.css` styles the HUD and settings.

### src/ui/

- `menu.js` handles the title and mode menus and the opening skip.
- `trafficMap.js` samples local congestion and draws the circular road preview.
- `pauseMenu.js` handles pause state and navigation. `pauseMenu.css` styles the menu.

### src/dev/

- `devPanel.js` builds the tuning panel. `configWalker.js` enumerates tunable fields. `configHelp.js` describes them.
- `feelMacros.js` groups related adjustments. `abSlots.js` manages comparison slots and presets.

### src/lab/

- `labUI.js` handles Lab controls. `labState.js` tracks comparisons. `variantLoader.js` applies overrides before startup.
- `labCourse.js` creates repeatable drives. `verdictLog.js` sends decisions to the local Vite server.

## Credits

The [2021 Mercedes-Benz AMG GT Black Series](https://sketchfab.com/3d-models/2021-mercedes-benz-amg-gt-black-series-df992f65277e4865a2531408a6f7c096)
by Ddiaz Design is supplied under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).
The original GLB is unchanged. The renderer adjusts scale, orientation,
materials and animation at runtime.

[Hand With Gloves](https://sketchfab.com/3d-models/hand-with-gloves-5a6a434b8ec943ffacc581358781eecb)
by JUST ([@teenjust500](https://sketchfab.com/teenjust500)), licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The original
GLB is unchanged. The game uses the gloves and sleeves, poses the fingers
and solves the arm movement at runtime.

Inter by The Inter Project Authors is licensed under the [SIL Open Font License 1.1](public/fonts/Inter-LICENSE.txt).
