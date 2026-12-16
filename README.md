# Hesination · Highway drive

From this folder run `npm run dev` and open the local URL Vite prints.
If you copy the project to another machine, run `npm ci` first.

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
to start a fresh run. Audio mute persists across restarts.

Edit **src/config.js** while the dev server is running. Handling and camera
adjustments apply live. Reload to regenerate all traffic with new settings.

- `laneCount` sets the highway width in lanes. The car starts in the middle lane or just right of center on even-width roads.
- `traffic.density` sets the chance of filling each optional lane. Each group has at least one car and a reachable opening. `traffic.sweepChance` controls how often openings line up diagonally across three or four lanes.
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

The [2021 Mercedes-Benz AMG GT Black Series](https://sketchfab.com/3d-models/2021-mercedes-benz-amg-gt-black-series-df992f65277e4865a2531408a6f7c096)
by Ddiaz Design is supplied under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).
The original GLB is unchanged. The renderer adjusts scale, orientation,
materials and animation at runtime.
