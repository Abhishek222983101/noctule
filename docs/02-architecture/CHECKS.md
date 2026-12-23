# The seven checks
> A fix counts only when all seven hold for the **same commit**. Six are plain code. The seventh is SonarQube. No model is asked for an opinion.
> Every check returns `{ check, state: "passed" | "failed" | "unclear", sentence, evidence[], ms }`. `unclear` is never treated as passed.

| Order | Check | Needs | About |
|---|---|---|---|
| first | dodges (reads the diff, see [CREW.md](CREW.md)) | nothing | 1 s |
| 1 | `heard` | bench, Orca | 2 min |
| 2 | `saved` | bench | with 1 |
| 3 | `variation` | bench | 30 s |
| 4 | `red_without` | bench at the commit before | 40 s |
| 5 | `looks_same` | bench at both commits | 20 s |
| 6 | `own_tests` | the app's folder | 1 to 3 min |
| 7 | `sonarqube` | pull request | 75 s to 10 min |

Cheap ones first when a fix was sent back: if `saved` fails, there is no reason to run the rest.

## 1. `heard`
**Asks:** can the job be finished by keyboard, and does Orca say what the control is?
**How:** the sweep finds the route. The route is replayed in Orca. The phrase spoken when focus lands on the control must hold every word in the card's `mustHear` (the row's name) and a role a person can act on (button, entry, checkbox, link, menu).
**Failed:** never reached; reached but silent; reached but Enter and Space do nothing.
**Unclear:** Orca said nothing at all for ten keys in a row, or its box died twice.
**Repeats:** 3 of 3 in Chromium, 1 in Orca.

## 2. `saved`
**Asks:** is it really done?
**How:** after the last key, wait for the app to settle, reload the page, read the value named in the card. For jobs that open something, the right screen with the right row is open.
**Failed:** old value. **Unclear:** the page did not come back.
**Why reload:** a box can look changed and never be stored.

## 3. `variation`
**Asks:** does it work for a case nobody mentioned?
**How:** same job, other row, other value. In our trial: Medical, 35. A job with no table gets another month, another group, or the same button on another page. Every hidden case was first done with a mouse, so a repair never fails on an impossible one.
**Failed:** then the fix was made for one row.
**Never shown to Tirion.** If it fails, the send-back says "it works for one row but not for others", without naming the row.

## 4. `red_without`
**Asks:** was it our fix that did it?
**How:** the bench goes to the commit before the fix. The same keys must fail there.
**Failed:** the job already worked, so this was not a dead end. The job is closed as `fine_already` and the change is thrown away.

## 5. `looks_same`
**Asks:** did anything move for people who can see?
**How:** picture before and after from the same starting data. Compared pixel by pixel with a small tolerance for text edges.
**Allowed:** nothing, while nothing has focus. A second pair of pictures with focus on the control may differ only inside the control and 6 px around it.
**Failed:** more than 0.05% of pixels differ. The difference picture goes to Tirion as a sentence: "The row got 2 px taller."

## 6. `own_tests`
**Asks:** did we break the app?
**How:** its own type check, formatter, linter, the tests next to the changed files, and the replay of every route opened earlier tonight.
**Failed:** the first error, word for word, goes back to Tirion.
**Also:** the fix must bring a component test. No new test: failed.

## 7. `sonarqube`
**Asks:** does SonarQube pass this exact commit?
**How:** wait until SonarQube's analysis names our commit, then read the gate.
**Failed:** `ERROR`. Each failing condition and its lines are turned into sentences for Tirion.
**Unclear:** no analysis within `GATE_WAIT`, or a state we don't know. The pull request stays open.

## The verdict
The seven results become one receipt per check for Omega's promotion kernel. It says `promote` only when all seven are there, passed, and none was made by Tirion.

## Clean-up lane
| Check | Instead of |
|---|---|
| Every route through the changed file still works, before and after | 1 to 4 |
| `looks_same`, `own_tests`, `sonarqube` | the same |
| The SonarQube issue is gone from the pull request's analysis, and no new one came | extra |
