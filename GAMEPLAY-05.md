# HESINATION · 05 · Independent patrol

**Implemented on local main over 5486107. Awaiting developer playtesting.** One Main cruiser has its own car, limited observations and control inputs. The strongest result is the change during braking. In 64 normal launches, arrests during braking or within three seconds of releasing it fell from **29 to 3**. Pressure can still be high in open traffic and disappear for the rest of a fast run after a major mistake.

## Main feint timing · local playtest

In Main use **0** for Auto or **3** for Dense. With a patrol close behind, release W briefly and steer toward a plausible opening for about a quarter to a third of a second. Cut back through the other opening, then get back on the gas. Repeat a little earlier and later. Try the same exit directly. Watch for the patrol to keep moving across the road, take a different line, or slow behind a civilian. On a clear stretch keep W down. For a second sell, wait until the patrol has visibly turned back.

The existing 0.44 s confidence-scaled commitment only rejected small reversals across the cruiser. A receding aim could unwind the wheel earlier on the same side. Adding time to that deadline alone had little effect. The tuned driver can now keep the last safe steering target once for up to **50 ms** as a close, observed interception unwinds. The officer must already be moving into a credible projected line. It keeps steering through Drive, uses the normal pedals and cannot renew this delay on the same turn. The route planner checks closing speed, body overlap and momentum. A different reachable opening outside the held line takes precedence even without a speed cap. Finite caps, recovery and close reflexes take priority.

Run `node scripts/main-feint-bench.js` for selected matched examples. The offline player follows the generated approach from the 200 km/h start. Auto transmission, assists on, chase view, officer seed 42, 120 Hz. At the split it releases gas for 48 ticks. The direct control holds neutral steering until the same scheduled exit. Early takes the exit at the start of the lift, the earliest tested opportunity. All three steer to the same opening with feedback. Exit wheel inputs can differ because their positions differ. The script reports signed bumper gap and range at the last common tick for deltas. A horizon gives a lower bound on survival. The 0 ms option keeps safety overrides. The original stock comparison used the pre-edit source separately.

| Encounter | Observations from the beginning of the maneuver |
| --- | --- |
| Auto 474, split index 6, right 30 ticks | Cop steering differs from Direct at #27. Turn #47, lift #47, brake #57, extra steering commitment #67–72. It takes a different reachable opening at #107 under power. Direct and Early caught at #154 and #153. Stock sell caught at #232. Both trials lasted through #306. At #154 the tuned sell gained 2.73 m of range, with 0.03 m less longitudinal gap. A 42-tick cut also worked on stock. |
| Auto 661, right 30 ticks | All three were captured before a clean thread. The sell lasted 224 ticks versus 188 for both direct exits (+0.30 s). The first new turn came late at #103, so the extra time has unclear attribution. |
| Auto 11, full throttle, left 30 ticks | Steering differs at #27. Officer turns at #47. Hold breaks at #106, no braking. Stock and Direct caught at #109, both trials lasted through #181. A 36-tick sell failed. |
| Dense 126, left 42 ticks | At #66 the officer still holds its line. First different command at #73. A closing transfer forces braking and a new line at #76. Gaps after 376 ticks were 33.94 m, 7.53 m direct and 1.46 m early. Traffic amplified the sell on stock too. |
| Dense 207, right 30 ticks | The cop was already braking. Steering diverged at #23, then it aimed right, resumed gas and braked again at #103. Gaps at #306 were 29.14 m, 11.35 m direct and 9.04 m early. Delaying 100 ms reduced the sell result to 16.31 m. |
| Dense 75 and 16 | All three lines on 75 ended within 0.04 m around 49.75 m. The thread alone sufficed. On 16 the 42-tick run involved civilian contact. Neither is clean evidence of a feint benefit. |

