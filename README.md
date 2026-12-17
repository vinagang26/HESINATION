# Hesination · Highway drive

From this folder run `npm run dev` and open the local URL Vite prints.
If you copy the project to another machine, run `npm ci` first.

Runs start at 200 km/h with 68 metres of clear road ahead.
Hold **W** to accelerate or **S** to brake. S takes priority. Release both
to coast. Use **A / D** for continuous steering. Release to straighten
at the current lateral position. Steering eases off near the guardrails.
Press **M** to mute or unmute the engine and wind. Audio starts with the
first driving key or click.

Pass within one metre of a vehicle at a closing speed of at least 15 km/h
to earn 100 points when your rear bumper clears it. Another near miss within
4.8 seconds increases the multiplier and refills the countdown bar. If the
bar runs out, your score stays and the next chain starts at ×1.

A collision with traffic freezes the view. After 0.6 seconds, press **R**
to start a fresh run. **P** toggles the current pattern, including on the
crash frame. **L** shows all planned routes. Follow one colour through a
fork. Orange marks braking. Pick any colour again where the paths rejoin.
The overlays and manual selection persist across restarts.

### Traffic sections

| Key | Section | Time | Cars per 100 m | Routes | Side clearance | Target rhythm |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Easy | 10–15 s | 4.3 | 3 | 1 m | Full throttle |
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
schedule. The key guide above the speedometer highlights the active mode. Switching modes clears traffic and gives you a fresh
approach without resetting speed or score. Below traffic speed the next
pack arrives when you start gaining again.

NPCs stay within 18 cm of their lane centre. Longitudinal gaps vary
independently by lane. The density targets account for closing speed, so
after the approach you pass roughly 1.7, 1.85 and 2.5 cars per second
on the planned Easy, Medium and Hard routes respectively. Mix uses
the same settings for each stretch.

The planner simulates steering and braking separately for each route. A car
must separate neighbouring routes. Each route has its own steering targets
and timing. The next junction can be anywhere across the road. Traffic counts
are targets. The generator can leave space empty to protect every route.
The lines show planned options from that approach. They cannot correct a
missed turn. Braking frequency is a target, and cutting close may save a lift.

Edit **src/config.js** while the dev server is running. Handling and camera
adjustments apply live. Reload to regenerate all traffic with new settings.

- `laneCount` sets the highway width. The driving line is tuned for four lanes.
- `traffic.cruiseKmh` sets the shared NPC speed. Keep it below the rolling start speed.
- `traffic.sections` contains each duration range, density, margin, route
  count, timing range and brake interval. `approachKmh`
  is the planned speed above traffic after braking.
- `traffic.hardInterval` controls the range between Hard starts.
  `traffic.transitionSeconds` controls blending around boundaries.
- `traffic.laneOffset` sets the maximum lateral offset in metres.
- `traffic.chaos` varies placement within the space left by the routes.
- `rules` sets the collision margins, pass threshold, scoring, combo window and restart delay.
- `lights` adjusts rear LED and lens intensity.

- Increase `turnInTime` for a slower steering response. Reduce `returnTime` for quicker recovery.
- Increase `lateralSpeed` to cross lanes faster. Increase `highSpeedFade` for finer control at speed.
- Adjust `brakeDeceleration` for stopping power and `brakeTime` for how quickly it builds.
- Adjust `rollDeg` and `pitchDeg` for visible weight transfer.
- Reduce `followTime` for a tighter camera. Set `wind.shake` to 0 to remove vibration.
- The base vertical FOV widens from 55° to 78°. Tune the acceleration and braking response with `kickFov`, `brakeFov`, `throttleBack` and `brakeIn`.
- `wind.startKmh` controls the onset of shake and air streaks. `wind.count` controls their density.
- `sound.master` controls total volume. `sound.windLevel` and `sound.windCurve` shape the rush of air. The simulated gears and RPM affect sound only.

Run `node --test` to check the default traffic settings headlessly with the
game's steering, braking and collisions. Use `TRAFFIC_SEEDS=128 node --test`
for a larger run. Tests check lane containment, encounter rates and mesh
retirement at maximum FOV. They report lane availability from left to right.
At each metre after the first stretch, they check whether the whole player car
fits on the lane centreline without touching an NPC. A clear sample says
nothing about whether a driver can stay in that lane through the next turn.

The [2021 Mercedes-Benz AMG GT Black Series](https://sketchfab.com/3d-models/2021-mercedes-benz-amg-gt-black-series-df992f65277e4865a2531408a6f7c096)
by Ddiaz Design is supplied under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).
The original GLB is unchanged. The renderer adjusts scale, orientation,
materials and animation at runtime.
