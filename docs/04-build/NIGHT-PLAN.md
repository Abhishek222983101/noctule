# Plan of the second official night
> Written before it starts. What happened goes into [CURRENT-STATE](CURRENT-STATE.md) and the night's own log, good or bad.

**Why again:** the first night ([log](../../runs/2026-12-23-actual/night.jsonl)) merged nothing. Each cause has its answer here.

| What stood in the way | What is different now |
|---|---|
| Our walk never pressed Enter on a table, so it called rows unreachable that aren't, and refused a repair for the same reason | Enter goes in, Tab moves through the cells, Escape comes out. The page is walked with Tab and with Shift+Tab before anything is called unreachable |
| The model took a minute for an answer. Tirion waited 20 of its 25 minutes | DeepSeek V4.1 Flash repairs and listens, GLM-5.3 Flash takes the third try. Both answered in under 5 seconds when we measured |
| Six jobs ended "unclear", most by faults of our listener | Repaired on 23 December ([LIMITS](../05-judges/LIMITS.md)), each with a test |
| Our film render took the memory | Nothing else heavy runs on the laptop until the night has ended |
| A dead process waited for a person | A watcher starts the same night again, and writes down when |

## The jobs: 13
| Kind | Jobs |
|---|---|
| No key gets there (6) | fold a group, open what was spent, set a budget, show three months, take back held money, open a schedule |
| Works, but never says for which row (1) | open a tag's purchases |
| Works already, so the crew must leave them alone (6) | add a purchase, open an account, open the account form, open last month, open a report's month, rename a payee |

Left out, and why: starting a payee's rule and describing a tag. A keyboard gets into those tables with Enter, but with the real screen reader in Firefox Enter does not go in (tried by us at 02:02). A name on the cell alone can't repair that. Deleting a payee, deleting a tag and merging two payees need two repairs each, because the menu they end in never says which choice is lit. Seeing the purchases of one tag inside an account: the row turns into fields when it is entered, and the tag is gone. That needs a new design, not a repair.

## Two starts
| Start | Tag | What happened |
|---|---|---|
| 24 December, 02:07 | `night-4` | Stopped by hand at 02:39. On the first job that needs a repair, the listener heard the whole page twice and used up its 12 minutes both times, so the job ended "unclear" and never reached Tirion. Four jobs that already work ended "fine". No repair had started |
| 24 December, 02:39 | `night-5` | The official one. When the whole page was heard, the time or the keys are used up and a last look finds the job not done, that now counts as a dead end. A listening takes at most 8 minutes |

**A stop by hand in the official night, at 04:26.** Tirion's first repair ("Set a budget amount") passed its first three checks. The fourth takes the repair out again, and our bench called itself unsure, because a new test file of the repair doesn't exist in the code before it. The job ended "unclear" and stays so. Every repair that adds a file would have ended the same way. We stopped the night between two steps, repaired that one rule ([pull request 85](https://github.com/Abhishek222983101/noctule/pull/85), tag `night-6`, with a test that repeats the fault) and carried on with the same night, in the step it was in. So this night did not run untouched from start to end.

**A second stop by hand, at 05:37.** The repair of "Fold away the Bills group" passed every check except the picture comparison, which ran into its time limit twice, so the job ended "unclear" and stays so. The page was still open while the bench went back to the code before the repair, and the next load took 24 seconds and more. We repeated it in a separate copy of the app, repaired it ([pull request 89](https://github.com/Abhishek222983101/noctule/pull/89), tag `night-7`, 2 to 3 seconds in nine switches) and carried on in the step the night was in. Two more changes came along: Tirion may take 100 steps a turn instead of 60 ([86](https://github.com/Abhishek222983101/noctule/pull/86)), and the second check can no longer pass without comparing what was said ([88](https://github.com/Abhishek222983101/noctule/pull/88)). While we repeated the fault, at 05:12, our copy rebuilt some generated files inside the night's app folder. They came from the same source code, and we compared them.

The first start counts for nothing but this lesson. Its hours are not added to the second.

## Rules
- At least 6 hours, one log, from a tag nobody changes afterwards. Nobody touches the folder, the app or its port. This rule was broken twice, at 04:26 and 05:37: see above.
- If something breaks, it stays in the log and goes into LIMITS.
- At most 8 dollars for the models, below the 14 that the plan allows in five hours. Below 1 GB of free disk no new job starts. Three tries a job. All seven checks, SonarQube's gate unchanged.
- After the last job every opened route is pressed again until morning.
- A number is used in public only after `noctule verify` counted it.
