<div align="center">

# Noctule 🦇

### The night crew that finds what nobody can do in your app without a mouse, and fixes it with proof

<a href="https://noctule-night.vercel.app"><img src="docs/05-judges/pictures/hero.webp" width="100%" alt="Nox the bat in the dark. The windows light up, it takes off, and the camera flies out to the whole house at sunrise. Title: Noctule. Tirion writes. SonarQube decides. Omega keeps it running."></a>

**[▶ Watch the demo (2:59)](https://www.youtube.com/watch?v=6SrNq2c3s_4)** &nbsp;·&nbsp; **[🎮 Try it live](https://noctule-night.vercel.app)** &nbsp;·&nbsp; **[🏆 Judges' tour](https://noctule-night.vercel.app/judges/)** &nbsp;·&nbsp; **[🔍 Check our log](https://noctule-night.vercel.app/proof/)** &nbsp;·&nbsp; **[☀️ Morning report](https://noctule-night.vercel.app/morning/)**

[![Quality gate](https://sonarcloud.io/api/project_badges/measure?project=Abhishek222983101_noctule&metric=alert_status)](https://sonarcloud.io/project/overview?id=Abhishek222983101_noctule) [![Coverage](https://sonarcloud.io/api/project_badges/measure?project=Abhishek222983101_noctule&metric=coverage)](https://sonarcloud.io/project/overview?id=Abhishek222983101_noctule) [![checks](https://github.com/Abhishek222983101/noctule/actions/workflows/checks.yml/badge.svg)](https://github.com/Abhishek222983101/noctule/actions/workflows/checks.yml) [![judges](https://github.com/Abhishek222983101/noctule/actions/workflows/judges.yml/badge.svg)](https://github.com/Abhishek222983101/noctule/actions/workflows/judges.yml)

Built for the **WeMakeDevs Night Shift hackathon**, 17 to 23 December 2026, with **Tirion**, **SonarQube** and **Omega**

[LinkedIn post](https://lnkd.in/p/dQghBdfC) · [X post and thread](https://x.com/abhishekislinux/status/2135799354447540377) · [For AI agents: llms.txt](llms.txt)

</div>

---

## Contents
[In 30 seconds](#in-30-seconds) · [For judges](#for-judges) · [The problem](#the-problem) · [The crew](#the-crew) · [How a repair travels](#how-a-repair-travels) · [Tirion, SonarQube, Omega](#tirion-sonarqube-and-omega) · [Score sheet](#score-sheet-with-the-proof-beside-it) · [The nights](#the-official-nights) · [Test it yourself](#test-it-yourself) · [For AI agents](#for-ai-agents) · [Limits](#limits)

## In 30 seconds

| | |
|---|---|
| **Problem** | Some jobs in an app can't be finished without a mouse. The app looks fine, the tests are green, and code checkers walk past it |
| **Idea** | Let an agent that can't see try the job with a keyboard and a real screen reader. Where it gets stuck, people get stuck |
| **Solution** | A night crew. Tirion writes the repair, seven checks try to break it, SonarQube has the last word, Omega keeps it running |
| **Result** | Two nights on a real budget app, 12 h 4 min in the logs; the first ran **6 h 7 min**. In the second: **7 dead ends found, three repaired by Tirion and merged**, each after all seven checks and SonarQube ([pull request 3](https://github.com/Abhishek222983101/actual/pull/3) · [pull request 4](https://github.com/Abhishek222983101/actual/pull/4) · [pull request 5](https://github.com/Abhishek222983101/actual/pull/5)). 6 jobs that already worked were left alone |

## For judges

| You have | Do this | You'll see |
|---|---|---|
| **30 seconds** | [Set a budget with no mouse](https://noctule-night.vercel.app/#try) | Tab stops everywhere except on the amount. Then the repaired version, where it works |
| **3 minutes** | [Watch the demo](https://www.youtube.com/watch?v=6SrNq2c3s_4) | The problem, the crew, Tirion at work, the cut, the night |
| **5 minutes** | [Take the judges' tour](https://noctule-night.vercel.app/judges/) | Six stops, with the proof beside every score |
| **5 minutes and a terminal** | [Run a whole night, killed twice](#test-it-yourself) | No key, no account |

**Chapters:** [0:05 the problem](https://www.youtube.com/watch?v=6SrNq2c3s_4&t=5s) · [0:37 the crew](https://www.youtube.com/watch?v=6SrNq2c3s_4&t=37s) · [1:06 what the screen reader hears](https://www.youtube.com/watch?v=6SrNq2c3s_4&t=66s) · [1:16 Tirion at work](https://www.youtube.com/watch?v=6SrNq2c3s_4&t=76s) · [1:36 SonarQube says no](https://www.youtube.com/watch?v=6SrNq2c3s_4&t=96s) · [1:48 pulling the plug](https://www.youtube.com/watch?v=6SrNq2c3s_4&t=108s) · [2:04 the six-hour night](https://www.youtube.com/watch?v=6SrNq2c3s_4&t=124s) · [2:31 check the proof](https://www.youtube.com/watch?v=6SrNq2c3s_4&t=151s)

## The problem

<img src="docs/05-judges/pictures/stuck.webp" width="100%" alt="A real budget app. The Tab key is pressed again and again. The focus goes all the way round the page and never lands on the budget for Gift.">

[Actual Budget](https://github.com/actualbudget/actual) is a popular open-source budget app. We tried one job: change the budget for "Gift". You can try it too, in [its own public demo](https://demo.actualbudget.org).

| Who tried | What happened |
|---|---|
| 🖱 Mouse | One click opens the box |
| ⌨️ Keyboard | Tab goes all the way round the page and never lands on the amount |
| 👂 Orca, a real screen reader | Says "75.00" and nothing else. Enter and Space do nothing |
| 🔎 SonarQube's scan of the whole app | 403 issues. None in the file with this bug |

It isn't only us. When the UK government tested 13 automatic checkers, [12 missed a fake button no key can reach](https://alphagov.github.io/accessibility-tool-audit/results.html) (2018). So a person has to try every job by hand after every release. **That is the chore Noctule takes over.**

<details>
<summary><b>See the same screen with the lights off</b></summary>

![The budget screen of Actual with the lights off. Menus, accounts and balances are lit. Every budgeted amount, category name and spent amount is dark and outlined.](docs/05-judges/pictures/lights-off-budget.png)

*Drawn by Noctule from its own walk. Lit: a keyboard gets there. Outlined: it reacts to a mouse, and no key ever arrives. 64 of 160 parts are dark. Measured on 23 December 2026 with the app's demo data. One expert Orca command does open the box, so we don't claim that blind people can't use the app.*

</details>

## The crew

<img src="docs/05-judges/pictures/crew-card.webp" width="100%" alt="Seven bats in seven rooms: Eye, Ear, Scout, Tirion, Referee, SonarQube and Night Desk.">

Every agent is missing a sense, so none can mark its own work.

| Agent | Has | Never gets | Job |
|---|---|---|---|
| 👀 **Eye** | Mouse, screenshots | The code | Shows the job is possible, and that nothing moved for sighted users |
| 👂 **Ear** | Keyboard, screen reader speech | The screen, the code | Tries the job, records every key and word |
| 🔍 **Scout** | Map, code, SonarQube's findings | The right to change anything | Suggests where to look |
| 🔧 **Hands** (Tirion) | The code, the Ear's recording | The hidden checks | Writes every repair |
| 💥 **Referee** | Plain code, no model | Opinions | Replays the keys and decides |
| 🚪 **Gate** (SonarQube Cloud) | The commit | Everything else | Passes or refuses |
| 📝 **Night Desk** | The log | The right to approve | Pull request and morning report |

## How a repair travels

<img src="docs/05-judges/pictures/repair-flow.webp" width="100%" alt="Eye does the job with a mouse. Ear tries the same job with a keyboard and a screen reader and gets stuck. Tirion writes the repair, and our hook lets it stop only when the job works. The Referee runs six checks. SonarQube is the seventh, on that exact commit. The Night Desk merges on our fork and writes the morning report. Any no goes back to Tirion with the reason. Omega saves every step before the next one starts.">

**A repair counts only if all seven hold:**

| # | Check | Asked by |
|---|---|---|
| 1 | The same keys now finish the job, and the screen reader says what the control is | Ear + Referee |
| 2 | After a reload the new value is really there | Referee |
| 3 | It also works for a case nobody told Tirion about | Referee |
| 4 | With the repair taken out, the job fails again | Referee |
| 5 | The screen looks the same, apart from the focus ring | Eye |
| 6 | The app's own type check, lint and tests pass | Referee |
| 7 | SonarQube passes this exact commit, with its gate unchanged | SonarQube |

Anything else is reported as **Fine already**, **Needs a person**, **Refused** or **Unclear**.

## Tirion, SonarQube and Omega

### 🔧 Tirion writes, and can't just say "done"

<img src="docs/05-judges/pictures/hook.webp" width="100%" alt="Tirion says it is done. The Stop hook walks the page, finds that the job still fails, and sends it back.">

### 🔌 Omega keeps going when we pull the plug

<img src="docs/05-judges/pictures/plug.webp" width="100%" alt="The house goes dark in the middle of a repair, then the power comes back and the crew carries on.">

### 🚪 What each one does, and what breaks without it

| | What it does here | Without it | Proof | Code |
|---|---|---|---|---|
| **[Tirion](https://www.tirioncode.com/)** | Writes every repair in a named session that survives a kill. A Stop hook refuses "done" until the job works by keyboard. 28 commits on `main` carry the id of their Tirion session | A list of faults, and nobody to fix them | ["Done" refused, then allowed](docs/05-judges/evidence/till-price/stop.jsonl) · [a merged repair](https://github.com/Abhishek222983101/actual/pull/2) · [its work order](docs/05-judges/evidence/rehearsal/order.md) | [run.ts](src/hands/run.ts) · [judge.ts](src/hands/judge.ts) |
| **[SonarQube Cloud](https://sonarcloud.io/project/overview?id=Abhishek222983101_noctule)** | Passes or refuses one exact commit. Its reasons become Tirion's next instruction. It gates our own code too | Repairs that work, and rot | [Refused a repair that worked: 17.1% copied. The next had 1.2% and passed](https://github.com/Abhishek222983101/actual/pull/1) · [refused a dead end by itself](https://github.com/Abhishek222983101/noctule/pull/53) | [sonar.ts](src/gate/sonar.ts) · [words.ts](src/gate/words.ts) |
| **[Omega](https://github.com/future-agi/omega)** | Durable steps, a tool journal, a verified task tree, a verdict ledger and a society of seven roles | One power cut, and the night is lost | [Every cut](docs/05-judges/evidence/kills.json) · [11 more nights](docs/05-judges/evidence/kills-second.json) | [driver.ts](src/night/driver.ts) · [durable.ts](src/night/durable.ts) · [crew.ts](src/night/crew.ts) · [verdict.ts](src/night/verdict.ts) |

**All three in one line:** Omega hands every repair to Tirion, SonarQube has to pass that exact commit, and only then can Omega's verdict say "promote". Only a "promote" can merge. [The path of one fix, step by step](docs/01-product/SPONSOR-MATRIX.md#the-path-of-one-fix)

<img src="docs/05-judges/pictures/repaired.webp" width="100%" alt="The repaired table: Tab lands on the budget for Gift, 100 is typed, Enter saves it.">

*The repaired table on our site, a small model of the real screen. The repair in it is Tirion's.*

## Score sheet, with the proof beside it

| Points | What you score | What we have | Check it |
|---|---|---|---|
| **25** | **Tirion + SonarQube** | Tirion writes every repair behind our Stop hook. SonarQube reads every commit. Our own `main`: gate passed, 22,448 lines, 90.6% run by a test, 13 issues found and closed, 0 open | [Gate, live](https://sonarcloud.io/project/overview?id=Abhishek222983101_noctule) · [issues we fixed](https://sonarcloud.io/project/issues?id=Abhishek222983101_noctule&issueStatuses=FIXED) · [merged pull requests](https://github.com/Abhishek222983101/noctule/pulls?q=is%3Apr+is%3Amerged) |
| **25** | **Omega** | 31 test nights on our small demo app, killed 40 times. 31 of 31 finished, nothing done twice | `node src/cli.ts demo --kill` · [every cut](docs/05-judges/evidence/kills.json) |
| **20** | **Both together** | SonarQube's "no" is Tirion's next instruction, inside Omega's verified tree. And [SonarQube's own gate can refuse a dead end](https://github.com/Abhishek222983101/noctule/pull/53) | [Sponsor matrix](docs/01-product/SPONSOR-MATRIX.md) |
| **20** | **Would a team leave it running?** | It works in a copy, may not move one pixel, asks when it is unsure, and writes down what went wrong | [Threat model](docs/02-architecture/THREAT-MODEL.md) · [morning report](https://noctule-night.vercel.app/morning/) · [limits](docs/05-judges/LIMITS.md) |
| **10** | **Video** | 2 min 59 s | [Watch](https://www.youtube.com/watch?v=6SrNq2c3s_4) |

**Every claim with its proof, one line each: [PROOFS.md](docs/05-judges/PROOFS.md)**

## The official nights

<img src="docs/05-judges/pictures/night-card.webp" width="100%" alt="One night on a real app: 13 jobs tried, 7 dead ends found, 3 repaired and merged.">

Two nights on Actual Budget, **12 h 4 min in the logs**.

| Night | In one log | Dead ends found | Repaired and merged | Log |
|---|---|---|---|---|
| 23 December, 15:34 to 21:40 | **6 h 7 min** | 9 of 19 jobs | 0 | [night.jsonl](runs/2026-12-23-actual/night.jsonl) |
| 24 December, 02:39 to 08:37 | 5 h 57 min | 7 of 13 jobs | **3** | [night.jsonl](runs/2026-12-24-actual/night.jsonl) |

The second night in full:

| Tried | Dead ends | Repaired and merged | Worked already | Refused | Unclear |
|---|---|---|---|---|---|
| 13 | **7** | **3** | 6 | 1 | 3 |

- **Three repairs by Tirion went all the way**: [pull request 3](https://github.com/Abhishek222983101/actual/pull/3) · [pull request 4](https://github.com/Abhishek222983101/actual/pull/4) · [pull request 5](https://github.com/Abhishek222983101/actual/pull/5). All seven checks passed, and not one pixel changed.
- **SonarQube had the last word.** It refused a repair that worked, because 4.3% of its lines were copies and the limit is 3%. Tirion rewrote it, the next version had 2.1%, and only that one was merged ([pull request 4](https://github.com/Abhishek222983101/actual/pull/4)).
- **No false alarm.** The six jobs that work by keyboard were left alone.
- **We stopped it twice for a moment**, at 04:26 and 05:37, because checks of ours doubted good repairs. We repaired them in the open, and the night carried on in the step it was in. The longest stretch nobody touched is 3 h 0 min. [What happened](docs/04-build/NIGHT-PLAN.md)
- **The first night was started again by hand twice too**, at 18:12 and 18:28; its longest stretch nobody touched is 3 h 12 min. [Its folder](runs/2026-12-23-actual) stays as it was.
- **Every line can be checked.** Each one is sealed to the line before it.

<img src="docs/05-judges/pictures/proof.webp" width="100%" alt="The proof page. The browser checks 434 lines and says Whole. One word is changed, and it says Broken at line 23.">

[The log](runs/2026-12-24-actual/night.jsonl) · [the whole folder](runs/2026-12-24-actual) · [check it in your browser](https://noctule-night.vercel.app/proof/) · [the morning report](https://noctule-night.vercel.app/morning/)

## Test it yourself

**1. In your browser, nothing to install**
1. Open [the budget app's own demo](https://demo.actualbudget.org) and click **Try the demo**. Let go of the mouse and try to set Gift to 100.
2. Do the same on [our repaired table](https://noctule-night.vercel.app/#try).
3. Open [the proof page](https://noctule-night.vercel.app/proof/), change one word of the log, and see it break.

**2. In a terminal, no key and no account** (Node 22 and git)
```bash
git clone https://github.com/Abhishek222983101/noctule && cd noctule
npm ci && npx playwright install chromium
node src/cli.ts demo --kill               # a whole night, killed inside a repair and inside a merge
node src/cli.ts break till-change-price   # the repair goes in, comes out, goes in: yes, no, yes
node src/cli.ts score                     # three hidden faults: how many does the crew find?
```
Nothing to install it on? [GitHub runs these commands on a clean machine](https://github.com/Abhishek222983101/noctule/actions/workflows/judges.yml).

**3. On your own app, from inside Tirion**
```bash
tirion plugins marketplace add Abhishek222983101/noctule
tirion plugins install noctule@noctule
```
Then ask: "What does this page sound like?" [More about the plugin](plugin/README.md)

## For AI agents
Reading this for a judge? Start with **[llms.txt](llms.txt)**: the project map, every claim with its evidence file, and the commands to test it. Please try to prove us wrong.

```text
Read llms.txt and docs/05-judges/PROOFS.md in this repository. Pick the five claims that matter most
for the score. For each one open the evidence file, run the command if there is one, and say
"holds", "does not hold" or "could not check", with the file and line. Then read
docs/05-judges/LIMITS.md and name the weakest point of the project.
```

## Limits
- It does not replace testing with disabled people. It clears blockers so their time goes to harder problems.
- It never calls an app "accessible" or "compliant". It says which job ran, with which screen reader and version.
- It never merges into someone else's project. Repairs go to our own fork.
- One laptop, one screen reader, one real app so far. [All limits, said straight](docs/05-judges/LIMITS.md)

## What comes next
Every release, not only one night: install the plugin, name your jobs, and wake up to one page. A finished night can be replayed [without any model](docs/05-judges/PROOFS.md), so a repair that disappears is noticed the next day.

## Find your way around
| Folder | What is in it |
|---|---|
| [`src/`](src) | The crew: [senses](src/senses), [hands](src/hands), [referee](src/referee), [gate](src/gate), [night](src/night), [report](src/report) |
| [`runs/`](runs) | The official night: its log and every job |
| [`docs/05-judges/`](docs/05-judges) | [Guide](docs/05-judges/JUDGES.md), [proofs](docs/05-judges/PROOFS.md), [limits](docs/05-judges/LIMITS.md), evidence |
| [`docs/02-architecture/`](docs/02-architecture) | [How it works](docs/02-architecture/SYSTEM-ARCHITECTURE.md), [the checks](docs/02-architecture/CHECKS.md), [threat model](docs/02-architecture/THREAT-MODEL.md) |
| [`plugin/`](plugin) · [`demo-app/`](demo-app) · [`site/`](site) | The Tirion plugin, the [small demo app](https://noctule-till.vercel.app), the website |

[All documents](docs/CONTEXT.md) · [In plain words](docs/01-product/OVERVIEW.md) · [What is done](docs/04-build/CURRENT-STATE.md)

---

Screen reader driven by [Guidepup](https://www.guidepup.dev). Other AI tools used: Claude Code, for planning, review, documents, the website and part of the code. [MIT licence](LICENSE)

**Thank you to [WeMakeDevs](https://www.wemakedevs.org), [Sonar](https://www.sonarsource.com) and [Future AGI](https://github.com/future-agi) for Night Shift.**
