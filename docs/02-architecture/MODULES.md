# Modules: what each folder of code does
> Chapter 9 of [SYSTEM-ARCHITECTURE](SYSTEM-ARCHITECTURE.md), in its own file so a builder loads only this. Section numbers are kept: §9.4 is the Eye.

Everything is TypeScript run directly by Node 22 (no build step). Each module has one job, a small interface and its own tests. Order here is build order.

## 9.1 `src/canon.ts`: names and limits
The code form of CANON.md. A test reads CANON.md and fails if the two differ.

## 9.2 `src/log/`: the night's memory
| | |
|---|---|
| **Does** | Appends one line per event to `night.jsonl`, flushed to disk before returning |
| **Interface** | `log.say(who, did, sentence, {job, ref, ms})`, `log.read()`, `verifyChain(file)` |
| **Each line** | A number, a time, who, what, **a full plain sentence**, a pointer to evidence, the hash of the line before |
| **Why the hash** | Change or remove a line in the middle and every later line stops matching. `noctule verify` shows it |
| **Why sentences** | The log is judged on being readable. `Ear: heard "View notes, button" after Tab 62.` needs no guide |

## 9.3 `src/jobs/`: what a job is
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

## 9.4 `src/senses/eye.ts`: the mouse and the camera
Runs the `mouse` steps in Chromium, reads the saved value after a reload, takes screenshots with animations off. No model. If a mouse can't do the job either, the job card is wrong: `unclear`.

## 9.5 `src/senses/sweep.ts`: can any key get there?
The proof behind every dead end. Plain code, about 25 seconds.
1. Press Tab until focus lands **inside the thing the mouse clicked**. Where the focus is decides, not what it is called, so any sensible label is accepted.
2. If a widget that uses arrow keys gets focus (list, grid, menu, tabs, tree), try the arrows inside it too.
3. Try the shortcuts the app itself publishes in its help window for this screen. Actual changes month with ← and →, so "open last month" is not a dead end even though the month buttons are.
4. On arrival, try Enter, then Space. Type, finish, reload, read the value.
5. Stop when focus comes round to the first stop again, or at `SWEEP_TABS`.

Result: `finished` with the route, `reached_but_dead`, `reached_but_silent`, or `never_reached` with the last five things heard.

## 9.6 `src/senses/ear/`: a listener who can't see
The Ear answers a question the sweep can't: **is there any other way to do this?** A person would look for a menu or another page, so the Ear has to look before anyone calls the job impossible. It also gives us what the listener heard, in order, which is what Tirion works from.

Two halves with a wall between them.

| Half | Runs | Knows |
|---|---|---|
| **Box** (`box.ts`) | Orca and Firefox in a container. Presses a key, waits for the speech to end, returns the words. About 1.1 s per key | Nothing about the goal |
| **Brain** (`brain.ts`) | An Omega agent with four tools: `explore`, `press`, `type_text`, `stuck` | The goal and what was spoken. No screen, no code |

**The rule that made it work.** With plain tools the brain said "stuck" after 26 keys on an app that worked. So `stuck` is refused by code until the Ear has been all the way round the page: *"You have heard 26 stops and the page goes on. Keep exploring."* With that rule two different low-cost models both finished the job [MEASURED, on recorded speech].

A second driver, `tree`, reads the browser's accessibility tree instead of Orca. It needs no container and is fast. Its results always carry the word **simulated**. It is for the demo and for tests, never for the official night.

## 9.7 `src/night/durable.ts`: nothing twice
`once(key, step)` is the only way anything happens at night.
1. A finished result on disk? Return it and log "already done at 02:14".
2. A checkpoint but no result? Resume from the next unfinished step.
3. Neither? Run it.

Built on Omega's workflow runner, checkpoints and tool journal. Details in section 10, the crash story in section 14.

## 9.8 `src/hands/`: Tirion at work
| File | Does |
|---|---|
| `order.ts` | Writes the work order: what the listener heard, what "done" means, where it may edit, rules of the house |
| `run.ts` | Starts `tirion` headless with a clean environment, a time limit and a session id we choose, so the same command starts or continues it |
| `hooks/stop.ts` | Runs when Tirion wants to finish. Replays the job on the live bench. Not working: Tirion gets the reason in words and goes on. Capped at `STOP_HOOK_REFUSALS` |
| `hooks/fence.ts` | Runs before every tool call. Allows edits only in the app's source folders. Refuses git commands that change anything, gate settings and evidence |

