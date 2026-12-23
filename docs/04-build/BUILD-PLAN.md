# Build plan
> Phase by phase, small enough that a low-cost model can do each part from this page plus the module's section in [MODULES.md](../02-architecture/MODULES.md). Where we are now: [CURRENT-STATE.md](CURRENT-STATE.md).
> Hand-in closes **23 Dec 2026, 23:59 IST**.

## 1. The day
| Time (IST) | What | Phases |
|---|---|---|
| 05:00 to 06:00 | Repository, gate, names, log | P0, P1 |
| 06:00 to 08:30 | Senses, bench, hands, checks | P2, P3, P4 |
| 08:30 to 10:30 | Omega night driver, kill tests | P5 |
| 10:30 to 12:00 | All jobs, rehearsal on one job, doctor | P6 |
| **12:00, at the latest 17:30** | **The night starts. Nobody touches it** | P7 |
| while it runs | Report, map, site, plugin, demo polish (in other folders) | P8 to P11 |
| 20:00 to 22:30 | Real data in, video, posts | P12 |
| 22:30 to 23:30 | Fresh clone test, hand-in | P12 |

**Last safe moments.** 15:00: if the driver isn't ready, start with the listening watch and jobs 1, 4, 7 only. 17:30: start whatever works, or the six hours are lost.

## 2. What is hard
| Rank | Part | Why | Made safer by |
|---|---|---|---|
| 1 | P5 night driver | Crash safety across Omega, Tirion, git and GitHub | Each piece was tried alone. One side effect per step |
| 2 | P2.4 Ear box | Orca, Firefox, sound server, timing | Working script from the trial |
| 3 | P10 the building | 3D that is light and means something | Page is complete without it |
| 4 | P4 checks | Easy to write a check that never fails | Fake fixes must be refused |
| 5 | P3.2 Tirion runner | Orphans, sessions, limits | Tried with a real kill |
| 6 | everything else | Ordinary work | |

## 3. Rules while building
1. **One part = one branch = one pull request.** Tirion writes the parts of the crew; a commit made in a Tirion session carries its `Tirion-Session` line, and one without that line was made outside Tirion.
2. Nothing merges into `main` until SonarQube passes that commit. If it refuses, the same session gets the words.
3. Tests come with the part. No "tests later".
4. Two parts run side by side only if they touch different folders (column **Lane**).
5. After each part: run tests, merge, one line in CURRENT-STATE.
6. Stuck twice on the same thing: write down what was tried, take the simpler way, log it in DECISIONS.
7. While the night runs, the bench, the fork and `src/` on the bench machine are not touched. Site work happens in another worktree.

**Task sheet:** [TASK-TEMPLATE.md](../_templates/task.md). **Models:** GLM-5.3 Flash by default; GLM-5.4 where marked ★.

---

## P0. Ground
**You can see after this:** a public repository with a green gate.

| Part | Do | Done when | Lane |
|---|---|---|---|
| 0.1 | Public repository, docs, licence, `.gitignore` | Visible on GitHub, no secrets, no private notes | by hand |
| 0.2 | `package.json` (type module, Node ≥ 22.18, pinned deps), strict `tsconfig` with `noEmit`, Vitest with lcov, lint | `npm test` and `npm run check` pass on an empty test | A |
| 0.3 | GitHub Actions: install, check, test, SonarQube scan. `sonar-project.properties`; `site/` and `demo-app/` left out of coverage, still analysed | Gate shows on a pull request. Automatic analysis is off for this repository | A |
| 0.4 | `main` protected: pull request and SonarQube check needed | A direct push is refused | by hand |

## P1. Names and memory
**You can see:** `noctule verify` finds an edited line.

| Part | Files | Done when | Lane |
|---|---|---|---|
| 1.1 Canon | `src/canon.ts`, test reads `docs/_shared/CANON.md` | Changing a limit in one place only makes the test fail | A |
| 1.2 Log | `src/log/log.ts`, `verify.ts` | Append flushes to disk; edit, delete, swap are each found and the line named; a half-written last line after a kill is cut off and noted | A |
| 1.3 Job cards | `src/jobs/card.ts`, `address.ts` | A bad card is refused with the field's name. `row(Gift) > budget` resolves on a sample page | B |
| 1.4 Demo app | `demo-app/`: one HTML file, small script, tiny server. A shop till. Jobs: change a price (dead: click on a plain box), remove an item (dead: icon with no name and no key), open the day's sales (dead: reachable, Enter does nothing), add an item (works) | A mouse finishes all four. Values survive a reload | B |

