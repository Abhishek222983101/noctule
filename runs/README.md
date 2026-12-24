# The run logs
Two nights on Actual Budget, a real open-source app. **12 h 4 min in the logs.**

| Night | In one log | Tried | Dead ends | Repaired and merged | Open |
|---|---|---|---|---|---|
| 23 December 2026, 15:34 to 21:40 | **6 h 7 min** | 19 jobs | 9 | 0 | [log](2026-12-23-actual/night.jsonl) · [report](2026-12-23-actual/REPORT.md) |
| 24 December 2026, 02:39 to 08:37 | **5 h 57 min** | 13 jobs | 7 | **3** | [log](2026-12-24-actual/night.jsonl) · [report](2026-12-24-actual/REPORT.md) |

Times are India time; the logs themselves are written in UTC (add 5 h 30 min).

**Merged in the second night:** [pull request 3](https://github.com/Abhishek222983101/actual/pull/3) · [pull request 4](https://github.com/Abhishek222983101/actual/pull/4) · [pull request 5](https://github.com/Abhishek222983101/actual/pull/5)

**Started again by hand:** each night twice, the first at 18:12 and 18:28, the second at 04:26 and 05:37. Each time the crew carried on in the job it was in and repeated no finished step. The longest stretch nobody touched is 3 h 12 min in the first night and 3 h 0 min in the second. [What happened](../docs/04-build/NIGHT-PLAN.md)

## Check a log yourself
- **In your browser:** the [proof page](https://noctule-night.vercel.app/proof/) loads the second log from here and checks every line. Change one word and it breaks.
- **On your machine:** `node src/cli.ts verify runs/2026-12-24-actual` counts every number again.

Each line of `night.jsonl` says when, who and what, and is sealed to the line before it.
