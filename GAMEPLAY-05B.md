# HESINATION · 05B · Pursuit Lab, Replay & Maneuver Diagnostics

**05B.1 and 05B.2 · Local review build on `milestone/05b-pursuit-lab` over `5486107`.** Milestones 05 and 05B remain uncommitted and open for developer review. The Lab measures the shared simulation. No police tuning, new feint physics, rewards or recognition redesign.

## Opening Pursuit Lab

Double-click `play.command` or use `npm run dev`. Enter Main or Endless, finish or skip the opening, press **B** and click **Pursuit Lab**. A temporary patrol in the Lab is independent of the normal mode. [Manual test sequence](PLAYTEST-05B-PURSUIT-LAB.md)

The development import and frame path are gated by `import.meta.env.DEV`. There is no Lab in the production UI. The Lab uses the production Drive, Traffic, scoring, CopAI, Officer, perception, planning, steering, braking, contact and capture systems. Its own Traffic is ineligible for records and never attaches a record tracker. With capture disabled it still calls the real capture check, stores the virtual hold and clears arrest before the next step.

## Scenario Presets

All 10 presets use real game physics (`Drive`), real police perception/planning/control (`CopAI`, `Officer`, `Perception`, `route`, `steer`, `reflex`), and real contact/capture rules (`resolveContacts`, `clearCorridor`). Every preset restarts deterministically from its configured seed.

| Preset | ID | Focus |
| --- | --- | --- |
| Empty Highway | `empty-highway` | Isolate steering, prediction and commitment on clear road |
| Known Feint Benchmark | `feint-benchmark` | Exact `policeDriver.test.js` duel (325 vs 335 km/h, 5 m gap, wait 54, right 36, left 162, seed 3) |
| Single Civilian | `single-civilian` | Observe independent route choice around one slower sedan |
| Two Openings | `two-openings` | Staggered blockers creating two clear options for false intentions |
| Close Pursuit | `close-pursuit` | Tight 6 m starting gap in Medium Dense traffic |
| Side-by-Side | `side-by-side` | Adjacent lanes at matched speed (capture off) for overtaking and incidental contact |
| Medium Dense | `medium-dense` | Normal pursuit interactions in `mediumDense` sector with 18 m start |
| Dense | `dense` | Complex traffic and braking in `dense` sector with 20 m start |
| Repeated Steering Spam | `steering-spam` | Scripted rapid alternating inputs (period 6 ticks) for exploit resistance |
| Officer Recovery | `officer-recovery` | Officer begins in an active rear slide to observe countersteer recovery |

## Controls and isolation

| Control | Effect |
| --- | --- |
| B / Close | Return to the prior run or end screen. If a course or challenger was active, return to Driving Lab with that trial intact. The Driving Lab tab always returns there. |
| Esc | Toggle the visible local pause for live simulation or replay. In a seed field, Esc cancels the edit without discarding the recording. Enter or clicking away applies a changed seed and restarts. Losing focus pauses the Lab and releases keys. Reopening retains the last run paused. |
| W / S / A / D | Throttle / brake / steer left / steer right when Scripted is off. The Lab inherits transmission and assists on launch. It records four driving buttons and has no gear-shift control. |
| Retry / R | Start again at tick zero with the same preset and selected settings, including staged edits. Selecting a preset restores its defaults. Seeds, sector, Traffic, Capture and Scripted start a fresh run when changed. |
| Parameters | Vehicle and officer edits apply on Retry. Sim speed and buffer size apply immediately. Defaults are 1× and 12 seconds. Buffer range is 5–20 seconds. |
| Space / Replay | Enter paused at the last available frame. Space toggles playback. At the end, Play starts at the first available frame. Elsewhere it resumes in place. |
| Timeline / scrubber / [ and ] | Seek to the precise retained event tick or scrub and step one tick at a time. These actions pause playback. Live returns to the prior live or paused state. |
| Playback speed | 0.10×, 0.25×, 0.50×, 1× or 2×. Playback reads poses and diagnostics. Live driving, AI, traffic, scoring and recording stay frozen. |
| Cameras | Chase, Cockpit, Rear, Police, Overhead and Wide. Overhead is the default. All six can change in live and replay. |
| Overlays | Player and police paths, target, predicted player, intended line, tracked civilians, sightline, commitment and corrections. Toggle individually or use All on / All off. |

