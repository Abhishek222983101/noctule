# 02-architecture: how it works

| Question | File |
|---|---|
| The whole system, its reasons and its failures | [SYSTEM-ARCHITECTURE](SYSTEM-ARCHITECTURE.md). Long: for reading once, or by section |
| One folder of code: interface and rules | [MODULES](MODULES.md) |
| Who does what, and what each agent is never shown | [CREW](CREW.md) |
| The seven checks and the tricks they catch | [CHECKS](CHECKS.md) |
| Files on disk and their formats | [DATA-MODEL](DATA-MODEL.md) |
| Tonight's jobs | [JOBS](JOBS.md) |
| Why these libraries | [TECH-STACK](TECH-STACK.md) |
| What holds when nobody watches | [THREAT-MODEL](THREAT-MODEL.md) |

**When code and these files disagree,** fix one of them in the same change and say which in [DECISIONS](../04-build/DECISIONS.md).
**Check:** `python3 -I _tools/links.py`, and the test that compares CANON with the code.
