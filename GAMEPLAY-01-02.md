# HESINATION · Gameplay 01 + 02

**Milestone 02, iteration 2 is implemented locally on main and awaits developer playtesting.** See the [current results](#iteration-2-implementation-and-testing). The earlier measurements and reproduction commands below describe the first build and its old controls.

## Iteration 1 archive

**First playtest build.** Baseline `072152a` and the local changes used identical seed ranges. The old game sometimes arrested a driver several lanes away. Easy's full-throttle route also missed almost every useful pass. **All 200 zero-pass, full-throttle runs still ended in a valid capture** after the changes. Precise driving may now buy too much time. Human testing should decide the difficulty.

## Matched replays

Seeds 1–64, 120 Hz physics, automatic transmission, assists on, 60 s observation limit. Each cell shows before → after. Survival is the mean time observed, including runs that reached the limit. The three fixed sections start artificially at 15,000 points. Other rows start at zero in Auto. All start at 325 km/h except the launch.

| Inputs | Captures | Crashes | Mean seconds |
| --- | ---: | ---: | ---: |
| Normal 200 km/h launch, then full throttle | 1 → 0 | 0 → 0 | 59.99 → 60 |
| Exact full throttle | 1 → 0 | 0 → 0 | 59.46 → 60 |
| 50 ms delay | 1 → 0 | 0 → 0 | 59.46 → 60 |
| 100 ms delay | 18 → 1 | 0 → 0 | 55.62 → 59.60 |
| Start 25 cm off line | 2 → 0 | 0 → 0 | 59.37 → 60 |
| Miss first 100 ms of each turn, correct to target | 18 → 1 | 0 → 0 | 55.62 → 59.60 |
| Lift 250 ms at each join, keep original turn times | 28 → 5 | 36 → 59 | 24.80 → 27.12 |
| Same lifts, steer by distance | 32 → 0 | 0 → 0 | 51.14 → 60 |
| Guided braking | 64 → 64 | 0 → 0 | 15.87 → 17.00 |
| Easy, three stars | 64 → 64 | 0 → 0 | 10.01 → 22.73 |
| Medium, three stars | 51 → 25 | 0 → 0 | 35.41 → 51.22 |
| Hard, three stars | 20 → 24 | 0 → 0 | 50.63 → 53.83 |

With only the police fix on the old road, exact and 100 ms captures remained 1 and 18. The larger difference came from traffic. With density targets alone raised 25% on the baseline, the supplied 2 and 9 captures also reproduced.

Repeated lifts shift every later encounter. Both versions crashed 64/64 when the original steering clock kept running past arrest. Distance correction cleared the road on all 64 seeds. On the wider 200-seed check, corrected lifts still crashed on seed 155 at 46.62 s against a sedan and ended in arrest on seed 111.

**Long runs.** Over 360 s, 11 → 64 normal launches reached 6,500 points and 2 → 0 ended in arrest. With a 325 km/h start and 100 ms delay, 60 → 1 ended in arrest. The reported ceiling did not consistently reproduce. Thresholds remain 0, 6,000, 15,000, 30,000 and 50,000. At 6,500 the player has two stars. No natural run in this set reached three.

## Road and visibility

Easy varies its crossing time and sometimes approaches the outside divider. Candidate layouts favour an adjacent overtaking option and penalize long holes and repeated opening lanes. Full-throttle clearance rose from 20 to 28 cm. Guided routes must physically diverge. The planner carries unfinished lane groups across transitions, includes joins in the density budget and steps from 100 through 120 to 140 km/h after Hard. Existing section clocks and geometric lookahead remain. No input from score, police, heat or survival performance drives generation.

| Auto, exact line, 64 seeds | Before | After |
| --- | ---: | ---: |
| Vehicles in the next 100 m, time average | 2.866 | 2.935 |
| Longest empty spell per run, median / p95 / max, s | 1.30 / 2.13 / 3.23 | 0.78 / 1.35 / 1.48 |
| Time between reachable opportunities, median / p95 / max, s | 0.73 / 1.95 / 5.30 | 0.70 / 1.78 / 4.68 |
| Time between scored passes, median / p95, s | 2.56 / 10.93 | 2.60 / 7.42 |
| Time between police-slowing passes, median / p95, s | 2.75 / 11.05 | 2.88 / 8.63 |
| Same opening pair of lanes on consecutive groups | 52/1,142 | 39/1,214 |
| Gap across Easy → Medium / Medium → Hard, p95, s | 2.95 / 3.45 | 2.60 / 1.35 |
| Rear panel obscured in chase / cockpit, encounters | 74 / 120 | 1 / 0 |

Road surveys continue after arrest until impact or the limit. Empty means no civilian alongside or within 80 m ahead. A short alternative drive aims for each side of a vehicle from roughly 1.25 s before crossing. It must finish a qualifying pass within 0.8 m and stay clean over 1.6 s. Of 6,353 encounters, 1,591 had no demonstrated option, 3,788 had a missed option and 974 produced a police slowdown. These alternatives are individual possibilities and cannot all be chained. Gaps use consecutive events. Transition gaps span the section clock change. No surveyed row occupied all four lanes at once. Guided Hard → Easy gaps still reached 10.85 s.

The planner checks the roof at the warning deadline and samples the rear panel three times during the next 0.3 s. The independent survey uses moving chase and cockpit positions, an approximate driver anchor and 40 Hz rays to the panel centre at 75% height. Across fixed sections, SUV obstructions fell from 1,269 to 22, box trucks from 67 to zero, buses from 8 to zero and containers from 4 to zero. Counts are per encounter per view in the 0.8–0.5 s window. These checks cannot establish human recognition or model every windscreen obstruction.

### Density decision

Kept targets at 2.1 / 3.9 / 4.7. On the revised Auto route, multipliers of 0.95, 1, 1.06/1.03/1 and 1.25 achieved 2.83, 2.93, 2.99 and 3.13 vehicles per 100 m. With a 100 ms delay they yielded 640, 686, 658 and 684 police-slowing passes before game over. Higher targets reduced some gaps but gave little extra benefit for that driver.

| 200-seed planner benchmark | Before | After |
| --- | ---: | ---: |
| 325 km/h fixed density, Easy / Medium / Hard | 2.09 / 3.86 / 4.65 | 2.10 / 3.86 / 4.60 |
| 400 km/h fixed density, Easy / Medium / Hard | 2.09 / 3.86 / 4.65 | 2.08 / 3.80 / 4.54 |
| 325 km/h encounters | 177,481 | 183,749 |
| 400 km/h encounters | 205,661 | 208,980 |

Fixed density counts generated cars per 100 m after the approach. Encounter totals cover Easy, Medium, Hard, Mix and Auto, both lines, ordinary and stressed settings. Both builds had zero planned collisions, late first reveals, spacing violations or planner errors. The fast line sustained the requested speed. Guided drivers brake. The 400 km/h ceiling applies only to the benchmark process. No nitro or live driving changes.

## Capture fairness and replay cases

The cruiser now steers before each hold check. Capture requires overlapping body widths, a visible cruiser, a clear bumper corridor and a gap strictly below 3 m for 0.8 consecutive seconds. Any invalid tick clears progress. In range, lane preference no longer strands the cruiser across a divider. Police speed, acceleration, gap thresholds and pass rewards are unchanged. Civilian overlaps can still hide the cruiser and do not physically slow it.

Across 200 seeds each for Easy, Medium, Hard, guided braking and 100 ms delay, 229 of 685 baseline arrests failed at least one check. There were 227 lateral, 9 hidden and 17 obstructed cases, with overlap between categories. **0 of 535 revised arrests failed. Invalid hold ticks fell from 19,362 to zero.** The old blocked-road test required unchanged police speed and gap and the crash-tie test reused stale time after clearing a hit. Replacements verify steering, reset, crash priority and fresh holds. No test explicitly required a sideways arrest.

- **Old Easy 208** at 10.01 s and 903 m had a hidden cruiser 5.54 m sideways with zero simulated gap. Revised capture at 18.63 s was visible, 0.03 m sideways. Old Auto delay100 seed 43 was 4.94 m sideways at 40.22 s. Easy 53 also had an obstruction. Hard 2 reached 6.52 m sideways.
- **Visibility** on old Easy 35 showed a container hiding a sedan at 18.48 s. Easy 41 showed bus occlusion at 20.55 s. Hard 62 showed cockpit occlusion at 1.98 s. Revised Auto exact seed 2 retains a chase SUV occlusion at 15.78 s.
- **Revised Auto delay100 seed 23** was caught at 34.22 s and 3,088 m, visible and clear, 0.014 m sideways. Full throttle plus left steering from the start of the last hold interrupted it. Nine input combinations test recovery. Failure to find one leaves the result uncertain.
- **Revised Easy 63** had no physically possible response in the final 183 ms. On clear road with no available pass, the maximum player acceleration and cruiser steering reach together could not break alignment and the cruiser was already at least as fast as the speed cap. This bound says nothing about earlier decisions.

## Reproduce and playtest

Run from the repository. For the original behaviour use the same diagnostic scripts against a separate copy of the source at `072152a`. Seeded layouts change when the planner changes.

```sh
npm test
npm run build
TRAFFIC_SEEDS=128 node --test test/traffic.test.js test/police.test.js
node scripts/straight.js
node scripts/traffic.js
TRAFFIC_KMH=400 node scripts/traffic.js
SURVEY=full node scripts/gameplay.js
SEED=23 SCENARIO=delay100 SURVEY=full DETAIL=1 node scripts/gameplay.js
TRAFFIC_SEEDS=200 SCENARIO=wide,easy,medium,hard,brake,delay100 node scripts/gameplay.js
DENSITY=1.06,1.03,1 SCENARIO=exact,delay100 SURVEY=full node scripts/gameplay.js
GAMEPLAY_SECONDS=360 SCENARIO=launch,delay100 node scripts/gameplay.js
```

124 tests passed, including 52 traffic and police tests also run with 128 seeds. All 128 straight benchmark replays per section cleared the planned line. Production build passed with a bundle-size warning.

1. Launch normally, then compare a clean 325 km/h run with delayed steering around 6,000–6,500 points. Check whether precise passes open too much lead.
2. Try the Easy → Medium and Medium → Hard joins in both cameras. Lift before a truck, correct by distance, then try the guided braking line. All guided braking runs still ended in arrest.
3. At three stars compare relaxed Easy with dense Hard. Test one shallow lane change as the gap closes, then settle near a divider. Wide overtakes should still end in arrest. Check that a civilian crossing between the cars cancels the hold.

First tuning values are `traffic.easyBendShare` (0.7), `traffic.openSpacings` (2) and `traffic.fullThrottleMargin` (0.28 m). They affect newly planned groups. Restart for a fresh comparison.

## Sector design agreed after playtesting

The build measured above still cycles through Easy, Medium and Hard and
protects a continuous full-throttle route. The player followed the line for
several minutes at one star. Two-car threads felt rewarding but scarce
outside Hard, where easier routes were always available. Transitions felt natural.

For the next traffic iteration, define sectors by density and braking demand.
Keep difficulty selection separate.

| Sector | Driving focus |
| --- | --- |
| Flat Out | Sustain speed, spot high-speed threads and eventually time nitro. |
| Medium Dense | Read staggered traffic early and choose between threading, lifting and braking. |
| Dense | Weave and brake. Sometimes threading preserves speed while braking opens a safer route. Occasionally an earlier choice commits the driver to a readable thread. |

### Milestone 02, iteration 2 · Approved brief

Auto starts in Flat Out or Medium Dense. Vary sector lengths by road distance,
with enough time at speed to recognise each rhythm without a label. Choose
semi-randomly, allowing repeats and direct transitions in either direction
between Flat Out and Dense. Blend every join. Keep selection independent of
performance and police. A future director is deferred. Keep 0 for Auto and
1–3 for individual sectors, remove Mix and show sector names only in debug.

Vary individual civilian speeds and thread clearances. Initial targets for
two-car threading opportunities are one every 8–15 seconds in Flat Out,
5–10 in Medium Dense and 3–7 in Dense, averaged across runs. Allow an early
decision to commit the driver to a thread in Medium Dense with more room
for correction than in Dense.

Dense can require braking even on the best line. Let the formation dictate
the speed reduction without a fixed floor. Give drivers time to see the
hazard, decide and brake with the existing car in both views. The 60–70%
realism goal describes the intended feel. Validate it through playtesting.

Add a circular bottom-left minimap in this iteration. Colour the road by
traffic ahead so players can anticipate congestion within a sector. Follow
[the minimap palette](THEME.md). Keep the road readable without the map.
Distance scoring stays in Milestone 04 and physical police judgement in 05.

---

## Iteration 2 implementation and testing

**Awaiting developer review.** The three sectors reached their average threading targets in automated drives. The biggest playtest risk is pursuit. On the Auto reference line the cruiser caught 31 of 64 drivers. In 27 cases capture came during braking or within three seconds of releasing the brake. The live police rules, capture checks, scoring, stars, car, transmission, cameras, audio, menu and opening remain unchanged.

### Road and controls

**0** resumes Auto. **1** locks Flat Out, **2** Medium Dense and **3** Dense. Both number rows work. **4** is unassigned. **F** shows the sector and guide, **P** the formation, **L** the chase-view reference lines. Blue represents throttle, yellow lift and orange brake. Manual selection regenerates a clear approach, retains car state and score and persists on retry. No route appears in normal play.

A separate seeded stream draws sector boundaries from forward world metres. Auto can start in either of the first two sectors. Relative weights are 1, 1.2 and 1. Repeats have a 0.42 weight multiplier and a two-sector cap. Density, flow, clearances, headways and encounter probabilities blend over 520 m. Base cruise changes by at most 16 km/h per group. Existing vehicles continue across joins. Placement projects the reference driver's arrival into each moving group. Visible traffic never gets replaced to fix a missed turn.

Cruise normally varies by up to 9 km/h. Heavy vehicles favour a pace 6 km/h lower. Small groups can match speed, with different cruising speeds around them. Leaders advance first. Followers anticipate closing speed using discrete braking distance and ease back to cruise. The generator reserves the bumper interval through the predicted crossing. Lane changes remain deferred.

The circular HUD map samples 360 m ahead in 25 overlapping windows. It combines density, occupied lanes, bumper spacing and cruising speed. It redraws at most 30 times per simulated second and blends the traffic line over 150 ms. Only that line uses muted green, amber and red. The white marker stays fixed. Press **U** to hide the HUD. Pause, menu, crash and capture hide the map. A fresh road resets the filter.

### Matched road measurements

The baseline is local **df7a841**. The comparison used copies of the same pair detector and probe on each source tree, seeds 1–64, 60 seconds each, 325 km/h start, Auto gearbox, assists on, 120 Hz physics, no police. The old reference held full throttle. The new reference uses the indicated pedals. Tables pair the old and new controls by number. The layouts change with the generator.

| Old → new | Cars within 100 m, time mean | Reachable pair every, s | Target, s | Clean threads executed | Longest empty spell, s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Easy → Flat Out | 2.09 → 2.02 | 240.0 → 10.64 | 8–15 | 0 → 344 | 1.28 → 3.20 |
| Medium → Medium Dense | 3.84 → 3.40 | 65.08 → 7.18 | 5–10 | 0 → 494 | 0.48 → 1.80 |
| Hard → Dense | 4.58 → 4.28 | 46.27 → 5.87 | 3–7 | 14 → 598 | 0.53 → 0.83 |
| Auto | 2.93 → 2.83 | 101.05 → 8.05 | — | 2 → 442 | 1.50 → 3.95 |

The interval is total exposure divided by demonstrated reachable pairs, so it can exceed the 60 s run length. Empty means no car alongside or within the next 80 m. The longest stretches without a demonstrated thread, including run edges, were 38.39, 24.65, 38.28 and 32.93 s respectively. Dense can have consecutive braking encounters. Average frequency does not guarantee regular spacing.

| New road | Generated pair geometries | Reachable | Staggered reachable | Optional confirmed | Required at throttle | Committed on chosen line | Executed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Flat Out | 381 | 361 | 129 | 306 | 31 | 326 | 344 |
| Medium Dense | 607 | 535 | 152 | 280 | 131 | 481 | 494 |
| Dense | 772 | 654 | 198 | 256 | 200 | 479 | 598 |
| Auto | 536 | 477 | 153 | 293 | 90 | 409 | 442 |

- The detector scans encountered civilian pairs, including incidental openings. Adjacent cars must give the 2.02 m body positive room, at most 0.75 m spare per side on average and at most 8 m longitudinal offset with simultaneous body overlap. A staggered pair has no overlap between the two NPC bodies along the road. Each pair is counted once. A lone pass or a wide passage cannot qualify.
- Executed requires the player between both cars and two clean exits within one metre, using the live yaw and clearance checks. Reachability also accepts an independent steering attempt from about 1.5 s back. A failed probe is inconclusive. The reference line missed no intentionally placed pair. These diagnostics give no additional points.
- Optional means a demonstrated bypass. Required counts full-throttle arrivals where overlapping outer vehicles block both sides to the lateral limits, after collision insets. Braking can change that timing. The remaining pairs have uncertain alternatives. Commitment is a separate, overlapping estimate. From the chosen line 0.8 s before crossing, even an acceleration-limited lateral reach estimate cannot clear either outside edge. A driver could have picked another line earlier. These measurements apply to the tested approaches.

### Distance and duration

Completed Auto sectors in the same 64 runs. Observed values are minimum / mean / maximum. Constant-speed times are the configured length ranges divided by speed. The reference car spends time accelerating after braking. All nine joins occurred, including 20 Flat Out → Dense, 22 Dense → Flat Out and 29 same-sector joins. The initial lengths remain provisional.

| Sector | Observed metres | Observed seconds | At 200 km/h, s | At 325 km/h, s |
| --- | --- | --- | --- | --- |
| Flat Out | 1,551 / 2,129 / 2,998 | 17.2 / 23.9 / 33.2 | 27–54 | 16.6–33.2 |
| Medium Dense | 1,001 / 1,443 / 1,991 | 11.2 / 16.9 / 28.4 | 18–36 | 11.1–22.2 |
| Dense | 618 / 852 / 1,127 | 6.9 / 10.6 / 16.3 | 10.8–21.6 | 6.6–13.3 |

### Braking and visibility

Starting with full throttle at 325 km/h, the unchanged Drive took **2.025 s and 153.02 m** to reach 220, **3.30 s and 220.05 m** to reach 160 and **4.65 s and 268.51 m** to reach 100. The planning horizon increased from 281 to 445 m, with a fill buffer. The vehicle shader preserves distant traffic contrast within the 375 m decision horizon and fades back into road fog before new groups appear. Camera settings are unchanged.

Alternating openings force a lateral transfer of roughly six metres. The planned speed comes from longitudinal room after body lengths and the time needed to steer across. The warning calculation runs Drive from the limiter through 0.95 s reaction plus 0.24 s reserve and braking, subtracts civilian travel, then adds body and setup space. A slower arrival recomputes stopping distance while accelerating. Ordinary encounters retain the 0.8 s minimum. The planner also tests the braking decision window from both views, including a rear-panel check behind sedans. Earlier experiments caught 31 cockpit panel obstructions on the Auto braking approach. Including low cars, padding the rays and sampling more often removed those failures in the repeated survey.

| Road, 3,840 s each | Complete brake groups | Mandatory from actual decision speed | Mandatory at 325 | Planned minimum speed range, km/h | Mean reduction, km/h | Warning closing distance, m |
| --- | ---: | ---: | ---: | --- | ---: | --- |
| Flat Out | 0 | 0 | 0 | — | — | — |
| Medium Dense | 40 | 0 | 0 | 158–179 | 153 | 179–194 |
| Dense | 118 | 11 | 27 | 144–159 | 154 | 198–213 |
| Auto | 33 | 3 | 4 | 148–177 | 155 | 166–208 |

A brake cue is a demonstrated safe response. To count mandatory braking we gave the driver immediate coasting with no residual throttle and instantaneous access to the steering speed limit. We compared the most lateral travel possible between moving cross-sections against the clear transfer required by the collision-inset widths. Failure gives a lower bound for this approach. Starting slower or lifting before the warning can change the result. The reference speed reductions include a safety margin. A faster clean crossing may be possible. Dense had 19 successive brake-group joins, including already slower approaches.

A separate survey used moving chase and cockpit cameras, an approximate seat anchor and rear-panel rays at 40 Hz. There were **zero obstructed braking warnings** across 41 launch, 38 Auto reference, 39 alternate and 145 forced Dense decision windows. This includes incomplete groups at the observation limit. The 0.8–0.5 s tall-vehicle panel survey also recorded zero obstructions across 5,073, 5,538, 5,533 and 7,684 encounters respectively. No test models every pillar, screen contrast or human recognition time.

### Stress and recovery

The 200-seed benchmark covers three fixed sectors and Auto, both path policies, normal and stressed configurations. Stress uses 125% target density and 70% ordinary margin. The earlier benchmark included a fifth mode. Totals cover different numbers of groups, so compare densities and failures. Fixed generated density excludes the first approach and uses the moving road frame.

| Metric | Iteration 1 | Iteration 2 |
| --- | --- | --- |
| 325 km/h generated cars per 100 m, keys 1 / 2 / 3 | 2.10 / 3.86 / 4.60 | 2.03 / 3.36 / 4.26 |
| 400 km/h generated cars per 100 m, keys 1 / 2 / 3 | 2.08 / 3.80 / 4.54 | 2.02 / 3.31 / 4.11 |
| 325 / 400 encounters | 183,749 / 208,980 | 220,390 / 285,506 |
| Planned impact / late first reveal / spacing violation / solver error | 0 / 0 / 0 / 0 | 0 / 0 / 0 / 0 |

No planned paint contacts or off-pace Flat Out ticks. Each speed included 22,400 measured groups after the initial approach. Across all planning calls, including prefetch, 325 / 400 had 14,506 / 16,609 rejected layout attempts, 170 / 174 fallback draws and 369,030 / 766,795 failed candidate sight checks. Fallback tries an ordinary sweep with the same safety checks. No accepted encounter lacked a replayable response in this sample. The 400 km/h limit applies only to the offline process.

| 64 road-only runs each | Auto crashes | Dense crashes |
| --- | ---: | ---: |
| Exact planned inputs | 0 | 0 |
| Brake 150 ms early, original steering clock | 0 | 1 |
| Brake 150 ms late, original steering clock | 6 | 26 |
| Brake 150 ms late, correct using speed and road position | 0 | 0 |

A late brake changes when the car reaches the second opening. Reusing the original turn time can put the player into the next SUV. Auto seeds **6, 26, 27, 33, 54, 58** reproduce this. Dense 14 hits at about 9 s and Dense 10 also fails with early braking. After correcting by position the late-braking sets cleared with no paint. In Auto, a fixed 50 ms input delay, a 25 cm starting offset and missing the first 100 ms of each turn with steering correction each cleared 64/64. Delaying all inputs 100 ms crashed 8/64. Holding throttle over the original steering clock crashed 40/64. This last experiment cannot prove that a different fast line is impossible. All 64 six-minute launches and 64 six-minute limiter starts cleared without police. All three 128-seed planned straight-benchmark sets survived.

### Pursuit remains unresolved

Same 60 s limit, live capture rules. Fixed-sector rows start at 15,000 points. The alternate policy can only choose among available safe paths, so it differs from the old guided braking policy.

| Driver | First iteration captures | Iteration 2 captures | Iteration 2 crashes |
| --- | ---: | ---: | ---: |
| 200 km/h launch | 0 | 37 | 0 |
| Auto reference | 0 | 31 | 0 |
| 100 ms delay | 1 | 27 | 3 |
| Guided / alternate | 64 | 36 | 0 |
| Three stars, keys 1 / 2 / 3 | 64 / 25 / 24 | 64 / 64 / 64 | 0 / 0 / 0 |

At the normal score forced Dense had **60/64 captures**, 49 during or within three seconds of braking. The three mandatory Auto cases, seeds **6, 26, 27**, all ended in capture near the brake. All eleven mandatory Dense cases also ended in capture. Dense **14, 61 and 62** were caught at 7.62, 12.72 and 31.64 s. None of nine constant steering and pedal combinations interrupted those final holds cleanly. Other captures had possible interruptions. No proof covers all earlier evasive choices. All surveyed arrests passed the alignment, visibility and corridor checks with zero invalid hold ticks. Pursuit still lacks physical traffic avoidance. Carry these seeds into Milestone 05 without adapting traffic to the cruiser.

### Performance and limitations

In an isolated Node run, Drive plus traffic averaged 0.16 / 0.20 / 0.23 / 0.18 ms of wall time per simulated second in fixed-key order then Auto. The slowest measured tick was 4.9 ms. A parallel stress run saw a 78 ms outlier. Timing includes runtime scheduling and excludes initial construction and survey probes. A headless Chrome smoke test at 1280×720 showed 60 FPS, 16.7 ms/frame and about 100 draw calls. The map averaged about 0.011 ms per CPU draw submission with 32 vehicles. GPU execution time was unmeasured. DOM bounds showed no map overlap at eight sizes from 320×568 to 2560×1080. Verified menu, pause, resume, U, F, manual selection, keypad and return to menu without screenshots.

The 60–70% realism target, readability at speed, repeated pack silhouettes and the feel of emergency braking need human assessment. Tests assume Auto and assists on unless specified. The planner tests one or two lines. Other entry speeds, lane choices and control setups can produce different outcomes. A slow player may meet a moving group beyond its predicted crossing. Turning off the assists or changing the tune can change reachable lines. No lane changes, director, player-facing police-free mode or new scoring were added.

**Unity recommendation.** Keep the playtest on this build. These measurements alone give no reason to move engines early. Preserve the odometer, fixed-step inputs, collision envelopes and seed replays as reference cases. Profile synchronous planning spikes on target hardware before deciding whether to move generation off the render thread. In Unity validate the sight checks from the actual seat and lens, and compare the braking cases before adding independent police steering.

### Reproduce and playtest

```sh
npm test
npm run build
TRAFFIC_SEEDS=128 node --test test/traffic.test.js test/police.test.js test/sectors.test.js
node scripts/straight.js
node scripts/traffic.js
TRAFFIC_KMH=400 node scripts/traffic.js
DETAIL=1 node scripts/sectors.js
SURVEY=full SCENARIO=launch,exact,brake node scripts/gameplay.js
SECTION=dense SURVEY=quick SCENARIO=exact node scripts/gameplay.js
SCENARIO=delay100,flatOut,mediumDense,dense node scripts/gameplay.js
POLICE=0 SCENARIO=launch,exact,delay50,delay100,offset,correct,early,late,recover,brake,flatPedal,resync node scripts/gameplay.js
SECTION=dense POLICE=0 SCENARIO=early,late,recover node scripts/gameplay.js
POLICE=0 GAMEPLAY_SECONDS=360 SCENARIO=launch,exact node scripts/gameplay.js
SECTION=dense SEED=14 DETAIL=1 SCENARIO=exact node scripts/gameplay.js
```

For the matched baseline copy the current `scripts/sectors.js` and `scripts/threads.js` into a separate copy of df7a841, retaining that revision's road survey. Current checks passed 128 tests, including a separate 56-test traffic, sectors and pursuit run with 128 seeds. Production built with the Vite chunk-size warning. The launcher remains executable.

1. Drive Auto without the guide. Try calling out the sector before pressing F. Watch for an unreadable jump directly from Flat Out to Dense.
2. Compare 1, 2 and 3 in chase and cockpit. Approach a pair early, then delay a turn or lift. Check that braking gives enough time to move after the first group. Repeat with U hiding the map.
3. Compare the traffic line with the road, especially after a bus. Pause, resume, retry and return to menu. Note any arrests during a clean braking manoeuvre and whether a different line was visible.

Tune **traffic.sections.dense.brakeChance** (0.19), **traffic.sections.mediumDense.threadChance** (0.74) and **traffic.reactionSeconds** (0.95) first. Restart to compare new layouts. Map styling and sensitivity update live.

Double-click play.command