The four custom cameras used only the default Three.js layer. The road and fleet use the world layer registered by `blurWorld`. Lab views now use the normal camera's full layer mask in one scene pass. Chase has its own smoothing state. Normal motion blur resets on return. Replay has no audio or blur simulation.

The road ends about 400 m behind the player. A distant patrol could drive beyond it while the tactical zoom limits clipped both cars. At 150 m of longitudinal separation the Lab now centres the same road strip under Police or between the two cars in Overhead and Wide, preserving all vehicle positions. Tactical fog scales with height and resets immediately after rendering. From 120 m the active path overlays add white player and blue patrol rings. Beyond 700 m the tactical views focus on the player. Switch to Police to inspect the patrol, including during suspension. At extreme zoom the finite road edges can be visible. Rendering retained bodies does not change suspension, traffic recycling or capture.

Telemetry shows the actual police speed cap and pursuit zone. The first-level cap is at least the selected police starting speed. Lower the start speed too when testing a lower cap. Higher levels retain the shared simulation's limits.

Previously only selected shortcuts stopped propagating. Gameplay still saw C, traffic digits, Escape and focus changes, and horizontal scrolling could switch Driving Lab variants. Pursuit now handles keydown and keyup first, isolates held controls and pauses locally on focus loss. Native editing keeps its defaults. Main's clock stops for the entire visit and resynchronizes on exit, including when the underlying run already ended. The title, cinematic and ordinary pause menu retain their existing controls.

## Reproduction contract

**Tick 0** is the initial pose. A mask on frame N supplies the input for the step from N−1 to N. Time is measured after the step, at 120 Hz. A five-second window holds 600 steps and 601 poses. The rolling buffer retains the start and end ticks, termination (caught, crash or observation horizon), frame inputs, poses, civilian states, officer trace, commands, hold, contacts, measurements and events. Old frames and events expire together. Resizing keeps the selected tick if possible.

At launch the Lab freezes a copy of the scenario and effective tuning, player and patrol setup, driver assists, transmission, original view's traffic recycling policy, seed pair, generator state, initial section events, timestep and shared configuration. The initial frame records civilian positions, types, lane, speeds, spacing and contact state. Traffic and officer random stream positions are checked every tick. The section sequence regenerates from the seeded Traffic constructor. The Lab view never controls recycling. A live config reload invalidates the recording. Changing a slider cannot change a recorded setup.

**Exact reproduction** starts a new session and consumes only recorded masks. The former comparison omitted the player's setup, enforced a 600-tick minimum and a 1,200-tick maximum, then substituted scripted or throttle inputs. With assists disabled this changed the benchmark from 487 to 403 ticks. Those fallbacks are gone. A separately scripted sweep supplies its own 900 inputs.

| Baseline status | Meaning |
| --- | --- |
| VERIFIED | Tick zero, every recorded transition and the termination reason match. Same JavaScript build and runtime, exact numeric and discrete equality, zero tolerance. Infinity is preserved and NaN fails. |
| DIVERGED | First mismatching tick, seconds, field, recorded and reproduced values. A test changes a civilian speed by 0.0000000001 m/s at tick 37 and a later capture flag. The civilian speed fails first. |
| INCOMPLETE RECORDING | No input, a gap, invalid mask, missing endpoint or rolled-off start. Remaining frames are playable. Increase the buffer before retrying or stop sooner. |
| UNSUPPORTED COMPARISON | Changed runtime, unsupported setup or ambiguous steering intervention. An unavailable intervention can have a verified baseline. |

Validation compares the recorded vehicle, control, traffic, scoring, observation, decision, RNG, contact, measurement and outcome fields. It checks distance points, fractional carry, pass points, debug adjustments and the time of the last award alongside the total. It includes section events, the crash vehicle index, tracked observations and queued samples with their delivery times. Checking queue lengths alone missed a deliberately altered tick-1 observation until the first steering response at tick 16. A short recording could even pass. Immutable observation copies now expose the first affected frame. Validation excludes visual indicators, event prose and heuristic labels. It rebuilds from launch without serializing every internal planner object. There is no cross-build file format. Any failed baseline blocks dependent rows and marks them unverified.

## Paired controls

Each operation pauses the view and verifies through the last **recorded** tick, even if the cursor is earlier. The result clears on new recording. Each branch runs its own normal traffic interactions. No branch receives future player input, and a crash or capture stops that branch.

