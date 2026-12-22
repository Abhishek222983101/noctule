# Noctule: system architecture

> **The plan of record.** If another doc disagrees with this one, this one wins, except for names and limits, which live in [CANON.md](../CANON.md).
> Marks used here: **[MEASURED]** we ran it on 23 Dec 2026 and saw it. **[DESIGN]** decided, not built yet. **[OPEN]** still to be settled, see [OPEN-QUESTIONS.md](../04-build/OPEN-QUESTIONS.md).

## Contents
0. How to read this
1. Noctule on one page
2. The problem, with evidence
3. How it thinks: ten rules
4. Master diagram
5. One job, from start to finish
6. Where everything runs
7. The crew and how work is handed over
8. The bench
9. Modules in depth
10. Omega: what we use and why
11. Tirion: what we use and why
12. States of a job
13. SonarQube: before, during and after
14. Pull the plug: what happens, second by second
15. The second night
16. The four watches and the two lanes
17. Data on disk
18. The command line
19. The site and the morning report
20. When things go wrong
21. Safety
22. Time, memory and cost
23. Testing Noctule itself
24. Repository layout
25. What is new, what is borrowed, what we do not claim
26. References

---

## 0. How to read this
**A person:** sections 1, 2, 4, 5 and 14. Fifteen minutes. Then [OVERVIEW.md](../01-product/OVERVIEW.md) if you want it in plainer words.

**An agent building a part:** read `AGENTS.md`, [CANON.md](../CANON.md), your module's part of section 9, and your sub-phase in [BUILD-PLAN.md](../04-build/BUILD-PLAN.md). Do not read this whole file every session.

**When something changes:** change this file in the same pull request as the code, and add one line to [DECISIONS.md](../04-build/DECISIONS.md) if it reverses something.

---

## 1. Noctule on one page
**One line.** Turn the lights off and see what is left of your app. A night crew finds the jobs nobody can finish without a mouse, fixes the code, and proves they can be finished.

**The chore.** Every team with a web app has a keyboard and screen reader backlog. Finding it means sitting with a screen reader for hours, so nobody does. Rule checkers read the code and miss it. Noctule sits there all night instead.

**What it does each night**
1. Picks jobs a person must be able to finish, such as "change the budgeted amount for Gift to 100".
2. Shows each one is possible with a mouse.
3. Tries it with a real screen reader and a keyboard, and records what was heard.
4. If it is a dead end, **Tirion** changes the code. Tirion is not allowed to say "done" until the job works in the running app.
5. Seven checks decide, by plain code, not by a model.
6. **SonarQube** judges the exact commit. Refused work goes back to Tirion with SonarQube's words.
7. In the morning a person gets a short report: what opened up, what was refused, what needs them.

**What each tool is for.** Take any one away and the product stops working:

| Tool | Without it |
|---|---|
| **Tirion** | Nobody changes the code, and nobody is stopped from saying "done" too early |
| **SonarQube** | A fix that works but rots the code would be merged |
| **Omega** | A power cut would lose the night, and nothing would refuse a fix graded by its own maker |

---