The exploratory timing screen used 30, 36, 42, 48 and 54 ticks at 121 split encounters, retaining 562 clean control passes. Captures were 149 on stock, 148 at 50 ms and 148 at 100 ms. Of 350 full-throttle runs at 50 approaches (24 through 60 ticks in steps of six), 286 matched on entry gap, lateral positions, patrol motion, target, deadline and hold with no crash or contact. Captures were 90, 86 and 86. These are selected simulations with repeated roads and fixed horizons. They cannot estimate real player success. In 120 ordinary planned drives (Auto and Dense seeds 1–60, up to 30 s), all three settings produced 13 captures and three contacts. Only two drives used the extra delay. A fully sealed road was tested separately by revealing four moving SUVs during a Dense turn. Braking began on the first processed observation.

Auto seed 12, brake for 320 ticks from launch then accelerate for 110. At 105 km/h keep gas down and steer left/right/left/right for 48/138/126/135 ticks. Fresh targets at #46, #176 and #266 followed the observed lateral trajectory. The officer physically turned into each before the next cut. Separate holds broke at #129, #298 and #417. Continuing left instead gave two breaks. Neutralizing any single leg resulted in capture. Alternating every 6 or 60 ticks broke no holds. This staged clear-road sequence also worked at 0 ms. It establishes neither a high-speed triple in traffic nor a new recognition rule.

## Try this first

1. Start **Main** at 200 km/h. Watch the opening, then check the first pursuit in chase and cockpit. Use Down and the mirror. Check whether the siren, lights and distance make sense when the officer passes. Try pausing during a close approach.
2. Select **3** for Dense. Set up for the first opening and brake before the pack. Compare a clean exit with a late brake, then correct by watching the moving vehicles. Is the officer slowing for the same obstruction? Can you tell which line it chose?
3. In **1** or **2**, lead the cruiser toward one opening, then reverse into a different clear line. Compare a short twitch with a committed move. Look for momentum after the officer changes its mind. Try cruising at the divider and braking hard with an open lane beside you.
4. Let a hold finish, check **NHẬP KHO**, then retry with **R**. Pause, return to the menu, play **Endless** and return to Main. Check both records, the absence of police effects in Endless and the fresh 70 m lead in Main.
5. Repeat in Auto without guides. Record the sector, camera, approximate speed, stars, what the officer did and whether a different player input seemed possible. Please judge readability, intimidation, fairness, enjoyment and desire to retry separately. The automated runs establish none of these.

**F** on the dev server shows patrol speed in km/h, reason, target X in metres and pedal. A late transfer means insufficient estimated time between openings. Committed means a small reversal was discounted. Countersteer and emergency braking override the normal display. **L** shows the civilian generator's reference lines for the player. The officer never sees those lines.

## What changed

| At 5486107 | Current implementation |
| --- | --- |
| Integrated a nonnegative lead, matched at least the player's advance and approached a configured cruise speed. | Both cars advance their own odometers at 120 Hz. Signed separation can change sides. Promotions change the vehicle limit without changing the current lead. |
| A qualifying pass cut 40–60 km/h for 1.5 s, followed by recovery. | The score event has no police listener. There is no pass timer or metres-saved bonus. Scoring and star thresholds are unchanged. |
| Lateral position moved at up to 9 m/s. A civilian overlap hid or faded the cruiser. | A driver steers, lifts, brakes, can slide and countersteers. Oriented bodies settle contact. Only ordinary distance culling and scene depth hide the vehicle. |
| Rear retirement followed the player's cameras. The hold consulted the visibility flag. | Main retains extra physical traffic. Rendering never authorizes an arrest. Proximity, side and ahead indications use measured positions. |

The old tests for a monotonic lead, scripted slowdown, overlap hiding and instantaneous lane selection no longer describe the game. Flat Out seed 22 now survives long enough to score after 25 s. Seed 8 at three stars still covers a zero-award arrest. The obsolete proof based on the fixed 9 m/s lateral speed was removed. The nine-input recovery probe now clones the patrol, tracks, pending observations and contacts as well as the road.

