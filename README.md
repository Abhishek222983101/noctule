# Noctule

**Turn the lights off and see what is left of your app.**

Noctule is a night crew of AI agents. While you sleep, it uses your web app with only a keyboard and a screen reader. When it hits a job nobody can finish without a mouse, it fixes the code, proves the job can now be finished, and leaves a pull request for you to read in the morning.

> **Status: being built** for the WeMakeDevs Night Shift hackathon (17 to 23 December 2026). Results are added here only after a run has produced them.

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
| Checks | Label-only, one-row and renamed-copy fixes are refused. The real fix passes |
| SonarQube's gate | Reads the verdict for one exact commit. It refused six of our own pull requests |
| Pulling the plug | `kill -9` in the middle; the next start finished the rest, nothing twice |

Evidence for each line: [PROOFS](docs/05-judges/PROOFS.md). Still being built: the unattended night, the report and the story page. Live list: [CURRENT-STATE](docs/04-build/CURRENT-STATE.md).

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
Tirion wrote nearly all of the tool's code and writes every fix of the night. Omega runs the agents. SonarQube Cloud gates every change. [Guidepup](https://www.guidepup.dev) drives Orca.
**Other AI tools used:** Claude Code, for research, planning, documents and review, for the website, and from midday on 23 December for finishing and tidying code. Those pull requests say so.

## More
[In plain words](docs/01-product/OVERVIEW.md) · [How it works](docs/02-architecture/SYSTEM-ARCHITECTURE.md) · [For judges](docs/05-judges/JUDGES.md) · [What we got wrong](docs/05-judges/LIMITS.md) · [All documents](docs/CONTEXT.md) · [MIT licence](LICENSE)