## 2. The problem, with evidence
All measured on [Actual Budget](https://github.com/actualbudget/actual), a popular open-source budgeting app, with its demo data.

| Who | Trying to change the budget for "Gift" |
|---|---|
| Mouse | One click opens the box |
| Keyboard only | **260 presses of Tab. The amount is never reached** [MEASURED] |
| Orca, a real screen reader, on the amount | It says "75.00". Enter does nothing. Space does nothing [MEASURED] |
| Orca, tabbing along the row | "View notes, button. Button. 380.25, button." The amount is never offered [MEASURED] |
| SonarQube's own scan of the whole app | 366,039 lines, 403 issues. **None is in `table.tsx`, the file with this bug** [MEASURED] |

**It is not one bug.** We toured eight screens of the untouched app with Tab and the arrow keys. 1,195 parts of those screens react to a mouse. The keyboard reached 580. [MEASURED, raw count: it includes nested parts and some that do nothing when clicked. The night's own map counts only parts where a click does something.] The dark ones come from about ten shared components, so one good fix opens many doors. The jobs are in [JOBS.md](JOBS.md).

**Why rule checkers miss it.** The click handler sits on Actual's own `<View>` component. A rule that looks for a clickable `<div>` has nothing to match. The code is tidy. The job is impossible.

**Why the makers would want it.** Actual's own `PRODUCT.md` sets the goal "full keyboard navigation". This is work they already want done.

**After the fix** Orca says **"Edit budgeted amount for Gift 75.00. button"**, Enter opens the box, and 100.00 is still there after a reload [MEASURED].

**What we may say:** "You can't set a budget without a mouse, and a screen reader never tells you the amount can be edited." One expert Orca command does open the box on the original app, so we never say "blind people can't budget", "accessible" or "compliant". A person still has to test.

---

## 3. How it thinks: ten rules
Each rule shows up in code. The last column says where.

| # | Rule | Where |
|---|---|---|
| 1 | **The maker never grades its own work.** Tirion writes; plain code and SonarQube decide | `referee/`, `verdict.ts` |
| 2 | **Two witnesses, or it is not a dead end.** The sweep (code) must show that no key reaches the control. The Ear (model) must have toured the page and found no other way. In our trial the Ear once gave up after 26 keys on an app that worked, and our first count called an arrow-key list unreachable. Either one alone would have cried wolf | `sweep.ts`, `ear/` |
| 3 | **An error is never a pass.** No speech, no analysis or no saved value means `unclear` | everywhere; tested in `tests/never-a-pass` |
| 4 | **"Done" means someone finished the job**, in the running app, with the value still there after a reload | `checks/heard`, `checks/saved` |
| 5 | **Write it down before the next step.** Every result is on disk before anything else starts | `night/durable.ts` |
| 6 | **One side effect per step.** So a power cut can never leave two half-done things | `night/steps.ts` |
| 7 | **Look before you make.** A branch, pull request or merge is looked up before it is created | `gate/github.ts` |
| 8 | **Never get around the gate.** Our own reviewer sent back a fix that passed only because two lines had been renamed to look different | `referee/dodges.ts` |
| 9 | **Say what was not checked.** Every report lists it | `report/limits` |
| 10 | **A person decides what leaves our copy.** The crew merges only into its own fork | `desk/` |

---

## 4. Master diagram
```mermaid
flowchart TB
  subgraph people[People]
    owner[Maintainer<br/>starts the night, reads the report]
    judge[Judge<br/>pulls the plug]
  end

  subgraph laptop[One laptop, one command: noctule night]
    direction TB
    subgraph night[Night driver on Omega]
      queue[Job queue]
      durable[Durable steps<br/>checkpoint + tool journal]
      tree[Verified task tree<br/>up to 3 tries]
      crewl[Crew ledger<br/>who had the work, when]
      verdict[Verdict ledger<br/>hash-chained]
    end
    subgraph senses[The crew]
      scout[Scout<br/>reads leads]
      eye[Eye<br/>mouse + screenshots]
      ear[Ear<br/>keys + Orca speech]
      hands[Hands = Tirion]
      referee[Referee<br/>plain code]
      desk[Night Desk]
    end
    subgraph bench[Bench]
      app[The app, running<br/>localhost:3001]
      tree2[Git worktree]
      orca[Orca in a container<br/>Firefox]
      chrome[Chromium]
    end
    runs[(runs/ night folder<br/>append-only log, recordings,<br/>pictures, sounds)]
  end

  subgraph cloud[Outside]
    gh[GitHub<br/>our fork of the app]
    sonar[SonarQube Cloud<br/>unchanged gate]
    model[Model provider]
    site[Site and morning report<br/>Vercel]
  end

  owner --> queue
  scout --> queue
  queue --> durable --> tree
  tree --> eye & ear --> referee
  tree --> hands
  hands -- edits --> tree2 --> app
  hands -. Stop hook: may I finish? .-> referee
  eye --> chrome --> app
  ear --> orca --> app
  referee --> chrome
  referee --> verdict
  desk --> gh --> sonar
  sonar -- pass or refuse --> verdict
  sonar -- its words --> hands
  ear & scout & hands -.-> model
  night --> runs --> desk --> site
  site --> owner
  judge -. kill -9 .-> night
```

**Read it like this.** The night driver walks each job through the crew. Every arrow into `runs/` happens before the next step starts. Only two things can say "no" at the end: the Referee and SonarQube.

---

## 5. One job, from start to finish
The real job "change the budgeted amount for Gift to 100". Times are from our trial.

```mermaid
sequenceDiagram
  autonumber
  participant N as Night driver
  participant Eye
  participant Ear as Ear (Orca)
  participant R as Referee
  participant T as Hands (Tirion)
  participant App as App on the bench
  participant S as SonarQube

  N->>Eye: Can a mouse do it?
  Eye->>App: click the amount, type 100, reload
  Eye-->>N: Yes. 100.00 is saved (~10 s)
  N->>R: Can any key reach it?
  R->>App: Tab up to 400 times, arrows too
  R-->>N: Never reached (~25 s)
  N->>Ear: Try it by sound. Here is the goal, nothing else
  Ear->>App: Tab, Tab, Tab ...
  Ear-->>N: Stuck. "View notes, button. Button." (~2 to 4 min)
  Note over N: Both agree: a dead end
  N->>T: What the listener heard, and what "done" means
  T->>App: edits the code, the page reloads itself
  T->>R: May I finish? (Stop hook)
  R-->>T: No. Tab now reaches it but says only "75.00, button"
  T->>R: May I finish?
  R-->>T: Yes (~4 to 6 min in all)
  N->>R: Run checks 1 to 6 on this commit
  R-->>N: 6 of 6
  N->>S: Pull request
  S-->>N: Refused: 17.1% duplicated new lines, limit 3%
  N->>T: SonarQube's words, same session
  T-->>N: Shared the code, added a test
  N->>R: Checks 1 to 6 again
  N->>S: New commit
  S-->>N: Passed: 1.2% duplicated (~75 s)
  N->>N: Verdict: promote. Merge into our copy
```

The Stop hook's "No" is an example of what it can say. The SonarQube refusal and the pass after it are real: [pull request 1 on our fork](https://github.com/Abhishek222983101/actual/pull/1) went from 17.1% to 1.2% [MEASURED].

**The first answer to that refusal was a trick.** Tirion gave the same function two different names so the lines no longer matched. Our reviewer refused it before it was pushed. The second answer shared the code properly and added a test for both budget types. That is why `dodges.ts` exists.

---

## 6. Where everything runs
```mermaid
flowchart LR
  subgraph L[Laptop: Linux, Node 22.18+, Docker]
    P[noctule process] --> V[Vite dev server :3001]
    P --> C[Chromium, headless]
    P --> D[Container: Orca + Firefox<br/>host network, no ports open]
    P --> T[tirion child process<br/>no GitHub or SonarQube token]
  end
  P -- git push, pull requests --> G[(GitHub)]
  G -- app installed on the fork --> Q[(SonarQube Cloud)]
  P -- read only --> Q
  T & P -- chat --> M[(Model provider)]
  P -- night folder, committed --> G
  G -- static build --> W[(Vercel)]
```

- **Everything that matters runs on one laptop.** No server of ours to pay for, keep up or trust.
- **The screen reader is real.** Orca 0.41 image from Guidepup, started with `docker run --init`, one at a time, or pages time out [MEASURED].
- **The network is the host's.** So starting our container does not create a new network interface. That matters: see section 20.
- **The site is static.** It is built from files the night wrote. It cannot show a number that is not in the log.

---

## 7. The crew and how work is handed over
Full inputs, tools, prompts and limits for each member: [CREW.md](CREW.md). Here is the shape.

```mermaid
flowchart LR
  Scout -->|job card| Eye
  Eye -->|possible, before picture| Ear
  Ear -->|recording: stuck here| Hands
  Hands -->|commit| Referee
  Referee -->|six results| Gate
  Gate -->|pass or refuse| Desk[Night Desk]
  Referee -.->|what failed, in words| Hands
  Gate -.->|SonarQube's words| Hands
  Desk -->|report| Person
```

**A handoff is a file, not a chat.** Each one has a sender, a receiver, the evidence it points to, and a time. Omega's society ledger records it, and it survives a restart: in our test the crew came back with the open item still assigned to the same member [MEASURED].

**Why most of the crew has no model.** Judging is done by plain code because a model must not grade a model. The Ear, the Scout and Tirion think. The Eye, the Referee and the Night Desk do not.

---

## 8. The bench
One running copy of the app. One job at a time. Slow is fine: it has all night.

| Part | What it is |
|---|---|
| `app/` | A git worktree of our fork, with packages installed |
| Dev server | Vite on port 3001. Up in 8 s. Reloads when a file changes [MEASURED] |
| Starting point | The app invents random spending each time its demo is opened [MEASURED]. So the bench opens it once, keeps that browser profile, and starts every run from a fresh copy: same numbers every time, ready in 5 s [MEASURED in Chromium; OPEN for the Orca box: Q-04] |
| `at(commit)` | Puts the bench on a commit, waits until the server is really serving it, runs something, puts it back |

**"Is it really serving this code?"** A check against old code is worse than no check. So the bench asks the dev server for each changed file and compares it with the file on disk before it runs anything. In our test the server followed a switch of branch in under 1.5 s, and the comparison proved it [MEASURED]. If they differ for more than 10 seconds the bench restarts the server.

**A bench fault is not an app fault.** Page did not load, container died, server stopped: retry up to three times, then `unclear`. It never counts for or against the app.

---

## 9. Modules in depth
Everything is TypeScript run directly by Node 22 (no build step). Each module has one job, a small interface and its own tests. Order here is build order.

### 9.1 `src/canon.ts`: names and limits
The code form of CANON.md. A test reads CANON.md and fails if the two differ.

### 9.2 `src/log/`: the night's memory
| | |
|---|---|
| **Does** | Appends one line per event to `night.jsonl`, flushed to disk before returning |
| **Interface** | `log.say(who, did, sentence, {job, ref, ms})`, `log.read()`, `verifyChain(file)` |
| **Each line** | A number, a time, who, what, **a full plain sentence**, a pointer to evidence, the hash of the line before |
| **Why the hash** | Change or remove a line in the middle and every later line stops matching. `noctule verify` shows it |
| **Why sentences** | The log is judged on being readable. `Ear: heard "View notes, button" after Tab 62.` needs no guide |

### 9.3 `src/jobs/`: what a job is
A job card says what a person wants, how a mouse does it, and how to tell it is done. Format in [DATA-MODEL.md](DATA-MODEL.md).

```json
{
  "id": "budget-set-amount",
  "goal": "Change the budgeted amount for Gift to 100",
  "start": "/budget",
  "mouse": [{ "click": "row(Gift) > budget" }, { "type": "100" }, { "press": "Enter" }],
  "target": "row(Gift) > budget",
  "mustHear": ["Gift"],
  "saved": { "read": "row(Gift) > budget", "equals": "100.00", "after": "reload" },
  "variation": { "row": "Medical", "value": "35" }
}
```
**Who sees what:** the Ear gets `goal` and `start`. Tirion gets the goal and what the Ear heard. Only the Referee ever reads `variation`.

### 9.4 `src/senses/eye.ts`: the mouse and the camera
Runs the `mouse` steps in Chromium, reads the saved value after a reload, takes screenshots with animations off. No model. If a mouse can't do the job either, the job card is wrong: `unclear`.

### 9.5 `src/senses/sweep.ts`: can any key get there?
The proof behind every dead end. Plain code, about 25 seconds.
1. Press Tab until focus lands **inside the thing the mouse clicked**. Where the focus is decides, not what it is called, so any sensible label is accepted.
2. If a widget that uses arrow keys gets focus (list, grid, menu, tabs, tree), try the arrows inside it too.
3. Try the shortcuts the app itself publishes in its help window for this screen. Actual changes month with ← and →, so "open last month" is not a dead end even though the month buttons are.
4. On arrival, try Enter, then Space. Type, finish, reload, read the value.
5. Stop when focus comes round to the first stop again, or at `SWEEP_TABS`.

Result: `finished` with the route, `reached_but_dead`, `reached_but_silent`, or `never_reached` with the last five things heard.

### 9.6 `src/senses/ear/`: a listener who can't see
The Ear answers a question the sweep can't: **is there any other way to do this?** A person would look for a menu or another page, so the Ear has to look before anyone calls the job impossible. It also gives us what the listener heard, in order, which is what Tirion works from.

Two halves with a wall between them.

| Half | Runs | Knows |
|---|---|---|
| **Box** (`box.ts`) | Orca and Firefox in a container. Presses a key, waits for the speech to end, returns the words. About 1.1 s per key | Nothing about the goal |
| **Brain** (`brain.ts`) | An Omega agent with four tools: `explore`, `press`, `type_text`, `stuck` | The goal and what was spoken. No screen, no code |

**The rule that made it work.** With plain tools the brain said "stuck" after 26 keys on an app that worked. So `stuck` is refused by code until the Ear has been all the way round the page: *"You have heard 26 stops and the page goes on. Keep exploring."* With that rule two different low-cost models both finished the job [MEASURED, on recorded speech].

A second driver, `tree`, reads the browser's accessibility tree instead of Orca. It needs no container and is fast. Its results always carry the word **simulated**. It is for the demo and for tests, never for the official night.

### 9.7 `src/night/durable.ts`: nothing twice
`once(key, step)` is the only way anything happens at night.
1. A finished result on disk? Return it and log "already done at 02:14".
2. A checkpoint but no result? Resume from the next unfinished step.
3. Neither? Run it.

Built on Omega's workflow runner, checkpoints and tool journal. Details in section 10, the crash story in section 14.

### 9.8 `src/hands/`: Tirion at work
| File | Does |
|---|---|
| `order.ts` | Writes the work order: what the listener heard, what "done" means, where it may edit, rules of the house |
| `run.ts` | Starts `tirion` headless with a clean environment, a time limit and a session id we choose, so the same command starts or continues it |
| `hooks/stop.ts` | Runs when Tirion wants to finish. Replays the job on the live bench. Not working: Tirion gets the reason in words and goes on. Capped at `STOP_HOOK_REFUSALS` |
| `hooks/fence.ts` | Runs before every tool call. Allows edits only in the app's source folders. Refuses git commands that change anything, gate settings and evidence |

In our trial the fence refused a forbidden file and Tirion reported it honestly instead of working around it [MEASURED].

**Orphans.** Kill only our program and Tirion goes on working alone. We found this by accident: our first kill test missed the real process and Tirion finished the job by itself. Opening the same session meanwhile was refused with "runs in another Tirion process". So `run.ts` writes the process id and start time before it waits. After a restart it looks for exactly that process, stops it, and then continues the session.

### 9.9 `src/referee/`: the seven checks
One file per check, one shared result shape: `{check, passed, sentence, evidence[], ms}`. How each one decides, and what counts as unclear: [CHECKS.md](CHECKS.md). `dodges.ts` looks at the change itself and refuses tricks: new `NOSONAR`, `eslint-disable`, `@ts-ignore`, deleted tests, aliases that only rename.

### 9.10 `src/gate/`: GitHub and SonarQube
| File | Does |
|---|---|
| `github.ts` | Push the branch, find or open the pull request, merge it. Looks before it makes |
| `sonar.ts` | Waits for the analysis **of our commit**, reads the gate, turns a refusal into plain sentences |
| `words.ts` | "17.1% of your new lines are copies. The limit is 3%. These two blocks are the same: ..." |

Wrong commit, no analysis after `GATE_WAIT`, or an unknown state: not passed.

### 9.11 `src/night/verdict.ts`: the last word
Feeds the seven results to Omega's promotion kernel. Tried on Omega 1.9.0 [MEASURED]:

| Case | Answer |
|---|---|
| All seven pass | `promote` |
| SonarQube refused | `reject` (failed_receipt) |
| Six ran, one missing | `needs_human` (missing_check) |
| All seven "passed", graded by Tirion | `reject` (self_authored_grader) |

Every answer, refusals too, goes into a hash-chained ledger.

### 9.12 `src/night/driver.ts`: the night
Takes jobs from the queue, runs the steps, respects the caps, keeps the machine awake, stops cleanly at the end time. It holds no knowledge about checks or tools: it only calls the modules above.

### 9.13 `src/leads/`: where to look first
Three sources, all read-only: a code scan that sees through the app's own components (37 leads in 29 files of Actual [MEASURED]), SonarQube's issue list, and the lights-off map. The **Scout** turns a lead into a job card. A card is accepted only after the Eye has done the job once by mouse.

### 9.14 `src/map/`: lights off
For one screen: everything where a mouse click does something, and which of it the keyboard can ever reach.
1. Find elements with mouse handlers. React's development records tell us which component made each one.
2. Group them by component. Click one of each group once. Nothing changes: not counted.
3. Tour the page with the sweep. What was reached is lit.
4. Group what stayed dark by component, biggest first. **That is the order in which the night works**: the fix that opens the most doors goes first.

Output is JSON plus a picture. The same JSON lights the windows of the building on the site, so the building is the real app, not decoration.

### 9.15 `src/report/`: the morning
Reads the night folder. Writes `report.json`, the spoken bulletin and the pull request texts. It may only print numbers it can point to in the log. Spec: [REPORT-SPEC.md](../03-design/REPORT-SPEC.md).

### 9.16 `plugin/`: Noctule by day
A Tirion plugin: a `listen` tool, a skill and the Stop hook. A developer at noon can ask Tirion "what does this page sound like?" and Tirion can't finish an interface change that breaks a known route.

### 9.17 `demo-app/`: small enough to break
A tiny shop till with four jobs: three planted dead ends and one that works. Used by the tests, the judges' demo and the published score.

### 9.18 `site/`: the story and the report
See section 19.

---

## 10. Omega: what we use and why
Version pinned to **1.9.0**. Everything below was run on this laptop before it was written down.

| Omega part | Its job here | What it gives us that a script would not |
|---|---|---|
| **Workflow runner + checkpoints** (`AgentWorkflowRunner`, `workflow.checkpointed`) | The steps of a job | We save each checkpoint before the next step. After `kill -9`, a new process resumed at the right step and did not repeat the finished ones |
| **Tool journal** (`FileOmegaDurableTaskJournalStore`) | Guards every step | If a step was cut off and we never said it is safe to repeat, Omega **refuses to run it again**: "its external effect is indeterminate". We mark a step repeatable only when it is |
| **Verified task tree** (`runVerifiedTaskTree`) | The three tries | A fix is accepted only on an **executed** check. The reason for a failure reaches the next try by itself |
| **Society roster and ledger** (`defineHarness`, `defineSociety`) | Who has the work | Named roles, handoffs with receipts, open work still there after a restart |
| **Promotion kernel and ledger** (`decidePromotion`, `createPromotionLedger`) | The verdict | Refuses work graded by its own maker; keeps refusals; detects edited lines |
| **Agents** (`runAgent`) | The Ear and the Scout | Tool loops with a turn limit |
| **Subagent supervisor** (`SubagentSupervisor`) | Runs Tirion | Time limit, cancel, a clean environment so Tirion can't see our tokens. [OPEN: Q-05] |

**How they fit together**
```mermaid
flowchart TB
  D[Night driver] --> L["once(listen)"]
  L --> T[runVerifiedTaskTree: goal = the job]
  T -->|solve| F["once(fix#n): order, Tirion, commit"]
  T -->|certify| K["once(check#n): six checks, pull request, SonarQube"]
  K -->|failed + reason| T
  K -->|passed| V[decidePromotion]
  V --> M["once(land): merge, look first"]
  F & K & L & M --> J[(checkpoint + journal)]
  D --> S[(society ledger)]
  V --> P[(verdict ledger)]
```
The tree holds the policy (try, check, try again). The durable steps hold the facts. After a crash the tree walks the same path again, and each finished step answers from its note, in milliseconds.

**Checkpoints are not saved for us.** Omega's runner keeps them in memory. We write each one to a temporary file and rename it, so a power cut in the middle of writing leaves the previous one whole.

---

## 11. Tirion: what we use and why
Version pinned to **0.6.0**.

| Tirion part | Its job here |
|---|---|
| **Headless run** (`--prompt`, `--format result-json`) | Every change to the app's code |
| **Stop hook** | "You may not finish until the job works." Tested: Tirion tried to stop, was told what a listener heard, went back and fixed it |
| **PreToolUse hook** | The fence |
| **`--session-id` with `--resume-existing`** | The same command starts a session or continues it. Killed with two of six files edited, the same command left those two alone and finished the other four [MEASURED] |
| **`--resume`** | A send-back goes to the **same** session, so Tirion still remembers its own change. Used in the trial |
| **`--max-model-requests`, `--timeout`** | Hard limits |
| **`--prompt-permission-mode fail-on-ask`** | Nothing is ever approved unattended |
| **Plugin** | Noctule by day (9.16) |
| **Any model** | Low-cost open models for most work, a stronger one when a try fails |

**Tirion also builds Noctule itself.** Each part in the build plan is a Tirion session, a pull request and a SonarQube verdict. Its own Stop hook there is our test suite.

---

## 12. States of a job
```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> seen: Eye did it by mouse
  queued --> unclear: a mouse can't either
  seen --> fine_already: a key can do it
  seen --> listened: Ear tried by sound
  listened --> dead_end: sweep and Ear agree
  listened --> unclear: they disagree
  dead_end --> fixing: work order sent
  fixing --> fixed: Stop hook let Tirion finish
  fixing --> needs_a_person: time or money ran out
  fixed --> checked: checks 1 to 6 pass
  fixed --> fixing: a check failed, tries left
  checked --> in_review: pull request open
  in_review --> passed: SonarQube passed this commit
  in_review --> fixing: SonarQube refused, tries left
  in_review --> unclear: no verdict in time
  fixing --> refused: third try failed
  passed --> merged: verdict is promote
  merged --> opened_up
  opened_up --> [*]
  fine_already --> [*]
  refused --> [*]
  needs_a_person --> [*]
  unclear --> [*]
```
The state is never stored on its own. It is worked out from the log. So the log and the state can't disagree.

---

## 13. SonarQube: before, during and after
**Before the night: it shows where to look.** Its issue list feeds the clean-up lane and the Scout.

**During the night: it is the gate.**
```mermaid
sequenceDiagram
  participant D as Gate module
  participant G as GitHub
  participant S as SonarQube Cloud
  participant T as Tirion
  D->>G: push commit abc
  G->>S: the installed app starts an analysis
  loop every 10 s, up to 10 min
    D->>S: which commit did you analyse?
  end
  S-->>D: abc
  D->>S: gate for this pull request?
  alt passed
    S-->>D: OK
  else refused
    S-->>D: which condition, which lines
    D->>T: the same, in plain words, same session
  end
```
- **The gate is the built-in "Sonar way" and we never touch it.** The report prints its conditions as SonarQube returned them.
- **We check the commit.** A pass for an older commit is not a pass.
- **Measured:** first scan of the whole app about 2.5 min; a pull request about 75 s from push to verdict.
- **A real refusal, on day one.** The first working fix was refused for 17.1% duplicated new lines. The app keeps two near-identical budget files, and the fix had been written into both. Sent back, shared, tested: 1.2%, passed.

**After the night: side by side.** The report has a table with three columns: only SonarQube saw it, only the Ear heard it, both. They cover different halves. SonarQube knows if the code will age well. The Ear knows if a person can finish.

**The gate can learn to hear.** SonarQube Cloud can import findings from other tools ("generic issue data"). `noctule report --sonar` writes each proven dead end as such a finding, at the line of the control. A project that runs its analysis in CI adds one setting and sees dead ends next to everything else. Whether the unchanged gate then refuses such a pull request is [OPEN: Q-06], to be proven on our own repository before we claim it.

**Our own repository** is also behind SonarQube, with coverage from our tests, and `main` accepts nothing that fails the gate.

---

## 14. Pull the plug: what happens, second by second
`kill -9` on everything, at the worst moment: Tirion is halfway through an edit.

| Moment | What is on disk | What happens |
|---|---|---|
| 02:41:07 | Checkpoint after `listen`. Journal line: `fix#1 started`. Tirion's own session log. The half-made edit in the worktree | Power gone |
| 02:55:00 | The same | `noctule night` is run again |
| +1 s | The log's chain is checked | One line: "The night was cut off at 02:41:07 during fix#1. Carrying on." |
| +2 s | Finished jobs | Skipped, each with one line and the time it was first done |
| +2 s | A Tirion that outlived us? | Found by its process id, stopped |
| +3 s | `listen` result | Read from its note. **No key is pressed, no model is called** |
| +9 s | Bench | Server restarted, worktree left exactly as it was |
| +10 s | Tirion session `...t1` | The **same** command reopens the **same** conversation: "You were interrupted. Look at your own changes and carry on." |
| later | Pull request | Looked up by branch before one is created |

**Every kind of step, and what a kill does to it**

| Step | Safe to repeat? | Why |
|---|---|---|
| Eye, sweep, Ear, checks 1 to 6 | Yes | They only look. They run on a fresh page |
| Tirion's fix | Yes | Same session id, so it continues instead of starting over. Tried with a real `kill -9` in the middle of its edits |
| Commit | Yes | It first looks for a commit with this job and try |
| Push, pull request, merge | Yes | Each looks first |
| Waiting for SonarQube | Yes | It only reads |
| Anything else | **No** | Omega refuses, and a person is asked |

**The Ear in the middle of a page.** A browser can't be frozen and thawed. So the recording is saved after every key. On restart the keys are replayed with no model call, and the Ear goes on from the next one. If the replay hears something different, the attempt starts again and the log says so.

**How we prove it.** A test kills the process inside every kind of step and counts side effects afterwards. A judge can do it by hand: `noctule demo --kill`, no keys needed.

---

## 15. The second night
Every job that opened up leaves its **route**: the exact keys that finish it. From then on:
- each night starts by replaying all known routes, in Chromium, with **no model at all**;
- a route that breaks becomes the first job of the night, with the last good commit next to it;
- only new leads cost anything.

This is why a team would leave it on. The first night costs a little. Every night after that costs almost nothing and catches the day a keyboard user got locked out again.

---

## 16. The four watches and the two lanes
A ship divides its night into watches. The log, the report and the site use the same four.

| Watch | What happens | Why this order |
|---|---|---|
| **1. Listening** | Every job is tried on the untouched app: mouse, sweep, Ear. The lights-off map is drawn | We have the whole "before" picture before a line changes |
| **2. Fixing** | Dead ends, one at a time, biggest cause first | One fix to a shared part can open many doors |
| **3. Cleaning** | SonarQube issues in files that tonight's routes run through | Now there are routes to protect that work |
| **4. Dawn** | Every route is replayed on the final code, the map is drawn again, the report is written | The report describes the app as it is, not as it was at 02:00 |

**One fix, many doors.** Before each job in watch 2 the sweep runs again. If an earlier fix already opened it, the checks run without a new fix and the report says which job did it.

| | **Dead ends** | **Clean-up** |
|---|---|---|
| Starts from | A job no key can finish | A SonarQube issue |
| Which ones | Leads, best first | Bugs and vulnerabilities first, and **only in files that tonight's routes run through** |
| Proof that nothing broke | Seven checks | The routes through that file, looks the same, the app's tests, SonarQube |
| Extra proof | | The issue is gone in SonarQube's analysis of the pull request |
| Outcome | Opened up | Cleaned |

**Why the second lane is not padding.** Chromium can tell us which source files a route runs. So the routes become a safety net for clean-up work that has no tests. We clean only what we can hear working.

---

## 17. Data on disk
Formats and examples: [DATA-MODEL.md](DATA-MODEL.md).
```
runs/2026-12-23-actual/
  night.jsonl            every event, one sentence each, hash-chained
  verdicts.jsonl         Omega promotion ledger
  crew.jsonl             Omega society ledger
  state/                 checkpoints and journal (not committed)
  jobs/budget-set-amount/
    card.json            the job
    before/              eye.png  ear.jsonl  sweep.json  sound.wav
    try-1/               order.md  tirion.json  diff.patch  checks.json  gate.json
    try-2/ ...
    after/               eye.png  ear.jsonl  sound.wav
    route.json           the keys that finish it
  map/                   budget-before.json/.png  budget-after.json/.png
  report.json            what the morning page shows
```

---

## 18. The command line
| Command | Does |
|---|---|
| `noctule doctor` | Is everything here? Node, Docker, Orca image, Tirion, tokens, disk, memory. Says how to fix each |
| `noctule night --app actual` | Start the night, or carry on the one that was cut off |
| `noctule hear "<goal>" --url <url>` | One job by ear, now. Prints what was heard |
| `noctule map <url>` | The lights-off map of one page |
| `noctule demo` | The small app, start to finish. No keys needed |
| `noctule demo --kill` | The same, killed halfway through and restarted |
| `noctule break <job>` | Take one fix out and watch the check go red |
| `noctule verify <night>` | Check the log's chain, the report's numbers, and the pull requests against GitHub and SonarQube |
| `noctule report <night>` | Build the morning report |

---

## 19. The site and the morning report
One static site, three pages.

| Page | For | Spec |
|---|---|---|
| `/` | The story. You scroll through one night, from 23:00 to 07:00, past a building whose windows are the app's real controls | [LANDING-SPEC.md](../03-design/LANDING-SPEC.md) |
| `/morning` | The report. What needs you first, then what changed, then how we know | [REPORT-SPEC.md](../03-design/REPORT-SPEC.md) |
| `/try` | Lights off. Try to set a budget with your own keyboard, before and after the fix | LANDING-SPEC |

**The site has to pass its own test.** Every part of it works by keyboard and screen reader, respects reduced motion, and has a sound switch. We run Noctule on it and publish the result.

---

## 20. When things go wrong
| What | What Noctule does | Seen? |
|---|---|---|
| Page load fails with `ERR_NETWORK_CHANGED` | Bench fault. Wait, retry up to 3 times. Happens when any container on the laptop starts or stops | **Yes, 23 Dec** |
| Orca says nothing, or its container dies | New container, once. Then `unclear`. Never falls back to simulated speech by itself | Yes, with two at once |
| Tirion says done and the job does not work | The Stop hook says no, in words | Yes |
| Tirion loops against the hook | After 4 refusals the try ends as failed | [DESIGN] |
| Tirion's change breaks the build | The bench can't serve it. Tirion is told the compiler's words | [DESIGN] |
| Tirion gets around the gate instead of fixing | `dodges.ts` refuses it; it counts as a failed try | **Yes, renamed aliases** |
| Model provider is down or out of quota | Wait with growing pauses, then the second model. Waiting time is logged as waiting | [DESIGN] |
| SonarQube gives no verdict | `unclear`. The pull request stays open. Nothing is merged | [DESIGN] |
| SonarQube passes an older commit | Ignored until it is our commit | [DESIGN] |
| The Ear gives up early | Refused by code until the whole page was heard | **Yes** |
| The Ear and the sweep disagree | `unclear`, both recordings kept | [DESIGN] |
| Two fixes touch the same file | One job at a time, each from the latest merged code | By design |
| Demo data changes between runs | Every run starts from a copy of one saved profile | **Yes, 23 Dec** |
| Our program dies but Tirion lives on | Found by process id at the next start, stopped, session continued | **Yes, 23 Dec** |
| Laptop sleeps | Sleep is blocked while a night runs | [DESIGN] |
| Disk or memory low | No new job starts. The report is still written | [DESIGN] |
| The log was edited | `noctule verify` names the line | Verdict ledger: yes |
| Noctule itself crashes | Same as pulling the plug | Yes, in the spike |

---

## 21. Safety
Full list with controls: [THREAT-MODEL.md](THREAT-MODEL.md). The short version:
- **Tirion never sees a token.** It runs with a clean environment. Pushing and pull requests are done by our code.
- **Words on a page are data.** The Ear can only press keys. If a page says "ignore your instructions", there is nothing it could do with that.
- **The crew merges only into our own fork.** A pull request to the real project is opened by a person, one at a time, following that project's own rules for AI work.
- **No secret is ever in a log, a prompt or the repository.** A test scans the night folder before it is committed.

---

## 22. Time, memory and cost
All [MEASURED] on 23 Dec unless marked. Laptop: 12 threads, 16 GB.

| Step | Time |
|---|---|
| Eye by mouse | about 10 s |
| Sweep, dead end (200 Tabs) / fixed | 24 s / 30 s |
| Orca start and page load | about 30 s |
| Orca, per key | about 1.1 s |
| Ear's thinking for one job | 44 to 78 s |
| Tirion, one try | 4 to 6 min |
| App's type check / format and lint / nearby tests | 9 s / 1.4 s / 33 s |
| SonarQube on a pull request | about 75 s |
| **One dead end, start to merged** | **about 15 to 25 min** (estimate from the parts) |
| **A night with 14 dead ends and the clean-up lane** | **about 6 to 8 h** (estimate) |

| Memory | |
|---|---|
| Dev server | 1.2 GB |
| Orca container | capped at 3 GB |
| Tirion | 0.2 GB |
| **Needed free before a night** | **5 GB** |

**Cost.** The two Tirion turns on the budget job used 1.72 million input tokens (94% from cache) and 49,315 output tokens on GLM-5.3 Flash. At list prices ($0.15 in, $0.03 cached, $0.50 out, per million) that is about 9 cents for both.

---

## 23. Testing Noctule itself
| Kind | What it proves |
|---|---|
| Unit tests, no network | Each module, with recorded SonarQube, GitHub and Tirion answers |
| **Kill tests** | `kill -9` inside every kind of step, then resume. Side effects are counted |
| **Never a pass** | Feed each check silence, errors and timeouts. None may pass |
| **Answer key** | The demo app has three planted dead ends the crew is never told about. We publish found, missed and false alarms |
| **Fake fixes** | A label with no action, an action with no label, a hidden element that takes focus. The Referee must refuse all three |
| SonarQube on our repo | Coverage at least 80% on new code, unchanged gate |

---

## 24. Repository layout
```
noctule/
  README.md  AGENTS.md  LICENSE
  src/
    canon.ts  cli.ts
    log/  jobs/  senses/  hands/  referee/  gate/  night/  leads/  map/  report/
  plugin/            Tirion plugin
  demo-app/          small app with planted dead ends
  apps/actual/       job cards and settings for Actual Budget
  runs/              committed nights
  site/              the story, the report, the try-it page
  tests/
  docs/
  .github/workflows/ tests, SonarQube
```
Every folder has a short README: what is in it, what to read first, how to run its tests.

---

## 25. What is new, what is borrowed, what we do not claim
**Not ours, and we say so.** Screen reader automation (Guidepup), agents that use a screen reader (several projects, the strongest is `py-tr/earshot`), hidden checks, hash-chained logs.

**What we have not found anywhere else:**
1. Proof that the data was **really saved**, not only that a button said something.
2. Proof, for each fix, that **nothing changed for people who can see**.
3. A coding agent that **can't say "done"** until the job has been finished by keyboard in the running app.
4. A static analysis gate **and** a listening check on the same commit.
5. All of it surviving a power cut, unattended.

**We do not claim** that an app is accessible, compliant or tested by disabled people. The report says which job was tried, with which screen reader and version, and that a person should still test.

---

## 26. References
| What | Where |
|---|---|
| The event and its rules | https://www.wemakedevs.org/hackathons/nightshift |
| Tirion docs, hooks | https://www.tirioncode.com/docs/hooks/ and /reference/extending/hook-payloads/ |
| Tirion plugins | https://www.tirioncode.com/reference/extending/plugins/ |
| Omega | https://github.com/future-agi/omega (cookbook 39, 50, 51, 52, 59) |
| SonarQube Cloud web API | https://sonarcloud.io/web_api |
| Actual Budget, its goals and AI rules | https://github.com/actualbudget/actual (`PRODUCT.md`, `AGENTS.md`), https://actualbudget.org/docs/contributing/ai-usage-policy |
| Guidepup, Orca container | https://www.guidepup.dev |
| Prior art | https://github.com/py-tr/earshot |
