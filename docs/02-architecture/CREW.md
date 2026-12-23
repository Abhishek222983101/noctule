# The crew
> Who does what, with what, and what they are kept away from. Names: [CANON.md](../_shared/CANON.md). How work moves between them: [SYSTEM-ARCHITECTURE.md](SYSTEM-ARCHITECTURE.md) §7.

## At a glance
| Member | Thinks with | Gets | Gives | Kept away from |
|---|---|---|---|---|
| **Scout** | Model, through Omega | Map, SonarQube issues, code (read only) | Job cards | Changing anything |
| **Eye** | Plain code | Job card | Proof a mouse can do it, pictures | The code |
| **Ear** | Model, through Omega + real Orca | Goal and start page | Recording: done, or stuck and why | Screen, code, mouse steps, variation |
| **Hands** | Tirion | Work order | A code change, a component test | Git, tokens, evidence, variation, gate |
| **Referee** | Plain code | Commit, card, recordings | Six results | Models |
| **Gate** | SonarQube Cloud | Pull request | Pass or refuse | Our settings: there are none |
| **Night Desk** | Plain code | Verdict | Merge into our copy, report | Approving anything |

## Handoff
One file per handoff, written before the next member starts:
```json
{ "from": "ear", "to": "hands", "job": "budget-set-amount", "says": "Stuck. The amount for Gift is never offered.",
  "evidence": ["before/ear.jsonl", "before/sweep.json"], "at": "2026-12-23T18:42:10Z" }
```
It is also a line in Omega's society ledger, with the evidence as its receipt.

---

## Scout
**Runs in** watch 1, once. **Limits:** 30 turns, read-only tools.
**Tools:** `read_map(screen)`, `read_file(path, lines)`, `search_code(text)`, `sonar_issues(file)`, `propose_job(card)`.
**Rule:** `propose_job` is refused until the Eye has finished the job by mouse once. The reason comes back in words.
**Without the Scout** the night still runs on the cards in `apps/actual/jobs/`. It adds jobs, it is never needed.

## Eye
**Steps:** fresh profile → open start page → mouse steps from the card → reload → read the saved value → picture.
Pictures are taken with animations off and the pointer parked, at 1440 × 900.
**Fails as** `unclear`, always. A mouse that can't do the job means a bad card, not a bad app.

## Ear
**Limits:** `EAR_KEYS`, `EAR_TURNS`, `EAR_TIMEOUT`.

| Tool | Does |
|---|---|
| `walk()` | Hears the whole page once with Tab, from the first stop until it comes round, at most 220 keys. A round is what `stuck` needs. Refused when nothing was done since the last one |
| `explore(key, times ≤ 40)` | Presses one key many times, returns every phrase |
| `back(times)` | Shift+Tab |
| `press(keys ≤ 12, why)` | Presses keys one by one |
| `type_text(text)` | Types into the field it is in |
| `stuck(what_was_missing)` | **Refused by code until the whole page was heard**, also when the keys are spent: that is `unclear`, and a new listening starts |

**Instructions that worked in the trial**
> You use a computer by keyboard and screen reader only. You cannot see the screen. You only know what is spoken. The goal belongs to the page you start on: do not open other files, accounts or settings to look for it. Try to finish the goal the way a patient, skilled person would. A button with no name tells you nothing. When it is done, answer DONE and the evidence you heard. If there is no way, call stuck first; when it is accepted, answer STUCK and say in one or two plain sentences what you heard and what was missing. Never guess that something worked.

**The result is read from code, not from its answer.** DONE counts only if the saved value is there. STUCK counts only if `stuck` was accepted. Anything else is "gave up early" and is run once more, then `unclear`. A fault of the box, Orca or the model is no listening: one is forgiven, the next one counts.

## Hands: Tirion
**The work order** (`order.md`), always these parts in this order:
1. What a person wants to do. What a mouse does.
2. What a listener heard, word for word, last ten phrases.
3. Which component the control comes from, and the file.
4. **Done means:** reachable by keyboard; says what it is and for which row; Enter and Space do what a click does; focus goes somewhere sensible afterwards; no change in looks except the focus ring; a component test for this behaviour.
5. House rules of the app: translated text, its own components, no new dependencies. Then how this app does things: its button, its names, its tests (`guide` in `app.json`). It is about the app and never hints at one job.
6. How to run its own test file, when the app says how. The whole suite is refused during a repair.
7. Where it may edit. It must not commit. It must say what it is unsure about.

It is never shown the variation, and never told how the referee reads the page.

**A send-back** goes to the same session: what failed, in one paragraph, and what "done" means now.

| Hook | When | Says no when |
|---|---|---|
| `fence.ts` | Before every tool call | Edit outside the allowed folders; `git` commands that change anything; reading outside the app folder; anything touching gate or CI settings |
| `stop.ts` | When Tirion wants to finish | The job still can't be done on the live bench. The reason is one plain sentence |

**Which model:** try 1 and 2 on the low-cost model. Try 3 on the stronger one. Names in `noctule.config.json`.

## Referee
Six files, one per check: [CHECKS.md](CHECKS.md). Before any check it reads the diff for dodges:

| Dodge | Why it is refused |
|---|---|
| `NOSONAR`, `eslint-disable`, `@ts-ignore`, `@ts-expect-error` added | Silences a tool instead of fixing |
| A test deleted, skipped or loosened | Same |
| Two names for one function, or code reshuffled only to look different | Happened in our trial, to get under the duplicate limit |
| `aria-hidden` on something that can take focus | Hides the problem from the listener |
| `tabIndex` above 0 | Jumps the queue for everyone else |
| A change to more than 12 files | Probably not this job. A person looks |

## Gate
SonarQube Cloud, built-in gate "Sonar way", unchanged. See SYSTEM-ARCHITECTURE §13.

## Night Desk
Merges into our fork when the verdict is `promote`. Writes the report. Prepares, never opens, the pull request for the real project.