## P2. Senses
**You can see:** `noctule hear` prints what a page sounds like.

| Part | Files | Done when | Lane |
|---|---|---|---|
| 2.1 Browser | `src/bench/browser.ts`: open from a copy of the saved profile, delete the copy after, retry bench faults 3 times | Two runs of Actual show the same numbers | A |
| 2.2 Eye | `src/senses/eye.ts` | Finishes 4 of 4 demo jobs; pictures of two runs are identical | A |
| 2.3 Sweep | `src/senses/sweep.ts` | Demo: finds 3 dead, 1 fine, and says which kind. Arrow-key list and published shortcuts are covered by test pages | B |
| 2.4 Ear box ★ | `src/senses/ear/box.ts`, `orca.ts` runs inside the container, one JSON line per key over stdin/stdout. `tree.ts` with the same interface | Gift row: same phrases as our saved recording. Container gone after a kill | C |
| 2.5 Ear brain | `src/senses/ear/brain.ts` on Omega `runAgent`; tools and wording from [CREW.md](../02-architecture/CREW.md) | `stuck` refused before a full tour; recorded broken page → stuck; recorded fixed page → done | C |
| 2.6 Map | `src/map/map.ts` | Demo page: counts equal a hand count. Elements where a click does nothing aren't counted | B |

## P3. Hands and bench
**You can see:** Tirion tries to stop, is told no, and carries on.

| Part | Files | Done when | Lane |
|---|---|---|---|
| 3.1 Bench | `src/bench/bench.ts`: start and stop the server, `at(commit)`, freshness check, lock file | Serves the asked commit or fails loudly. Unsaved edits are never lost by a switch: it refuses | A |
| 3.2 Runner ★ | `src/hands/run.ts`, `order.ts` | Clean environment (test prints it); pid file; orphan found and stopped; same session after a kill; limits end a run | B |
| 3.3 Hooks | `src/hands/hooks/stop.ts`, `fence.ts` | Table of 20 tool calls, each allowed or refused as listed. Stop says no with a sentence, at most 4 times | B |

## P4. Checks and gate
**You can see:** three fake fixes, all refused.

| Part | Files | Done when | Lane |
|---|---|---|---|
| 4.1 | `src/referee/heard.ts`, `saved.ts`, `variation.ts`, `redWithout.ts` | Demo: real fix passes; label-only, action-only and one-row fixes fail | A |
| 4.2 | `looksSame.ts`, `ownTests.ts`, `dodges.ts` | A 1 px move is caught; each dodge in the list is caught; an innocent diff isn't | A |
| 4.3 | `src/gate/github.ts` | Run twice: still one branch, one pull request, one merge (fake GitHub) | C |
| 4.4 | `src/gate/sonar.ts`, `words.ts` | Saved real answers: refusal of 9e8500c becomes one clear sentence; an old commit's pass isn't accepted; a time-out is `unclear` | C |

## P5. The night
**You can see:** pull the plug on the demo app, and nothing happens twice.

| Part | Files | Done when |
|---|---|---|
| 5.1 Durable steps ★ | `src/night/durable.ts`: `once(key, step)` on Omega workflow, checkpoint store on disk, tool journal | Kill inside a step, start again: finished ones come from disk; an unmarked step is refused |
| 5.2 Verdict and crew | `src/night/verdict.ts`, `crew.ts` | The four cases of §9.11. Open work is still there after a restart |
| 5.3 Driver ★ | `src/night/driver.ts`: four watches, order by cause, re-sweep before each job, caps, end time | Demo night, recorded patches: 3 opened up, 1 fine |
| 5.4 Command line | `src/cli.ts`, `src/doctor.ts` | Every command in §18 answers `--help`. Doctor names the fix for each problem |
| 5.5 Kill and never-a-pass tests ★ | `tests/kill/`, `tests/never-a-pass/` | A kill in each step kind, on the demo app. Side effects counted: 0 repeated. Every check fed silence, errors and time-outs: none passes |
| 5.6 Clean-up lane ★ | `src/leads/sonar.ts`, `src/night/clean.ts`: SonarQube's open issues, kept only in files a route runs through (Chromium coverage) | One real issue on a scratch branch of the fork: fixed, routes still work, issue gone from the pull request's analysis. An issue in an uncovered file is skipped, with the reason |
| 5.7 Scout (extra) | `src/leads/code.ts`, `src/leads/scout.ts` | Proposes a card; refused until the Eye has finished it. The night runs the same without it |

## P6. Ready for the real app
**You can see:** one real job, start to merge, alone.