## Execution and decisions

- `game/attempt.js` binds one patrol to Main's `Traffic`. Endless creates none. The menu fly-by is still a presentation model. The game clock and player transmission, assists and handling are unchanged.
- `police/patrol.js` deep-copies handling, including the gearbox arrays and oversteer values. It creates an automatic `Drive` at the rolling speed with a 5 × 2 m body. The same power curve, speed-dependent drag, steering lag, reversal, lateral acceleration, edge limits and slip integration apply to both vehicles. Auto selects gears for the rev model. Only Manual multiplies thrust by gear pull. Seventh is at least 353 km/h at redline and tall enough to keep the patrol below redline at every cap.
- `traffic.js` advances civilians, calls `police/copAI.js` to integrate the last command, resolves contact and reconciles player distance before scoring and player collision checks. A crash cancels any hold. The driver samples the settled world for the next tick. The measured centre offset is player distance minus patrol distance. The rear bumper gap subtracts both half-lengths.
- `police/perception.js` tests three sight lines through vehicle boxes, out to 300 m ahead and 110 m behind. A sample records visible motion and dimensions. A delayed queue and short-lived tracks support extrapolation through occlusion. Plausible sustained lateral motion builds prediction confidence. Reversal or an implausible jump drops it. A separate visible-neighbour check covers 52 m ahead and 14 m behind every tick.
- `police/route.js` projects civilian encounter times, removes occupied lateral intervals and propagates reachable space through successive openings. The estimate uses body width, yaw, momentum, speed fade, steering buildup, available acceleration, uncertainty and risk. It weighs movement, spare room, pursuit alignment and changing lanes. A blocked path or short transfer sets a braking target from remaining room and relative speed.
- `police/driver.js` commits to a line, discounts weak contrary evidence, allows an independent seeded clearance bias and can reconsider. `police/control.js` anticipates lateral stopping, checks flanks and can interrupt with braking. The driver limits sustained lock, allows more during urgent transfers and applies opposite lock to recover. Speed targets only select pedals. The officer receives no player controls, generator plans, score awards or future samples.
- The current score still promotes stars. Driver skill stays fixed. The optional `cop.onManeuver` callback reports turns and lost holds with measured context. No scoring, nitro or official feint verdict is attached.

### Contact, distance and fairness

`collision.js` shares the four separating axes from the player collision test. `police/contact.js` transforms the second heading into its own frame. It uses full body dimensions, stops inward movement on the entry side, constrains a follower behind a leader and applies a small loss once per contact until 0.5 m clearance. A trailing civilian can yield. Player–civilian paint insets and crash rules remain intact. This is a bounded, four-pass kinematic contact solver with no damage or momentum transfer to launch another car.

Capture requires an active unit **behind**, a nonnegative bumper gap strictly below 3 m, overlapping widths, no invalid body overlap and a clear bumper corridor for 96 consecutive ticks. Losing any condition clears the hold. A pass, side contact or camera change cannot finish one. Proximity uses the hypotenuse of lateral offset and unsigned longitudinal clearance. The HUD pulse favours the relevant edge. A cruiser ahead still has audible proximity.

At 270 m behind, the full observation rate halves. Beyond 640 m, pursuit planning and tracking stop. The car continues with physical pedals toward 23 m/s, lane keeping, local reflexes and contacts. Planning resumes inside 540 m. No position reset, offscreen boost or formal escape occurs. In addition to the ordinary road, rear retention extends up to 75 m behind the officer. At extreme distance only the last 800 m behind the player and the officer's local region including 320 m ahead need to persist. The middle can empty. Returning vehicles re-enter at the outer fade edge. Extra trailing bodies are excluded from new road planning. A forced sector reset clears perception and avoids placing a new civilian on an overtaking unit.

## Tuning

In the backtick panel, start with these live fields under `police.driver`. Compare the same road and change one at a time.

