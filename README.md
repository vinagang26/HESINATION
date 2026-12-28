# Hesination · Highway drive

## Run and deploy

On macOS with Node.js and npm installed, double-click `play.command`. It installs
missing dependencies, starts Vite and opens the game in your browser. To start
from a terminal on a fresh checkout, run `npm ci` and then `npm run dev`.

Run `node --test` to check the game. Run `npm run build` to generate `dist/`.
Use `npm run preview` to check that build locally. Drag the entire `dist/`
folder onto Netlify Drop to deploy. Rebuild before each upload.

## Controls

Number shortcuts also work on the numeric keypad.

| Key | Action |
| --- | --- |
| W / S | Accelerate / brake. Release both to coast. |
| A / D | Steer left / right. |
| Q / E | Shift down / up in Manual. |
| M | Mute or restore sound. |
| C | Switch between chase and cockpit views. |
| R | Retry immediately after capture or after the crash delay. |
| Esc | Pause, return from Settings to the pause menu, or resume. |
| ↑ / ↓ and Enter | Select and activate a pause menu item. Continue resumes the run. Back starts a fresh run. |
| U | Hide or show the HUD. |
| F | Toggle performance stats and the shortcut guide. |
| L / P | Toggle planned routes / current traffic pattern. |
| K | Highlight the steering wheel and its axis. |
| 0 / 1 / 2 / 3 / 4 | Select Auto / Easy / Medium / Hard / Mix traffic. |
| 5 / 6 | Toggle motion blur / camera roll. |
| 7 | Toggle the high-speed effect while driving with the F guide visible. |
| [ / ] | In the production build, subtract / add 5,000 points while driving with the F guide visible. This invalidates records. |

### Development server only