In our trial the fence refused a forbidden file and Tirion reported it honestly instead of working around it [MEASURED].

**Orphans.** Kill only our program and Tirion goes on working alone. We found this by accident: our first kill test missed the real process and Tirion finished the job by itself. Opening the same session meanwhile was refused with "runs in another Tirion process". So `run.ts` writes the process id and start time before it waits. After a restart it looks for exactly that process, stops it, and then continues the session.

## 9.9 `src/referee/`: the seven checks
One file per check, one shared result shape: `{check, passed, sentence, evidence[], ms}`. How each one decides, and what counts as unclear: [CHECKS.md](CHECKS.md). `dodges.ts` looks at the change itself and refuses tricks: new `NOSONAR`, `eslint-disable`, `@ts-ignore`, deleted tests, aliases that only rename.

## 9.10 `src/gate/`: GitHub and SonarQube
| File | Does |
|---|---|
| `github.ts` | Push the branch, find or open the pull request, merge it. Looks before it makes |
| `sonar.ts` | Waits for the analysis **of our commit**, reads the gate, turns a refusal into plain sentences |
| `words.ts` | "17.1% of your new lines are copies. The limit is 3%. These two blocks are the same: ..." |

Wrong commit, no analysis after `GATE_WAIT`, or an unknown state: not passed.

## 9.11 `src/night/verdict.ts`: the last word
Feeds the seven results to Omega's promotion kernel. Tried on Omega 1.9.0 [MEASURED]:

| Case | Answer |
|---|---|
| All seven pass | `promote` |
| SonarQube refused | `reject` (failed_receipt) |
| Six ran, one missing | `needs_human` (missing_check) |
| All seven "passed", graded by Tirion | `reject` (self_authored_grader) |

Every answer, refusals too, goes into a hash-chained ledger.

## 9.12 `src/night/driver.ts`: the night
Takes jobs from the queue, runs the steps, respects the caps, keeps the machine awake, stops cleanly at the end time. It holds no knowledge about checks or tools: it only calls the modules above.

**The demo night.** `src/night/demo.ts` gives the same driver the small till: real browser, walks, checks, git and Omega; recorded fixes, and a gate that says it is a stand-in. `src/night/demoNight.ts` runs it, cuts it (`duringAct` waits until a fix or a merge is on the disk) and counts what happened twice. Both nights keep the same folder layout, so one report reads both.

## 9.13 `src/leads/`: where to look first
Three sources, all read-only: a code scan that sees through the app's own components (37 leads in 29 files of Actual [MEASURED]), SonarQube's issue list, and the lights-off map. The **Scout** turns a lead into a job card. A card is accepted only after the Eye has done the job once by mouse.

## 9.14 `src/map/`: lights off
For one screen: everything where a mouse click does something, and which of it the keyboard can ever reach.
1. Find elements with mouse handlers. React's development records tell us which component made each one.
2. Group them by component. Click one of each group once. Nothing changes: not counted.
3. Tour the page with the sweep. What was reached is lit.
4. Group what stayed dark by component, biggest first. **That is the order in which the night works**: the fix that opens the most doors goes first.

Output is JSON plus a picture. The same JSON lights the windows of the building on the site, so the building is the real app, not decoration.

## 9.15 `src/report/`: the morning
Reads the night folder. Writes `report.json`, the spoken bulletin and the pull request texts. It may only print numbers it can point to in the log. Spec: [REPORT-SPEC.md](../03-design/REPORT-SPEC.md).

| File | Does |
|---|---|
| `build.ts` | The folder in, `report.json` out. What is heard after a fix is the record of the check "heard"; the seventh check is SonarQube's own answer |
| `markdown.ts`, `bulletin.ts` | The same numbers as a page to read and as words to speak |
| `sonar.ts` | Open dead ends in SonarQube's import format |
| `verify.ts` | Counts the night again; with the network it also asks GitHub and SonarQube, without a key |

## 9.16 `plugin/`: Noctule by day
A Tirion plugin: a `listen` tool, a skill and the Stop hook. A developer at noon can ask Tirion "what does this page sound like?" and Tirion can't finish an interface change that breaks a known route.

## 9.17 `demo-app/`: small enough to break
A tiny shop till with four jobs: three planted dead ends and one that works. Used by the tests, the judges' demo and the published score.

`answer-key.json` says what is planted, and the crew never reads it. `src/score.ts` compares. `patches/` holds the recorded fixes; `noctule break` puts one in, takes it out and puts it in again.

## 9.18 `site/`: the story and the report
See section 19.