| Field | Default | Raising it |
| --- | ---: | --- |
| **reactionSeconds** | 0.125 | Delays routine responses. The safety reflex stays live. |
| **commitmentSeconds** | 0.44 | Protects an intention longer and makes plausible reversals costlier. |
| **risk** | 0.64 | Accepts narrower and faster transfers. Watch contacts and missed exits. |

Other live defaults are `perceptionHz` 12, `memorySeconds` 1.15, `prediction` 0.68, `reconsider` 0.55, `precision` 0.86, `recovery` 0.75, `errorChance` 0.09 per new commitment and `stability` 0.72. The last two govern clearance misreads and steering assistance. Larger recovery values catch slides earlier.

Retry for `police.patrol` and the inherited handling snapshot. Lateral acceleration is 17.5 m/s², turn-in 145 ms and brake contribution 10.2 m/s² plus drag and engine braking. Slip breakaway is 0.91, drift 0.34 and yaw 9°. Under `police.levels`, starting gaps apply on retry. Speed caps and capture settings apply live. Star inputs stay at 0 / 6,000 / 15,000 / 30,000 / 50,000 points.

## Matched results

Each row uses seeds 1–64, 120 Hz physics, 40 Hz replay inputs, Auto transmission and player assists on. Same section generation, starting conditions and driver policy on 5486107 and the local implementation. Observations stop at crash, capture or 60 s. Times are means including capped runs. All starts are 325 km/h except launch. The fixed three-star scenarios start at 15,000 points. Other rows start at zero. Node replays use no renderer. The alternate policy also selects the cockpit recycling limits. Road and driver randomness use separate streams. The replay seeds the officer with the case number. Normal attempts and the timing harness use driver seed 42.

| Case | Arrests before → after | Crashes before → after | Mean seconds before → after |
| --- | ---: | ---: | ---: |
| Auto launch, 200 | 37 → 30 | 0 → 0 | 44.43 → 48.73 |
| Auto exact | 31 → 34 | 0 → 0 | 46.29 → 43.29 |
| Delay 50 ms | 31 → 31 | 0 → 0 | 46.42 → 44.56 |
| Delay 100 ms | 27 → 32 | 3 → 5 | 46.69 → 42.01 |
| Offset 25 cm | 31 → 36 | 0 → 0 | 46.31 → 42.46 |
| Brake 150 ms early | 31 → 35 | 0 → 0 | 46.34 → 42.27 |
| Brake 150 ms late | 30 → 32 | 1 → 4 | 46.65 → 42.02 |
| Late, correct using road and speed | 30 → 32 | 0 → 0 | 46.45 → 44.24 |
| Alternate policy | 36 → 35 | 0 → 0 | 44.63 → 43.15 |
| Ignore planned pedals | 2 → 31 | 40 → 26 | 41.65 → 31.01 |
| Flat Out, three stars | 64 → 62 | 0 → 0 | 14.36 → 15.89 |
| Medium Dense, three stars | 64 → 49 | 0 → 0 | 16.05 → 25.60 |
| Dense, three stars | 64 → 23 | 0 → 0 | 20.15 → 45.21 |
| Dense exact, normal score | 60 → 3 | 0 → 0 | 25.57 → 59.06 |

**Interpretation.** Earlier arrests can prevent a later crash or a braking encounter. In Auto exact, 32 old and 22 new runs reached a brake. Arrests during or within three seconds of braking fell from 27 to 3 even though total arrests increased. In Dense at normal score, 62 and 61 reached a brake and nearby arrests fell from 49 to 0. The officer can be too easy to lose on a precisely executed Dense route.