| Part | Do | Done when |
|---|---|---|
| 6.1 | `apps/actual/`: settings and 18 job cards from [JOBS.md](../02-architecture/JOBS.md) | The Eye finishes each. Cards it can't finish are dropped and named |
| 6.2 | Close the trial pull request. Set the fork's `master` to the untouched app | `master` is the original |
| 6.3 | Rehearsal: job `budget-fold-group`, everything real, on a branch named `rehearsal` | Done without help. One `kill -9` in the middle |
| 6.4 | Reset. Doctor green. Heavy programs closed by the owner. Sleep blocked | `noctule doctor` prints "ready" |

## P7. The official night
| Part | Do | Done when |
|---|---|---|
| 7.1 Freeze | Tag `night-1`. Bench, fork and tokens checked by `doctor`. Night worktree separate from the one used for P8 to P11 | Doctor prints "ready"; the tag is on GitHub |
| 7.2 Start | `systemd-inhibit` around `noctule night --app actual`, detached from the terminal. First hash in the first pull request | First log line on disk; the process survives closing the terminal |
| 7.3 Watch, hands off | Read the log about every 30 minutes. Never type, edit or restart unless it has stopped | 6 h or more from first to last line |
| 7.4 Close | `noctule verify`, then commit the night folder after the secret scan | Chain whole; every merged pull request has a pass for its exact commit |

**If it stops by itself:** start it again with the same command, and say so in the report. Don't edit the log.

## P8. Report (while the night runs)
| Part | Files | Done when |
|---|---|---|
| 8.1 | `src/report/build.ts`, `REPORT.md` writer | Trial night gives a report; a changed number is caught by `verify` |
| 8.2 | `site/src/report/` | Follows REPORT-SPEC; reads well at 360 px and without JavaScript |
| 8.3 | `src/report/bulletin.ts` | Script from the template; voice; transcript |
| 8.4 | `src/report/sonar.ts` and a pull request on our repository with one planted dead end | It shows in SonarQube. Whatever the gate does is written in OPEN-QUESTIONS and FEEDBACK. The planted dead end is never merged |
| 8.5 | `src/score.ts`: `noctule score` runs the crew on the demo app and compares with the answer key | Found, missed and false alarms written to `docs/05-judges/PROOFS.md`, misses included |

## P9. By day
| Part | Files | Done when |
|---|---|---|
| 9.1 | `plugin/`, `.agents/plugins/marketplace.json` | Installs into a clean Tirion home; the Stop hook works on the demo app |
| 9.2 | `noctule demo --kill`, `--live`, `--orca` | Works from a fresh clone in another folder |
| 9.3 (extra) | `noctule break <job>` | One command: fix out, check goes red, fix back in, tree clean |

## P10. The site
Follow [LANDING-SPEC.md](../03-design/LANDING-SPEC.md), in the order of its last section. Each step is a page we could hand in.

| Part | Do | Done when |
|---|---|---|
| 10.1 | Tokens, all sections in HTML, trial data with a visible label, deployed | Complete page without 3D; live link |
| 10.2 | Building, sky, windows from the map file | Windows equal the map's count; speed budget holds |
| 10.3 | Try-it table, recording player | Before and after behave like the real app; never traps focus |
| 10.4 | Fuse box | Works by mouse, touch, Space and plain button |
| 10.5 | Rooms and Nox | Each room shows its missing sense; page complete without it |
| 10.6 | Keyboard, Orca, 360/768/1440 px, no 3D, reduced motion, sound off | Pictures of each looked at; contrast test passes |
| 10.7 | Noctule on its own site | No dead ends, or they are fixed |

## P11. Second night
| Part | Do | Done when |
|---|---|---|
| 11.1 | `noctule night --replay`: every known route, no model | A test proves no model call is made |
| 11.2 | Run it on the final code | Time and cost in the report |
| 11.3 | Take one fix out on a scratch branch and replay | That route is reported, with the last good commit |

## P12. Hand-in
| Part | Done when |
|---|---|
| 12.1 Real data everywhere; PROOFS filled; claims without proof removed | No "after build" left in docs |
| 12.2 README with pictures, other AI tools listed | A stranger can run the demo |
| 12.3 Video, 3:00 at most | Tirion building, crew working, plug pulled, report |
| 12.4 Fresh clone on a clean folder | All commands in JUDGES work |
| 12.5 Posts, feedback form, submission form | **Owner does these** |

## What only the owner can do
Register on the event page. Star Omega. Close heavy programs before P7. Record or approve the voice in the video. Publish posts. Send the form. Revoke the SonarQube token afterwards.
