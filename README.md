# Hesination · Highway drive

From this folder run `npm run dev` and open the local URL Vite prints.
If you copy the project to another machine, run `npm ci` first.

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

Press **M** to mute or unmute all sound. Audio starts with the first driving
key or click. **SFX volume** adjusts the gearbox and limiter pops.
Passing with less than 0.3 m of side clearance gives the camera a small kick.

Pass within one metre of a vehicle at a closing speed of at least 15 km/h
to earn 100 points when your rear bumper clears it. Another near miss within
4.8 seconds increases the multiplier and resets the countdown. If the
timer runs out, your score stays and the next chain starts at ×1.

A collision with traffic freezes the view. After 0.6 seconds, press **R**
to start a fresh run. **P** toggles the current pattern, including on the
crash frame. **L** shows the planned routes. For a full-throttle run, hold
**W** and steer along **blue** from the approach through each fork. On the
other routes, orange marks braking. The lines rejoin near lane centres,
but arriving at a different speed can change which turns you can make.
The overlays and manual selection persist across restarts.

### Traffic sections

| Key | Section | Time | Cars per 100 m | Standard routes | Side clearance | Target rhythm |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Easy | 10–15 s | 4.7 | 3 | 1 m | Full throttle |
| 2 | Medium | 20–30 s | 7.9 | 2 | 0.6 m | Brake about every 5 s |
| 3 | Hard | 8–12 s | 12.6 | 2 | 0.4 m | Brake about every 2 s |

The default cycle runs Easy → Medium → Hard → Easy. The timer counts active
play time even below the 140 km/h flow. Hard starts are 30–60 seconds apart.
Density and clearance blend around boundaries. When arrival times change,
existing cars keep their positions relative to one another. The planner
uses the new timing when adding more forks.

**1**, **2** and **3** lock a section for practice. **4** selects Mix. Each
new stretch picks a different difficulty at the next junction, keeping Medium
between Easy and Hard on the way up. **0** returns to the live automatic
schedule. The debug key guide highlights the active mode. Switching modes clears traffic and gives you a fresh
approach without resetting speed or score. At 325 km/h the approach grows
to 86.8 m. Below traffic speed the next pack arrives when you start gaining again.

NPCs vary by up to 50 cm from their lane centre. Short splits are possible.
After the clear approach, an offset car closes each divider within 1.5 s
at top speed, including across forks. The outside edges have a separate
5.6 s limit. These are clear intervals between collision zones, measured
at 325 km/h against traffic moving at 140 km/h.

After the approach you pass roughly 2.4, 1.85 and 2.5 cars per second
on the standard Easy, Medium and Hard routes respectively. Mix uses
the same settings for each stretch. The blue line follows the middle
crossing in Easy. Medium and Hard have an extra full-throttle line with
a 20 cm planning margin. Expect to encounter more cars per second on it.

The planner simulates steering and braking separately for each route. A car
must separate neighbouring standard routes. Each route has its own steering targets
and timing. The routes rejoin near lane centres. Traffic counts are targets. Cars
that close a divider can also separate routes and take priority over the
density target.
The lines show planned options from that approach. They cannot correct a
missed turn. Braking frequency is a target, and cutting close may save a lift.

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
- `traffic.cruiseKmh` sets the shared NPC speed. Keep it below the rolling start speed.
- `traffic.sections` contains each duration range, density, margin, route
  count, timing range and brake interval. `approachKmh`
  is the planned speed above traffic after braking.
- `traffic.hardInterval` controls the range between Hard starts.
  `traffic.transitionSeconds` controls blending around boundaries.
- `traffic.laneOffset` sets the maximum lateral offset in metres. Keep it
  at least 0.30 m so both car types can block a divider.
- `traffic.maxSplitSeconds` sets the maximum clear time on a divider.
  Shortening it from 1.5 toward 1.0 can require more cars and tighter
  route clearances. The planner can use Medium or Hard margins on retries.
- `traffic.maxEdgeSeconds` sets the equivalent limit at each steering stop.
- `traffic.chaos` varies placement within the space left by the routes.
- `rules` sets the collision margins, pass threshold, scoring, combo window and restart delay.
- `lights` adjusts rear LED and lens intensity.

- Increase `turnInTime` for a slower steering response. Reduce `returnTime` for quicker recovery.
- Increase `lateralSpeed` to cross lanes faster. Increase `highSpeedFade` for finer control at speed.
- Adjust `brakeDeceleration` for stopping power and `brakeTime` for how quickly it builds.
- Adjust `rollDeg` and `pitchDeg` for visible weight transfer.
- Reduce `followTime` for a tighter camera. Set `wind.shake` to 0 to remove vibration.
- The base vertical FOV widens from 55° to 78° at 325 km/h. Tune the acceleration and braking response with `kickFov`, `brakeFov`, `throttleBack` and `brakeIn`.
- `wind.startKmh` controls the onset of shake and air streaks. `wind.count` controls their density.
- `sound.master` controls total volume. `sound.windLevel` and `sound.windCurve` shape the rush of air.
- `sound.manual` controls the clunk, grind, exhaust pops and engine response to actual RPM
  and ignition cuts. Auto keeps its own simulated gear and RPM sound.
- `camera.passKick` scales the brief vertical kick. Setting `wind.shake` to zero
  disables it along with normal camera vibration.

Run `node scripts/straight.js` to drive each divider and both edges at
top speed without steering. It reports survival from launch (including
the 86.8 m approach) and mean score for 128 seeds per line and section.
The cutoff is 60 s. Set `TRAFFIC_SEEDS` to change the sample size.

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

The [2021 Mercedes-Benz AMG GT Black Series](https://sketchfab.com/3d-models/2021-mercedes-benz-amg-gt-black-series-df992f65277e4865a2531408a6f7c096)
by Ddiaz Design is supplied under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).
The original GLB is unchanged. The renderer adjusts scale, orientation,
materials and animation at runtime.

Press **C** for cockpit view. The gloved hands hold the wheel near 10 and 2
and change grips one at a time on tight turns. **K** highlights the steering
wheel and its axis for inspection. Press **U** to hide or restore the HUD.

[Hand With Gloves](https://sketchfab.com/3d-models/hand-with-gloves-5a6a434b8ec943ffacc581358781eecb)
by [JUST](https://sketchfab.com/teenjust500) is supplied under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The original
GLB is unchanged. The game uses the gloves and sleeves, poses the fingers
and solves the arm movement at runtime.
