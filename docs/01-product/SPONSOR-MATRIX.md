# What the event asks for, and where we answer it
> Left: the event's words. Right: the part of Noctule that answers, and how anyone can check. The **Proof** column is filled only when the proof exists.

## Tirion + SonarQube (25)
| Asked | What we built | Proof |
|---|---|---|
| Central to the build | Tirion writes every fix of the night: there is no other way for code to change. It wrote a good part of Noctule too: 28 commits on `main` carry their Tirion session. Every pull request went through SonarQube, which refused some of ours on the way | [Merged pull requests](https://github.com/Abhishek222983101/noctule/pulls?q=is%3Apr+is%3Amerged), [PROOFS](../05-judges/PROOFS.md) |
| Issues found and fixed where you can see it | A working fix refused for 17.1% copied lines, sent back in plain words, passed at 1.2%. The clean-up lane lists each SonarQube issue with its link before and after | [Pull request 1](https://github.com/Abhishek222983101/actual/pull/1); [pull request 4](https://github.com/Abhishek222983101/actual/pull/4), in the night: 4.3%, then 2.1%, merged; [the night's report](../../runs/2026-12-24-actual/REPORT.md) |
| Gate passes on real code | A 366,000-line app and our own repository, gate unchanged | [Our project](https://sonarcloud.io/project/overview?id=Abhishek222983101_noctule); on the app, 3 pull requests merged by the night: [the report](../../runs/2026-12-24-actual/REPORT.md) |
| More than a prompt | Stop hook: no "done" until the job works. Fence. Named sessions that survive a kill. A plugin others can install | [Refused, sent back, passed](../05-judges/evidence/till-price/stop.jsonl) by our hook on a real run; `kill -9` proof in [PROOFS](../05-judges/PROOFS.md); [plugin](../../plugin/README.md), installed from GitHub with two commands |

## Omega (25)
| Asked | What we built | Proof |
|---|---|---|
| Its parts, not just its name | `SubagentSupervisor` runs Tirion with a clean environment, `LocalSandbox` its workspace, `runAgent` the Ear, `createRetryingModelProvider` with `withRefusedRetry` waits out a busy model service | `src/hands/`, `src/senses/ear/`, `src/brain/` |
| Clear roles | Seven, each missing something on purpose | [CREW.md](../02-architecture/CREW.md) |
| Handoffs | A file with evidence, and a receipt in Omega's society ledger | `crew.jsonl` in the folder `noctule demo` prints |
| Saved progress | Omega checkpoints, written to disk before the next step | [kills.json](../05-judges/evidence/kills.json): cut inside every kind of step |
| No repeated work after restart | Omega's tool journal refuses any step we did not mark as safe to repeat | `noctule demo --kill` |
| Long run | 6 h or more, waiting counted separately | Two nights, 12 h 4 min in the logs: 5 h 57 min on 24 December ([the log](../../runs/2026-12-24-actual/night.jsonl)) and 6 h 7 min on 23 December ([the log](../../runs/2026-12-23-actual/night.jsonl)). Each was stopped or started again by hand twice; the longest stretch nobody touched is 3 h 12 min in the first and 3 h 0 min in the second |
| Readable log | One plain sentence per line | `runs/…/night.jsonl` |

## Both together (20, and the tie-break)
| Asked | What we built |
|---|---|
| Omega hands **every** code change to Tirion | There is no other code path that writes to the app |
| Nothing merges until SonarQube passes it | The merge of a repair needs Omega's `promote`, which needs SonarQube's receipt for that commit. The clean-up lane merges on SonarQube's pass and the replayed routes, without a verdict of its own |
| The two make each other better | SonarQube's refusal becomes Tirion's next instruction inside Omega's verified tree. SonarQube's issue list picks the clean-up work. And SonarQube learns to hear: with our findings imported, its unchanged gate [refused a pull request](https://github.com/Abhishek222983101/noctule/pull/53) because a job on it can't be finished by keyboard |

### The path of one fix
1. The sweep and the Ear agree that a job is a dead end. **Omega** records the handoff.
2. **Omega** starts **Tirion** as a durable step, with a clean environment and a named session that survives a kill.
3. **Tirion** edits. Our fence hook refuses what it may not touch. Our Stop hook refuses "done" until the job works by keyboard.
4. The Referee runs its checks. A refusal goes back to **Tirion** with the check's own words.
5. The commit becomes a pull request. **SonarQube** reads exactly that commit. A refusal goes back to **Tirion** in plain words: which lines are copied, and from where.
6. **Omega's** verdict kernel gets seven receipts. Only seven passes, each with its proof on the disk, make a "promote". Only a "promote" can merge.
7. What stays closed goes to **SonarQube** in its import format, `dead-ends.sonar.json`. From then on its gate can refuse a dead end by itself.

## Would a real team leave it running? (20)
| Worry | Answer |
|---|---|
| Will it break things? | Works in a copy. Seven checks. Nothing visible may change |
| Will it flood us? | It sends nothing. You pick |
| What will it cost? | Tonight's crew runs on a free model. The second night replays with no model |
| Will I have to read a lot? | One page, what needs you first |
| Can I trust it? | Every number can be recounted; refusals and misses are shown |

## Video (10) and bonus prizes
[REPORT-SPEC.md](../03-design/REPORT-SPEC.md) for the report and bulletin. Video plan is kept outside this repository until it is made.

## Useful to the people who make these tools
| For | What |
|---|---|
| Sonar | A case where a linter is quiet and the user is stuck, with a way to bring that finding into SonarQube. A Tirion plugin. Notes from real use of the beta |
| Future AGI | A worked recipe for running an outside coding agent as a durable step, including the orphan process trap. Notes on what surprised us |
Both sets of notes: [FEEDBACK.md](../05-judges/FEEDBACK.md).
