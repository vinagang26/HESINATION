# 05B Pursuit Lab playtest

## 05B.1–2 retest · awaiting developer review

Use the development build on `milestone/05b-pursuit-lab`. The Safari notes below describe the earlier build. Keep them as the record of what was observed. The earlier 0.68 s and 1.44 m used steering reversal as the start of opposing movement. The earlier Experimental capture at 3.64 s extended beyond the recorded inputs. Use [the updated definitions and evidence limits](GAMEPLAY-05B.md) for new reports.

1. Double-click `play.command`. Set **Auto** and **assists on** in Settings. Choose **Play → Main**, press Enter to skip the cinematic, then **B → Pursuit Lab**. Use **Known Feint Benchmark**, Scripted and Capture on, Traffic off, seeds 3 and 42. Press **R**. Expect capture at tick 406 (3.383 s). Select **Exact reproduction** and check **Baseline VERIFIED** through tick 406.
2. In **Timeline** select steering reversal (#91), first commitment (#106), physical reversal (#118), lost hold (#172), correction (#176) and corrective motion (#180). Step with **[** and **]**. Check the target versus the predicted X. Watch elapsed rise as remaining falls. The filtered opposed interval ends at #164 and totals 0.392 s and 1.007 m. Select the inferred success row to see FEINT. Judge whether the explanation is convincing.
3. Scrub to the last frame. Press Play at 0.25× and confirm it starts at the beginning. Pause midway, step twice and resume from that position. **Live** returns to the captured state. Use **R** for a new attempt. Press **Esc** twice while running to check visible pause and resume. Switch apps and return. Only the Lab should be paused.
4. At capture compare **Standard**, **Patient** and **Experimental** separately. Expect an identical standard, 1.517 s Patient and Experimental still driving at 3.383 s with no future capture estimate. Click **Player · omit sell**. Check that only ticks 55–90 changed and the opposite turn still starts at #91. The standard-officer direct control should end at 1.517 s.
5. Change a driver or vehicle slider. Verify the old recording again before retrying. Check the pending label, retry and verify the edited run. Change presets and return to the benchmark to restore defaults. Close with **B**, turn assists off in ordinary settings, re-enter and press **R**. The setup line should read Auto with assists off. Expect **4.058 s** and **VERIFIED** through tick 487. Restore your preferred settings afterwards.
6. In **Single Civilian** press **R**, then hold W and D for roughly 0.65 s. Release D and keep W down. Check Chase, Cockpit, Police, Overhead and Wide as you approach. Check Rear after the pass. Use replay to see the same pass from the six views. Toggle All off and All on. Check the lane stripes, barriers, sedan, player and patrol where the view permits. Repeat in Dense with traffic enabled.
7. In **Empty Highway** switch Capture off, set a five-second buffer and drive for more than five seconds. Expect **Start lost**. Check that old events disappear, Play restarts at the first retained pose and exact comparison says **INCOMPLETE RECORDING**. Retry for a clean start.
8. While live, paused and replaying press **C**, **3**, **5**, **F**, backtick and Escape. Edit a seed and exit the field. Hold a driving key while closing with **B**. Check the previous view, traffic sector, score, settings, pause menu and controls. Repeat in **Endless** and confirm normal play has no patrol or siren. Return to Main and check the mirror and motion blur.

9. At a recorded tick edit either seed and press **Esc**. The seed and cursor should be unchanged. Enter a new seed and press **Enter** for a fresh attempt. Switch to **Side-by-Side** and check the officer beside you, the signed gap and capture-off status. Record two seconds, pause, verify and seek to the start.
10. Select **Known Feint Benchmark** again and turn Capture off. At the inferred success around #180 look for **Virtual hold broken**. The timeline should show a virtual interruption at #172. The run should continue past #406.
11. For the distant-camera check choose **Empty Highway**. Set player to 325 km/h, police start and cap to 120 km/h and start gap to 150 m. Press **R**, then hold **W** for about 7.5 s. Pause before 640 m of separation. Compare Overhead, Wide and Police live and in replay. Check both path rings, lane markings and barriers. After closing, check the ordinary fog and camera again.

Record preset, both seeds, transmission, assists, capture setting, edited fields, camera, tick and baseline status. Report confusing labels, missed input, unintended changes and whether you could read the officer's commitment without telemetry. Keep tool usability and pursuit enjoyment as separate judgements.

## Original Safari session · before stabilization

Date: 2026-12-29. Branch: milestone/05b-pursuit-lab. Tested the development lab in Safari via Main > B > Pursuit Lab. This is a small exploratory playtest, not a statistical balance or regression test.

## Verdict

The feint mechanism is visibly working in the controlled benchmark: the officer commits to the initial line and continues the wrong way after the player reverses, then corrects. It is not yet proven to be a reliable escape tactic in normal play. Both the benchmark and a manual empty-road feint ended in capture; traffic often confounded the classification or caused a crash. The timing feels consequential rather than a guaranteed trick. The lab exposes the behavior well in telemetry, but the pursuit needs broader repeated playtesting before judging fairness or balance.

The strongest result is the built-in Known Feint Benchmark, repeated with seed 3. Its scripted sequence is described in the lab as wait 54, right 36, left 162. The diagnostic called it successful deception: the officer traveled the wrong way for 0.68 s and 1.44 m, corrected, and the capture hold broke. The player was still ultimately captured when the hold reached 0.80 s. This demonstrates temporary deception, not an escape.

On Empty Highway, holding gas and steering right for about 0.6 s then left for about 1.4 s produced a visible commitment to the right (89% displayed confidence). The officer briefly continued right after reversal before correcting left. At 1.79 s the diagnostic reported a credible commitment and 0.58 s following the false line, but no decisive advantage or recovery disruption. Capture followed at about 4.25 s. Manual timings are approximate.

A reaction-time sensitivity check is important: increasing reaction from 0.125 to 0.3 s and rerunning the benchmark yielded a failed-feint diagnostic at 0.76 s: the officer had not committed or moved toward the initial line before reversal. Capture followed. Reaction was restored to 0.125 afterward. This is one timing combination, not evidence that slower reaction always prevents feints.

## Comparator

On the benchmark recording, the lab reported capture times of 3.36 s normal, 1.52 s reduced prediction, 1.52 s reduced commitment and 3.64 s alternative tuning. On the manual Empty Highway recording, the respective times were 4.25, 3.12, 4.25 and 4.36 s. The lab warned of significant trajectory divergence for the reduced prediction/commitment benchmark variants (and reduced prediction on the manual run). These are useful comparisons of full trajectories, not isolated linear causal effects or general averages.

## Scenario coverage

All ten presets were entered. The following are individual exploratory observations, not pass rates. The two core feint runs are described above.

**Repeated Steering Spam:** The scripted roughly 24 reversals in 1.2 s did not produce a sustained commitment in this run. The officer stayed roughly centered and captured around 1.5 s. This case suggests resistance to rapid spam; it does not establish resistance to every oscillation pattern.

**Single Civilian (seed 7):** With no input, the player hit the slower sedan. On a second run, gas and roughly 0.9 s right steering cleared it. The officer evaluated an OPENING/obstruction before eventual capture.

**Two Openings (seed 11):** A manual right-then-left attempt hit a blocker. At 1.70 s the diagnostic classified the deviation as civilian-induced rather than a successful feint.

**Medium Dense (scenario seed 42, traffic seed 14):** The officer continued right briefly after the manual reversal, but the 1.37 s diagnostic classified the deviation as civilian-induced. The player later crashed after coasting.

**Dense (scenario seed 42, traffic seed 61):** The 1.52 s diagnostic likewise classified civilian-induced deviation. The player narrowly passed a truck then crashed later. These runs demonstrate why traffic-aware attribution matters; neither proves a clean traffic feint.

**Close Pursuit (seed 17, 6 m gap):** A late reversal attempt was captured before reversal; a second attempt starting left also ended in capture. The sample is too small to conclude that feinting is impossible from this gap.

**Side-by-Side (seed 19, capture off):** The officer started alongside, then slowed and repositioned behind as the player accelerated. No incidental contact was observed in that run.

**Officer Recovery:** Initial slip decayed from about -0.028 at 0.3 s to -0.005 at 1.1 s. The active countersteer phase was not observed; this does not validate the full recovery behavior.

## Lab usability and scope

Presets, scenario/traffic seeds, density, capture and scripted runs were exercised. The reaction slider was tested and restored. The seeded benchmark reproduced its key diagnostic on repeat. The deterministic comparator is valuable for comparing the same recorded input, with the divergence caveat above. Other parameter values and all combinations were not swept.

Replay scrubbing, single-step, resume/play and normal speed worked in the tested recording. Telemetry and overhead markers made the officer's commitment and correction easier to inspect than the embodied view. All-on and all-off overlays were tried; all-off removed the debug rings.

All six cameras were viewed. Chase and cockpit showed the road and traffic. Rear, police, overhead and wide showed the vehicles in a blank gray debug space without visible road or traffic meshes in this lab; traffic circles appeared with overlays enabled. This makes position and openings difficult to read in those views, and is an observation about the lab views, not a claim that gameplay traffic is invisible. At this window size, overlay text was small and low-contrast over the road, while all-on rings obscured the cockpit.

## Recommended next checks

Repeat matched feint and no-feint inputs over multiple seeds, gaps and traffic densities; measure capture time, separation, broken holds, collisions and recovery, not just the diagnostic label. Sweep reversal timing and reaction/commitment/prediction independently, and retain the comparator's divergence warning when interpreting results. Include deliberately late reversals, repeat spam, and clean traffic openings.

Reproduce the Officer Recovery case while observing the active countersteer, then test close and side-by-side contacts. Improve lab readability with stronger text contrast and a less cluttered overlay preset; investigate whether the gray debug cameras should display road and traffic context. Finally, run a blind manual playtest in normal gameplay to assess whether the feint is discoverable, legible and rewarding without telemetry. No production balance conclusion follows from these few runs.
