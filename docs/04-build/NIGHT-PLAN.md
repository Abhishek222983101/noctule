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

## The jobs: 15
| Kind | Jobs |
|---|---|
| No key gets there (6) | fold a group, open what was spent, set a budget, show three months, take back held money, open a schedule |
| Works, but never says for which row (3) | start a payee's rule, describe a tag, open a tag's purchases |
| Works already, so the crew must leave them alone (6) | add a purchase, open an account, open the account form, open last month, open a report's month, rename a payee |

Left out, and why: deleting a payee, deleting a tag and merging two payees need two repairs each, because the menu they end in never says which choice is lit. Seeing the purchases of one tag inside an account: the row turns into fields when it is entered, and the tag is gone. That needs a new design, not a repair.

## Rules
- At least 6 hours, one log, from a tag nobody changes afterwards. Nobody touches the folder, the app or its port.
- If something breaks, it stays in the log and goes into LIMITS.
- At most 8 dollars for the models, below the 14 that the plan allows in five hours. Below 1 GB of free disk no new job starts. Three tries a job. All seven checks, SonarQube's gate unchanged.
- After the last job every opened route is pressed again until morning.
- A number is used in public only after `noctule verify` counted it.