| Key | Action |
| --- | --- |
| Backtick (&#96;) | Toggle the tuning panel. Esc also closes it. Close Lab first. |
| B | Open or close Lab. |
| [ / ] | In Lab, cycle backward / forward through variants. Outside Lab, switch to tuning slot A / B even with the panel closed. |
| Enter / X | Promote / discard the active Lab challenger. |
| Enter / Esc | Leave a Lab text field. Esc restores the previous speed in the speed field. |

Horizontal scrolling also cycles Lab variants. Lab reads `lab/variants/*.json`
and appends verdicts to `lab/log.jsonl`.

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

Press **M** to mute or unmute all sound. Audio starts with the first driving
key or click. **SFX volume** adjusts the gearbox, limiter pops and police siren.
Passing with less than 0.3 m of side clearance gives the camera a small kick.

Every run starts with one police star and a 70 m lead. The **COP** readout
shows the bumper gap and whether it is closing or opening. Stars rise with
score and last until retry. A scored pass within 0.8 m slows the cop by
40–60 km/h for 1.5 seconds. Another tight pass refreshes that time.
**NHẬP KHO** requires 0.8 consecutive seconds under 3 m. The cruiser must
be visible, overlap the player's width and have a clear path between bumpers.
Breaking any condition resets the hold. At five stars the cop reaches 380 km/h.

Close by at least 15 km/h and pass within one metre to score when your
rear bumper clears the other vehicle. Each pass earns 100 points plus up
to 150 for clearance (one metre to zero) and 150 for speed (100 to 325 km/h).
Both bonuses scale linearly. A shallow side scrape earns 50 points for
trading paint and costs 10 km/h. Pull more than a metre clear before
trading paint with that car again. Completing a qualifying pass still
earns its own award.

Manual adds 10% and Assists Off adds 20%. Each award uses the lowest
combined percentage driven so far in the run, rounded to whole points.
A streak counts near misses. It ends after 4.8 seconds without one or
after more than a second below local traffic speed plus 10 km/h.
Breaking a streak or braking leaves your points intact.

The crash summary shows score, time, points per minute and the local
best with its time. Starting in a forced section or adjusting the score
with **[** and **]** in the **F** guide excludes the run from records.
On the development server, Lab and tuning take priority over score shortcuts.

For per-run notifications, listen on `run.scoring` using `addEventListener`.
The `pass` event carries `{ points, clearance, speed }` in `event.detail`,
with metres and player km/h. The `paint` event carries `{ points }`.
The `streakStarted` and `streakBroken` events have no payload.

A crash freezes the view. After 0.6 seconds, click **R Restart** or press **R**
to start a fresh run. Click **Menu** to return to the main menu.
**P** toggles the current pattern, including on the
crash frame. **L** shows the planned routes. For a full-throttle run, hold
**W** and steer along **blue** from the approach through each fork. On the
other routes, orange marks braking. The lines rejoin near lane centres,
but arriving at a different speed can change which turns you can make.
The overlays and manual selection persist across restarts.

### Traffic sections

| Key | Section | Time | NPC km/h | Target per 100 m | Headway | Between groups | Minimum gap | Trucks and buses |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Easy | 10–15 s | 140 | 2.1 | 2.2 s | 3.5–8 s | 30 m | 5% |
| 2 | Medium | 20–30 s | 110 | 3.9 | 1.6 s | 2.5–5 s | 20 m | 8% |
| 3 | Hard | 8–12 s | 100 | 4.7 | 1.4 s | 2–3.5 s | 12 m | 12% |

The default cycle runs Easy → Medium → Hard → Easy. The timer counts active
play time even below the flow speed. Hard starts are 30–60 seconds apart.
Density and clearance blend around boundaries. The first Easy group after
Hard runs at 120 km/h before returning to 140. A faster follower matches the vehicle ahead before it can consume
the reserved bumper gap.

**1**, **2** and **3** lock a section for practice. **4** selects Mix. Each
new stretch picks a different difficulty at the next junction, keeping Medium
between Easy and Hard on the way up. **0** returns to the live automatic
schedule. Changing modes gives you a clear approach without resetting speed
or score. **L** shows the routes and vehicle classes in chase view.

Each lane draws groups of one to five vehicles. Within a group, the table
gives the arithmetic mean of a log-normal draw. The planner multiplies the
time by the section speed in m/s, applies the floor, then adds both half
lengths to get the centre spacing. The group continues across junctions.
If a car would block a route or hide a hazard, the generator tries other
gaps and positions. Removing an unsafe placement can leave a longer opening
than the sampled interval. A route separator is preferred when space permits.
Among clear layouts the planner favours a passing option, varied lane
openings and fewer long gaps. It never reads score, stars or the cruiser.

The planner runs the driving simulation for each line. Easy has three guided
lines with 1 m side clearance. Medium and Hard have two with 0.6 m and 0.4 m
respectively, and braking cues roughly every five and two seconds. The blue
full-throttle line varies the Easy crossing and sometimes bends toward
the outer divider. It has a 28 cm planning margin across sections.

Visibility uses rays to the centre of the rear roofline against 3D vehicle
boxes. It checks both the lagging chase camera and offset cockpit eye on
the planned lines at least 0.8 seconds before possible bumper contact.
Three more samples check the rear panel behind tall vehicles over the next 0.3 seconds.
The surviving steering inputs already include lateral acceleration, turn-in,
speed fade and yaw. This checks the planned approaches, without assuming the
player can recover from any missed turn. Collision itself remains 2D.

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
- `traffic.baseSpeedMultiplier` scales the section `flowSpeed` in km/h.
  Each entry in `traffic.vehicles` supplies body dimensions and an optional
  `speed` override in km/h. A null value inherits the current section speed.
- `traffic.sections` holds the headway mean, between-group interval, minimum
  gap, heavy share and density. The `approachKmh` setting is the planned
  speed above traffic after braking.
- `traffic.headwaySigma` adjusts the spread of the log-normal draws.
- `traffic.hardInterval` controls the range between Hard starts.
  `traffic.transitionSeconds` controls blending around boundaries.
- `traffic.laneOffset` limits the shift from lane centre in metres.
- `traffic.revealSeconds` sets the minimum warning on both views.
- `rules` sets collision margins, pass thresholds, paint contact limits and effects, and restart delay.
- `scoring` sets awards, setup percentages, streak timing, traffic sampling, popups and the debug step.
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

## Traffic checks and benchmarks

See [the gameplay report](GAMEPLAY-01-02.md) for matched seeds, measurement
definitions and playtest cases. Run `SURVEY=full node scripts/gameplay.js`
for pursuit, recovery, sight and traffic measurements. Use
`TRAFFIC_KMH=400 node scripts/traffic.js` for the higher-speed planner
stress test. This override lives only in the benchmark process.

Run `node scripts/traffic.js` for 200 seeds per mode at default settings
and again with 70% of each section margin and 125% of its density target.
It replays the full-throttle and guided paths at 120 Hz, checks live gaps
and first visibility, and separately brakes to a stop in each fixed section.
The first fork is excluded from density statistics to omit the clear approach.
`rejected` counts failed sight checks across all proposed layouts, including
retries. `omitted` counts gaps longer than the configured rest window after
placements were dropped. Use `CAPACITY=1 node scripts/traffic.js` to measure
sustained density with the budget set to the physical ceiling.

The 200-seed fixed-section runs below use five forks after the initial
approach, starting at 325 km/h. Capacity is measured by saturating the
generator at default margins. It is an estimate for this planner. The
stress run uses narrower margins and can fit more traffic.

| Section | Capacity per 100 m | Default per 100 m | Stress per 100 m | Minimum / median bumper gap | Heavy share | Visibility rejections |
| --- | --- | --- | --- | --- | --- | --- |
| Easy | 2.32 | 2.10 | 2.38 | 30.0 / 153.4 m | 4.9% | 16.4% |
| Medium | 4.12 | 3.86 | 4.17 | 20.0 / 82.8 m | 8.1% | 51.1% |
| Hard | 4.87 | 4.60 | 4.98 | 12.5 / 69.3 m | 12.0% | 68.3% |

Retries favour sites that leave all routes open. Accepted within-group gaps
averaged 2.37, 1.76 and 1.59 seconds. At default settings, omitted placements
left openings above the usual rest window in 735 of 5,419 Easy gaps, 489 of
4,063 Medium gaps and 686 of 2,998 Hard gaps. The metre floors held throughout.

Run `node scripts/straight.js` to compare straight driving from the normal
200 km/h start, straight driving along the three dividers and both edges
at 325 km/h, and a 325 km/h replay of the blue route. Rates use total
points divided by total minutes driven up to impact or 60 seconds, including
the approach. Set `TRAFFIC_SEEDS` to change the default of 128 seeds per
line and section.

Run `node --test` to check the default traffic settings headlessly with the
game's steering, braking and collisions. Use `TRAFFIC_SEEDS=128 node --test`
for a larger run. The full-throttle tests replay steering at 120 Hz with
no braking or resets at joins. They hold 325 km/h for at least 15 seconds
in Easy, 30 in Medium, 12 in Hard, 30 in Mix and 60 in Auto.
Tests also check lane containment, encounter rates and mesh
retirement at maximum FOV. They report lane availability from left to right.
At each metre after the first stretch, they check whether the whole player car
fits on the lane centreline without touching an NPC. A clear sample says
nothing about whether a driver can stay in that lane through the next turn.

## Project structure

### src/

- `main.js` starts the game and coordinates frames. `clock.js` schedules simulation steps. `input.js` tracks driving keys.
- `config.js` defines tuning defaults. `settings.js` connects preferences to controls and storage.
- `drive.js` simulates handling and gears. `scoring.js` tracks awards and streaks. `sound.js` synthesizes driving audio.
- `police/` tracks the gap and stars, steers the non-colliding cop model and synthesizes its siren. Tune the chase in `config.js` under `police`.
- `traffic.js` runs traffic and collisions. `sections.js` schedules difficulty. `vehicles.js` renders the fleet.
- `path.js` plans forks. `scatter.js` places traffic and checks visibility. `pathOverlay.js` draws routes.
- `highway.js` builds the road. `roadside.js` adds scenery. `lighting.js` sets up rendering and lights.
- `amg.js` loads and animates the car. `rim.js` measures the wheel. `hands.js` poses the driver’s hands and arms.
- `chase.js` positions the chase camera. `cockpit.js` controls the driver’s view. `highSpeed.js` smooths speed effects.
- `speedCues.js` evaluates speed and vibration curves. `wind.js` draws wind effects. `motionBlur.js` applies blur.
- `hud.js` updates instruments, stats and results. `hud.css` styles the HUD and settings.

### src/ui/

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