- Dense **14 / 61 / 62** used to end in arrest at 7.62 / 12.72 / 31.64 s. All reached 60 s. Final centre leads were 227 / 366 / 1,095 m. Seed 62 included two civilian contacts and suspension.
- Mandatory Auto **6 / 26 / 27** previously ended at 33.57 / 28.37 / 28.51 s. Now 6 and 27 reach the limit. On 26 the cruiser slowed from 335 to about 150 km/h and still finished a valid hold at 27.86 s, 2.66 m behind and 0.42 m laterally offset. A brake-left probe interrupted that hold. A clean interruption does not prove a long escape.
- In a separate Dense timing sweep, early braking gave 4 arrests and 1 crash, late braking 1 arrest and 26 crashes, and late braking with correction 2 arrests and 0 crashes. Late versus corrected mean survival was 47.86 versus 59.44 s. The old late and corrected cases averaged 26.09 s each.
- The 896 table runs total 36,448 new simulated seconds. There were 465 arrests versus 538 previously, **zero invalid hold ticks and zero measured residual patrol overlaps**. The nine-input probe found a clean interruption in 436 of 465 final holds. There were 9,085 recorded commitments (15 per minute), 461 corrections, 938 bias draws, 481 emergency brake onsets (0.79/min), 97 civilian contacts and 13 player contacts. Of 428 slide recoveries initiated, 427 finished before observation ended. A bias draw need not cause a visible mistake.
- Auto exact averaged 2.19 m of absolute lateral offset and 221 m final centre separation, including distant outliers. Launch averaged 2.33 m and 154 m. The old mesh was suppressed for 33,992 ticks across the table. The new suspended count measures a different event.

### Controlled checks

| Patrol limit, km/h | 335 | 345 | 355 | 365 | 380 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Empty-road capture from 200, s | 39.35 | 27.64 | 23.96 | 21.93 | 20.11 |
| Empty-road capture from 325, s | 27.35 | 16.13 | 12.78 | 11.35 | 10.18 |

With unrestricted throttle on two independent Drives starting at 200, closing 70 m took 39.64 / 23.42 / 19.33 s at 335 / 355 / 380. This measures closing distance without a hold. All caps were reached in seventh below redline. In the isolated player reversal check at 325, extending right lock from 400 to 600 ms before reversing increased peak displacement from 1.69 to 2.79 m. The patrol regression also checks buildup and real slip recovery.

On a clear road with a 5 m lead and the two cars already at 325 and 335, drive straight for 54 ticks, right for 36 and left for 162 under throttle. The default officer kept moving the wrong way for 61 ticks, lost the hold and caught the player at 3.36 s. With prediction zero and commitment 0.05 s the same inputs ended at 1.52 s. Turning after 20 ticks and reversing after 74 failed at 1.51 s. Alternating every 1, 3, 6, 12 or 18 ticks gained less than 50 ms. These are controlled examples, not a guaranteed anti-exploit bound.

Other tests cover occlusion behind a container, an implausible jump, a single truck versus a four-lane obstruction, side rubs, both rear contact directions, signed overtaking and re-entry, crash priority, paused clocks and 30 versus 144 Hz presentation schedules.

### Performance and road checks

Small runs preceded the sweeps. Node 26.13.1, 32 rolling-launch seeds, 10 s warmup per mode. The timing harness measures through the Main outcome, then runs Endless for the matching tick count. Different outcomes give different lengths between revisions. These are instrumented wall times including timer overhead. Initial construction and drawing are excluded.

| Mean µs per tick | Old Main | New Main | New Endless |
| --- | ---: | ---: | ---: |
| All simulation | 1.800 | 3.066 | 1.836 |
| Patrol including contact and capture | 0.201 | 0.742 | 0 |
| Patrol Drive alone | — | 0.135 | 0 |
| Perception including reflex sampling | — | 0.245 | 0 |
| Decision including projection and route | — | 0.081 | 0 |
| Moving civilians | 0.433 | 0.881 | 0.570 |

