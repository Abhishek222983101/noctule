# Noctule on one screen: how a night runs

Find it, prove it, fix it, prove it again, gate it, tell the morning.

| Step | Who | Leaves behind | Moves on only if |
|---|---|---|---|
| 1. Try the job | Sweep, then Ear with real Orca | every key and every word heard | both say it can't be finished |
| 2. Show it is possible | Eye, with a mouse | pictures, the saved value | the mouse finishes it |
| 3. Fix the code | Hands: Tirion | a commit | its stop hook sees the job work |
| 4. Prove the fix | Referee, plain code | seven answers with evidence | all of its checks say yes |
| 5. Gate it | SonarQube Cloud | a pass or a refusal for that commit | it passed |
| 6. Tell the morning | Night Desk | pull request, report | every number has its log lines |

A refusal at 4 or 5 goes back to step 3 in the same Tirion session, with the reason. An error, silence or time-out is never a pass.

**Stable, the same every night:** [CANON](docs/_shared/CANON.md), [house rules](docs/_shared/HOUSE-RULES.md), the job cards in [JOBS](docs/02-architecture/JOBS.md).
**New every night:** one folder under `runs/`, described in [DATA-MODEL](docs/02-architecture/DATA-MODEL.md).

These steps are run by Omega and not by an agent walking folders, because a night needs crash safety and branches. The folders are organised the same way so that a person or an agent can follow it.