- **Compare officer** preserves the player and input sequence. Standard uses the runtime's default driver settings. Patient sets prediction to 0 and commitment to 0.05 s. No prediction and Short commit change one field each. Experimental sets reaction to 0.22 s, reconsider to 0.25 and commitment to 0.70 s. The table lists effective differences. A comparison between officers measures the complete trajectory under those settings.
- **Player · omit sell** keeps the same officer. It requires exactly two adjacent, opposite steering runs of at least 12 ticks each, with no simultaneous left and right. Only the first run's steering bits are cleared. The exact tick and time interval is displayed. Gas, brake, subsequent steering and the turn schedule stay intact. Ambiguous, interrupted or repeated patterns are unavailable.
- **Survival** is observed time to capture or crash, capped by the recording. Δ is alternative minus original. A still-driving alternative has no capture time and gives a lower bound. A still-driving original gives an upper bound. Two unfinished runs yield no delta. Distances and end gaps refer to each run's own endpoint, which can differ in time.

## Reading the timeline

Every row seeks to the frame where the observation or classification became available. **Inferred** labels describe the provisional recognizer. A FEINT indicator remains a hypothesis. It can follow physical momentum without a formal officer commitment, and the civilian proximity heuristic cannot establish cause. A misleading move can still end in arrest.

| Measurement | Definition |
| --- | --- |
| Steering / established path | Signed button request. A reversal changes the last nonzero request. A physical direction establishes after three consecutive ticks above 0.2 m/s in magnitude. The last established direction persists across the neutral band. |
| Physical reversal | First sample beyond 0.2 m/s in the opposite direction to an established path. The threshold rejects low-speed sign chatter. It is a diagnostic choice. |
| Opposing motion | After reversal, count ticks where both velocities exceed the threshold in opposite directions, until the officer moves with the new trajectory. Sum the officer's actual settled X increments along its opposing direction. The table covers the run. FEINT covers its candidate window. |
| Observed / predicted / target | Delayed player X and lateral velocity used in the last decision, projected aim X, then the officer's selected target X. These differ from the player's current physical position. The nearest tracked civilian is context only. |
| Commitment | Starts on a recorded officer turn. Elapsed accumulates until expiry, replacement or cancellation. Remaining is the positive part of deadline minus current time. The table reports observed first and summed active intervals, clipped at the horizon. FEINT uses the active or first subsequent non-corrective turn in its window. |
| Correction / recovery | A correction is a turn flagged by the driver. Delay runs from that decision to the first subsequent above-threshold movement toward the selected side, if observable before another turn. No delay is inferred for an already aligned officer. Recovery counts ticks in the slide recovery state separately. |
| Brake / speed loss | Timeline marks brake command onset. Duration counts applied brake ticks on the following steps. Loss is the largest decline from an earlier peak officer speed, in km/h. Coasting or contact can cause it too. |
| Distance / separation | Forward player odometer in metres. Signed bumper gap subtracts both half-lengths from player minus patrol distance. Range combines unsigned longitudinal clearance and lateral separation. |
| Holds / contact | Count positive holds breaking without a crash. With capture off the simulation clears the real hold on every tick. FEINT previously read this cleared value and missed the virtual interruption. Timeline, comparison and indicator now share the measured interruption and label virtual holds. Contacts count new patrol–player and patrol–civilian contacts. Timeline also marks player scrapes, crashes and capture. |

Steering events are spaced by at least 80 ms. A material route event needs a 1.2 m target change and a 200 ms gap, with commitment rows covering coincident changes. Brake onsets are spaced by 250 ms. Civilian route events mark entry into opening, blocked or late-transfer planning. The raw tick stream stays available between rows.

## Current shared driver

