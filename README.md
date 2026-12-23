# Noctule

[![Quality gate](https://sonarcloud.io/api/project_badges/measure?project=Abhishek222983101_noctule&metric=alert_status)](https://sonarcloud.io/project/overview?id=Abhishek222983101_noctule) [![Coverage](https://sonarcloud.io/api/project_badges/measure?project=Abhishek222983101_noctule&metric=coverage)](https://sonarcloud.io/project/overview?id=Abhishek222983101_noctule) [![checks](https://github.com/Abhishek222983101/noctule/actions/workflows/checks.yml/badge.svg)](https://github.com/Abhishek222983101/noctule/actions/workflows/checks.yml)

**Turn the lights off and see what is left of your app.**

Noctule is a night crew of AI agents. While you sleep, it uses your web app with only a keyboard and a screen reader. When it hits a job nobody can finish without a mouse, it fixes the code, proves the job can now be finished, and leaves a pull request for you to read in the morning.

**[The story, scroll it](https://noctule-night.vercel.app)** · **[Five minutes for judges](https://noctule-night.vercel.app/judges/)** · [Check the log in your browser](https://noctule-night.vercel.app/proof/) · [Morning report](https://noctule-night.vercel.app/morning/) · [The demo till, live](https://noctule-till.vercel.app) · [For judges, no keys needed](docs/05-judges/JUDGES.md) · [Every claim with its proof](docs/05-judges/PROOFS.md) · [Limits, said straight](docs/05-judges/LIMITS.md)

**[Watch the demo, 2 min 59 s](https://www.youtube.com/watch?v=6SrNq2c3s_4)**

- **A repair that went all the way, on the real app.** Tirion's fix passed all seven checks, the seventh being SonarQube, and was [merged on our fork](https://github.com/Abhishek222983101/actual/pull/2) in the rehearsal before the night.
- **9 dead ends found on the real app**, with [no false alarm on the 3 control jobs](docs/05-judges/PROOFS.md).
- **Pull the plug:** 31 test nights on the small till, killed 40 times, all finished ([evidence](docs/05-judges/evidence/kills.json), [more](docs/05-judges/evidence/kills-second.json)).
- **A log you can check yourself,** [in the browser](https://noctule-night.vercel.app/proof/). Change a line and the seal breaks.

Try it with no key (Node 22 and git):

```bash
git clone https://github.com/Abhishek222983101/noctule && cd noctule
npm ci && npx playwright install chromium
node src/cli.ts demo --kill
```

[![A tall brick house at night with a bat hanging from the street lamp. Each window is one control of a real budget app. Beside it: Take away the mouse, 454 controls go dark.](docs/05-judges/pictures/story.webp)](https://noctule-night.vercel.app)

> Built for the WeMakeDevs Night Shift hackathon (17 to 23 December 2026). **One night on the real app, 6 h 7 min from start to end:** 19 jobs tried, 9 dead ends agreed on by both witnesses, **0 opened up**, 5 fine already, 4 refused, 4 for a person, 6 unclear. It was not untouched: the laptop was restarted once, we repaired one fault of ours at 18:27, and both times we started the night again by hand ([what happened](docs/05-judges/LIMITS.md)). [The report](runs/2026-12-23-actual/REPORT.md) · [the whole log](runs/2026-12-23-actual/night.jsonl)

## For judges
| You score | Start here | Check it yourself |
|---|---|---|
| **Tirion + SonarQube** | Tirion writes every fix of the night, behind a [Stop hook](docs/05-judges/evidence/till-price/stop.jsonl) that refuses "done" until the job works by keyboard. SonarQube refused [a fix that worked](https://github.com/Abhishek222983101/actual/pull/1) for 17.1% copied lines; Tirion's next one had 1.2% and passed. On our own `main`: gate passed, 22,384 lines, 90.6% of them run by a test, [13 issues found and fixed](https://sonarcloud.io/project/issues?id=Abhishek222983101_noctule&issueStatuses=FIXED), 0 open ([asked on 23 December](docs/05-judges/evidence/gate-main.json)) | [Merged pull requests](https://github.com/Abhishek222983101/noctule/pulls?q=is%3Apr+is%3Amerged), each passed by SonarQube for its exact commit |
| **Omega** | Durable steps, a tool journal, a verified task tree, a verdict ledger and a society of seven roles, all in the running night | `node src/cli.ts demo --kill`: killed inside a fix and inside a merge, **0 things happen twice** |
| **The two together** | SonarQube's refusal becomes Tirion's next instruction, inside Omega's verified tree. No repair of a dead end merges without Omega's "promote", and that needs SonarQube's receipt. And it goes on by day: with our finding imported, SonarQube's own gate [refused a pull request](https://github.com/Abhishek222983101/noctule/pull/53) because a job on it can't be finished without a mouse | [The path of one fix](docs/01-product/SPONSOR-MATRIX.md) |
| **Would a team leave it running?** | It can only touch its own copy, seven checks must hold, and what it is unsure of comes to you as a question. The chore is real: when the UK government tested 13 automatic checkers, [12 missed a fake button no key can reach](https://alphagov.github.io/accessibility-tool-audit/results.html) (2018), so a person has to try each job by hand after each release | [The morning report](https://noctule-night.vercel.app/morning/) |

No keys and five minutes: [JUDGES.md](docs/05-judges/JUDGES.md).

## The problem, in one app
[Actual Budget](https://github.com/actualbudget/actual) is a popular open-source budgeting app. We tried one job: change the budget for "Gift".

| Who tried | What happened |
|---|---|
| Mouse | One click opens the box |
| Keyboard only | The amount can't be reached with Tab. The job can't be done |
| Orca, a real screen reader | Says "75.00" and nothing else. Enter and Space do nothing |
| SonarQube's scan of the whole app | 403 issues. None in the file with this bug |

Rules read code. Nobody was checking whether the job could be **finished**.

![The budget screen of Actual with the lights off. Menus, accounts and balances are lit. Every budgeted amount, category name and spent amount is dark and outlined.](docs/05-judges/pictures/lights-off-budget.png)
*The same screen with the lights off, drawn by Noctule from its own walk. Lit: a keyboard gets there. Outlined: it reacts to a mouse, and no key ever arrives. 64 of 160 parts are dark.*

*Measured 23 December 2026 with the app's demo data. One expert Orca command does open the box, so we don't claim that blind people can't use the app.*

## The crew
Every agent is missing a sense, so none can mark its own work.

| Agent | Has | Never gets | Job |
|---|---|---|---|
| **Ear** | Keyboard, screen reader speech | The screen, the code | Tries the job, records every key and word |
| **Eye** | Mouse, screenshots | The code | Shows the job is possible; checks nothing moved for sighted users |
| **Hands** (Tirion) | The code, the Ear's recording | The hidden checks | Writes every code change |
| **Gate** (SonarQube Cloud) | The commit | Everything else | Passes or refuses |
| **Referee** | Plain code, no model | Opinions | Replays the keys and decides |
| **Scout** | Map, code, SonarQube's findings | The right to change anything | Suggests where to look |
| **Night Desk** | The log | The right to approve | Pull request and morning report |

[Omega](https://github.com/future-agi/omega) runs the crew and saves progress before every next step. Pull the plug, start it again, and nothing is done twice.

## What works today
| Part | Seen working |
|---|---|
| Finding a dead end | Sweep and real Orca both fail on the untouched budget app, and both finish on a repaired version |
| An agent that only hears | On the untouched app it gives up and says why. On the repaired one it types 100 and hears "Gift. entry. 100.00" |
| No false alarms | Three other jobs on the same screens finish by keyboard |
| Tirion behind our hooks | Said it was done after adding a label. Refused, sent back, then built a real button |
| A repair on the real app | In the rehearsal, Tirion made the budget groups fold by keyboard: seven checks passed, not one pixel changed, [merged on the fork](https://github.com/Abhishek222983101/actual/pull/2) ([evidence](docs/05-judges/evidence/rehearsal/checks.json)) |
| Checks | Label-only, one-row and renamed-copy fixes are refused. The real fix passes |
| SonarQube hears it too | Its unchanged gate [refused a new dead end](https://github.com/Abhishek222983101/noctule/pull/53). That finding was the only issue on the pull request |
| SonarQube's gate | Reads the verdict for one exact commit. It refused six of our own pull requests |
| The whole night, on a small till | `noctule demo`: four jobs, three opened up, one fine already, no key needed |
| Planted dead ends | Three of three found, no false alarm; [each sense alone misses or can't say some](docs/05-judges/evidence/score.json) |
| Pulling the plug | 31 test nights on the small till, killed 40 times, inside every kind of step: **31 of 31 finished, nothing twice** ([20 nights](docs/05-judges/evidence/kills.json), [11 more](docs/05-judges/evidence/kills-second.json); in a twelfth the step was over before the cut fell, so it is not counted) |

Evidence for each line: [PROOFS](docs/05-judges/PROOFS.md). Live list: [CURRENT-STATE](docs/04-build/CURRENT-STATE.md).

## When does a fix count?
All seven must hold:
1. The same keys now finish the job.
2. After a reload, the saved value is really there.
3. A hidden variation works too.
4. Without the fix, the job fails again.
5. Screenshots match, apart from the focus ring.
6. The app's own tests show nothing newly broken.
7. SonarQube's unchanged quality gate passes on that exact commit.

Anything else is reported as **Fine already**, **Needs a person**, **Refused** or **Unclear**.

## What it does not do
- It does not replace testing with disabled people. It clears blockers so their time goes to harder problems.
- It never calls an app "accessible" or "compliant". It says which job ran, with which screen reader and version.
- It never merges into someone else's project.

## Built with
- **[Tirion](https://www.tirioncode.com/)** writes every fix of the night, and wrote a good part of the crew: 28 commits on `main` carry the id of the Tirion session that made them. By day it is a [plugin](plugin/README.md): `tirion plugins marketplace add Abhishek222983101/noctule`, then `tirion plugins install noctule@noctule`.
- **[Omega](https://github.com/future-agi/omega)** runs the agents, saves every step, and keeps the verdicts.
- **[SonarQube Cloud](https://sonarcloud.io/project/overview?id=Abhishek222983101_noctule)** gates every change, ours included, with its gate unchanged.
- [Guidepup](https://www.guidepup.dev) drives Orca.

Other AI tools used: Claude Code, for planning, review, documents, the website and part of the code.

## More
[In plain words](docs/01-product/OVERVIEW.md) · [How it works](docs/02-architecture/SYSTEM-ARCHITECTURE.md) · [For judges](docs/05-judges/JUDGES.md) · [Limits, said straight](docs/05-judges/LIMITS.md) · [All documents](docs/CONTEXT.md) · [MIT licence](LICENSE)
