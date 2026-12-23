# What the event asks for, and where we answer it
> Left: the event's words. Right: the part of Noctule that answers, and how anyone can check. The **Proof** column is filled only when it exists. Until then it says "after build" or "after the night".

## Tirion + SonarQube (25)
| Asked | What we built | Proof |
|---|---|---|
| Central to the build | Every part of Noctule is a Tirion session → pull request → SonarQube. SonarQube refused six of our own pull requests on the way | [Merged pull requests](https://github.com/Abhishek222983101/noctule/pulls?q=is%3Apr+is%3Amerged), [PROOFS](../05-judges/PROOFS.md) |
| Issues found and fixed where you can see it | A working fix refused for 17.1% copied lines, sent back in plain words, passed at 1.2%. The clean-up lane lists each SonarQube issue with its link before and after | [Pull request 1](https://github.com/Abhishek222983101/actual/pull/1); rest after the night |
| Gate passes on real code | A 366,000-line app and our own repository, gate unchanged | after build |
| More than a prompt | Stop hook: no "done" until the job works. Fence. Named sessions that survive a kill. A plugin others can install | [Refused, sent back, passed](../05-judges/evidence/till-price/stop.jsonl) by our hook on a real run; `kill -9` proof in [PROOFS](../05-judges/PROOFS.md); plugin after build |

## Omega (25)
| Asked | What we built | Proof |
|---|---|---|
| Its parts, not just its name | `SubagentSupervisor` runs Tirion with a clean environment, `LocalSandbox` its workspace, `runAgent` the Ear, `createRetryingModelProvider` with `withRefusedRetry` waits out a busy model service | `src/hands/`, `src/senses/ear/`, `src/brain/` |
| Clear roles | Seven, each missing something on purpose | [CREW.md](../02-architecture/CREW.md) |
| Handoffs | A file with evidence, and a receipt in Omega's society ledger | after the night: `crew.jsonl` |
| Saved progress | Omega checkpoints, written to disk before the next step | kill tests |
| No repeated work after restart | Omega's tool journal refuses any step we did not mark as safe to repeat | `noctule demo --kill` |
| Long run | 6 h or more, waiting counted separately | after the night |
| Readable log | One plain sentence per line | `runs/…/night.jsonl` |

## Both together (20, and the tie-break)
| Asked | What we built |
|---|---|
| Omega hands **every** code change to Tirion | There is no other code path that writes to the app. A test checks it |
| Nothing merges until SonarQube passes it | The merge step needs Omega's `promote`, which needs SonarQube's receipt for that commit |
| The two make each other better | SonarQube's refusal becomes Tirion's next instruction inside Omega's verified tree. SonarQube's issue list picks the clean-up work. Our dead ends can be shown inside SonarQube |

## Would a real team leave it running? (20)
| Worry | Answer |
|---|---|
| Will it break things? | Works in a copy. Seven checks. Nothing visible may change |
| Will it flood us? | It sends nothing. You pick |
| What will it cost? | Cents per fix, with a cap. Second night replays with no model |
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