The [Main timing pass](GAMEPLAY-05.md#main-feint-timing--local-playtest) changes the shared driver. With assists on, Standard now captures at #406 (3.383 s), Direct at #182 (1.517 s) and the difference is 1.867 s. Hold breaks at #172. Filtered opposition is 47 ticks (#118–164), 0.392 s and 1.007 m. The officer loses 9.30 km/h and does not brake. Assists off still captures at #487. The strict sweep gives 10/125, pairs 54/36 and 54/44. Of 15 provisional successes, five have equal capture time against Direct. Recognition remains provisional.

## Before the Main timing pass · benchmark and sweep

Auto, assists on, straight road, 325 vs 335 km/h, 335 km/h officer cap, 5 m bumper gap, both X = 0, full throttle, officer seed 3, traffic seed 42 with traffic disabled. The known duel waits 54 ticks, holds right for 36 and left for 162, then centres. The direct control omits right on ticks 55–90 and keeps left starting at tick 91.

| Run | Observed capture | Exact reproduction |
| --- | ---: | ---: |
| Standard | 403 ticks · 3.358 s | 3.358 s |
| Standard with assists off | 487 ticks · 4.058 s | 4.058 s |
| Patient | 182 ticks · 1.517 s | 1.517 s |
| Late reversal 20 / 74 / 130 | 181 ticks · 1.508 s | 1.508 s |

The direct control ends at **1.517 s**, 1.842 s earlier than the original with the same standard officer. The identical patient time is coincidental. Experimental remains in pursuit at 3.358 s. Its later capture time is unknown.

| Standard event | Tick | Seconds |
| --- | ---: | ---: |
| Input reverses left | 91 | 0.758 |
| First commitment | 106 | 0.883 |
| Player reverses physically, filtered | 118 | 0.983 |
| Hold interrupted | 174 | 1.450 |
| Correction decision | 176 | 1.467 |
| Officer moves left, filtered | 180 | 1.500 |

The first commitment lasts **0.580 s**. Decision to motion takes **0.033 s**. The old 0.675 s counted ticks 91–171 using only the officer's velocity after the button change. The independent sign-only check counts 117–177, **61 ticks / 0.508 s**. Filtering removes tick 117 (player −0.047 m/s) and ticks 172–177 (officer ≤0.2 m/s). Ticks 118–171 give **54 ticks / 0.450 s / 0.934 m**. The officer lost 9.69 km/h without applying the brake. The result depends on the declared threshold.

The scripted 125-case grid uses waits **[30, 42, 54, 66, 78]**, rights **[20, 28, 36, 44, 52]**, lefts **[120, 140, 162, 185, 210]**, in ticks. It uses the same setup and seeds above and up to 900 supplied inputs per case. Success requires a standard hold interruption, a standard corrective decision and strictly more than 120 ticks gained over Patient. **5/125**, one initial pair **54 / 36**, all five left durations. Capture times, hold breaks, correction counts and strict outcomes match the pre-edit sweep. At 30 / 28 and 78 / 28 the previous credible-commitment label changed on all five left durations for each officer. Standard now has five failed and five insufficient-evidence labels there. Patient has ten failed labels there. All five strict successes still show provisional successful deception.

### Same-officer control across the grid

The benchmark also records each Standard run and verifies it before clearing just the first steering interval. All 125 baselines passed. Both runs reached capture in 105 pairs. In 20 pairs Direct was still driving at the original capture tick. Their future capture times remain unknown.

Standard produced 15 provisional successes. For 54 / 36 the gains over Direct were **1.425, 1.625, 1.842, 2.067 and 2.308 s** in ascending order of left duration. For 54 / 44 and 54 / 52, all ten provisional successes had **zero survival gain** and no broken hold. These are useful counterexamples for recognition review. They show why the provisional label alone cannot establish a survival benefit. The five strict successes share one opening timing and one officer seed.

## Verification and handoff

```sh
npm test
npm run build
node scripts/pursuit-browser.js
node scripts/pursuit-lab-bench.js
node scripts/pursuit-reproduction-stress.js
node scripts/pursuit-bench.js
```

The Chrome harness uses a temporary profile and seed 4 for its Main brake-to-capture fixture. Random roads can legitimately permit an overtake in that fixture. It checks controls, replay, Main and Endless, plus actual road, barrier and civilian pixel contributions in six cameras live and in replay. It also checks Dense and Side-by-Side, and three views on Empty Highway with over 575 m of separation. `VISUAL=1` optionally emits the canvas comparison to stdout. Mesh suppression and extra comparison renders run only in this test.

The reproduction stress script covers all ten scenarios × 16 combinations of transmission, assists, traffic recycling and capture, with officer and traffic seeds 1–16. The 160 recordings verified over 73,228 ticks (47 captures, 56 crashes, 57 unfinished). It also tests eight horizons, intentional divergence, ten simulated minutes and 1,000 replay cycles. Dense planned runs verified through 10, 12, 15 and 20 seconds. Buffer byte estimates are approximate and exclude object graph overhead.

**Design review remains open.** The single matched steering change supports a controlled example. The timing grid provides just one successful initial pair. Developer playtesting is still required for readability, timing tolerance, causal interpretation, fairness and enjoyment. Review recognition separately before tuning. No progression, integration or reward decision follows from these tests.
