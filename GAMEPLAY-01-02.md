# HESINATION · Gameplay 01 + 02

**Ready for playtesting on main.** Baseline `072152a` and the local changes used identical seed ranges. The old game sometimes arrested a driver several lanes away. Easy's full-throttle route also missed almost every useful pass. **All 200 zero-pass, full-throttle runs still ended in a valid capture** after the changes. Precise driving may now buy too much time. Human testing should decide the difficulty.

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

### Milestone 02, iteration 2 · Planned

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

Double-click play.command
