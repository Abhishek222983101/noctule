# 04-build: build one part, prove it, tick it

One job: take the next open part from idea to merged.

## Inputs
- Working: `CURRENT-STATE.md`, the next open line
- Working: `BUILD-PLAN.md`, only that part's row and its phase's gate
- Reference: `../_shared/CANON.md`
- Reference: `../_shared/HOUSE-RULES.md`
- Reference: `../02-architecture/MODULES.md`, only the module you touch
- Reference: `../_templates/task.md`

Then the extra files for the phase:

| Phase | Also load |
|---|---|
| 0 | [TECH-STACK](../02-architecture/TECH-STACK.md) |
| 1 | [DATA-MODEL](../02-architecture/DATA-MODEL.md), [JOBS](../02-architecture/JOBS.md) |
| 2 | [CREW](../02-architecture/CREW.md): Eye and Ear, [JOBS](../02-architecture/JOBS.md) |
| 3 | [CREW](../02-architecture/CREW.md): Hands, [THREAT-MODEL](../02-architecture/THREAT-MODEL.md) |
| 4 | [CHECKS](../02-architecture/CHECKS.md) |
| 5 | [CHECKS](../02-architecture/CHECKS.md), [SYSTEM-ARCHITECTURE](../02-architecture/SYSTEM-ARCHITECTURE.md) §12 to §17 |
| 6, 7 | [JOBS](../02-architecture/JOBS.md), [THREAT-MODEL](../02-architecture/THREAT-MODEL.md) |
| 8 | [REPORT-SPEC](../03-design/REPORT-SPEC.md), [DESIGN-SYSTEM](../03-design/DESIGN-SYSTEM.md) |
| 9 | [JUDGES](../05-judges/JUDGES.md) |
| 10 | [LANDING-SPEC](../03-design/LANDING-SPEC.md), [DESIGN-SYSTEM](../03-design/DESIGN-SYSTEM.md), [COMPONENTS](../03-design/COMPONENTS.md) |
| 11 | [SYSTEM-ARCHITECTURE](../02-architecture/SYSTEM-ARCHITECTURE.md) §15 |
| 12 | [JUDGES](../05-judges/JUDGES.md), [PROOFS](../05-judges/PROOFS.md), [LIMITS](../05-judges/LIMITS.md) |

Do NOT load: the whole architecture, other phases, other parts' task sheets.

## Process
1. Fill in the task sheet, with the tests that must fail.
2. Tirion builds the part in its own branch.
3. Someone else reviews it: break the code once and see a test go red.
4. Do the row's "Done when" for real.
5. Open a pull request.

## Outputs
- One merged pull request
- A ticked line with proof in [CURRENT-STATE](CURRENT-STATE.md)
- If it applies: a line in [DECISIONS](DECISIONS.md), an answer in [OPEN-QUESTIONS](OPEN-QUESTIONS.md)

## Check
SonarQube's quality gate passes on that exact commit. This is a check we can't argue with.