Two-tick CPU frames in new Main measured 0.0031 ms median, 0.0140 ms p95 and 2.65 ms maximum including synchronous road planning. Old Main measured 0.0018 / 0.0034 / 2.50 ms. In isolated headless Chrome at 1280 × 633, after 15 warmup frames, 60 animation intervals per mode measured 16.7 ms median and 16.8 ms maximum in both modes. These short samples cannot measure GPU headroom. The browser test also checked opening, mirror, rear, side view, diagnostics, tuning, capture, pause, retry and mode changes. Audio checks cover graph state only.

The 20-minute seed 4 launch completed in both modes. Main entered suspension, reached 61.9 km separation, and retained at most 64 cars, 5 route groups and 22 tracks. Heap after requested GC every two minutes ranged from 7.69 to 7.95 MiB in Main and 7.86 to 8.20 MiB in Endless. This tests bounded distant operation, not 20 minutes of close pursuit.

Both 200-seed civilian benchmarks matched [iteration 2](GAMEPLAY-01-02.md). At 325 / 400 km/h, 220,390 / 285,506 encounters had zero planned hits, paint, spacing failures, late reveals, off-pace ticks or planner errors. All 128 planned straight replays per sector survived. The 64-seed road survey reproduced 344 / 494 / 598 / 442 clean two-car threads in Flat Out / Medium Dense / Dense / Auto. All 128 six-minute police-free launch and limiter replays cleared. The final suite passed 148 tests and the extended selection passed 70. Production built with Vite's large-chunk warning.

## Reproduce

Run the gameplay comparisons in each source tree with its own scripts. For old CPU timings only, copy the new `scripts/pursuit-bench.js` into an isolated copy of 5486107. The browser check needs local Chrome or a `CHROME` executable path. It uses a temporary profile and no screenshots.

```sh
npm test
npm run build
TRAFFIC_SEEDS=128 node --test test/traffic.test.js test/sectors.test.js test/police*.test.js test/patrol.test.js
SCENARIO=launch,exact,delay50,delay100,offset,early,late,recover,brake,flatPedal,flatOut,mediumDense,dense node scripts/gameplay.js
SECTION=dense DETAIL=1 SCENARIO=exact node scripts/gameplay.js
SECTION=dense SCENARIO=early,late,recover node scripts/gameplay.js
SEED=26 TRACE=1 DETAIL=1 SCENARIO=exact node scripts/gameplay.js
SECTION=dense SEED=14 TRACE=1 SCENARIO=exact node scripts/gameplay.js
POLICE=0 GAMEPLAY_SECONDS=360 SCENARIO=launch,exact node scripts/gameplay.js
node scripts/straight.js
node scripts/traffic.js
TRAFFIC_KMH=400 node scripts/traffic.js
node scripts/sectors.js
node scripts/pursuit-bench.js
LONG_SECONDS=1200 node --expose-gc scripts/pursuit-bench.js
node scripts/pursuit-browser.js
```

Each quarter-second trace row gives time, player km/h, signed centre separation, patrol km/h, player X, patrol X, target X, speed target in km/h, decision, pedal and cumulative civilian contacts. Infinity means free acceleration to the mechanical limit. Repeat with 61 and 62.

## Limits and migration

The controller estimates future gaps using constant observed speeds plus a short acceleration allowance. Grouping nearby crossings can reject a feasible line. Three visibility rays approximate sight, and lane geometry remains straight. A late reveal can still cost the officer most of its speed. The contact solver cannot guarantee a solution to an arbitrary multi-body squeeze. After a large lead, continuing at speed can leave the sole officer irrelevant indefinitely. After an overshoot, a stopped player may need to move again before the officer can fall behind. No reverse gear, reinforcements, formal search or escape were added.

For Unity, preserve the fixed-step command stream, per-unit vehicle specifications, separate observation boundary and world-distance logs. Replay the braking, occlusion, contact, feint and suspension fixtures before changing tyre physics. Compare actual seat visibility, moving-body sweeps and recovery on bends and grade. Profile on target hardware before changing update rates. Port timing and difficulty remain open.
