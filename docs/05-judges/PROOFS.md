# Proofs
> One line per claim. Empty means not proven yet. Nothing goes on the site or in the video unless it is here.

| Claim | Proof | Date |
|---|---|---|
| A keyboard can't set the Gift budget on the original app | 86 Tabs and 88 arrow keys, all the way round the page twice, never reached | 23 Dec |
| The same walk finishes on the repaired version | Arrived at "Edit budgeted amount for Gift 75.00" after 63 Tabs; "100.00" still there after the reload. The bench swapped the versions and swapped them back | 23 Dec |
| There is work for a night | All 19 real jobs walked with the night's own code: a mouse finishes every one, and 13 can't be finished by keyboard | 23 Dec |
| We don't cry wolf | Three other jobs on the same untouched screens finish by keyboard: open an account, start a new one, look at last month | 23 Dec |
| The dark part of one real screen | [Budget screen](pictures/lights-off-budget.png): lit is what a keyboard reaches. Every budgeted amount, category name and spent amount stays dark. The map refuses to be drawn when it disagrees with its own walk | 23 Dec |
| Real Orca agrees, on the real budget app | Untouched: 100 Tabs, once round the page and on, the Gift budget is never spoken, and the amount is still 75.00 ([every phrase](evidence/budget-gift/orca-untouched.jsonl)). Repaired: "Edit budgeted amount for Gift 75.00. button" after 64 Tabs, 100 typed, still there after the reload ([every phrase](evidence/budget-gift/orca-repaired.jsonl)) | 23 Dec |
| An agent that only hears gives up on the same job, and says why | Real Orca, untouched budget app, 204 keys: "I reached the Gift row ... I had no reliable keyboard way to get back to the Gift row's budgeted cell and enter 100." Twice more with the simulated listener and two models: stuck both times. The code decided each time, not the agent ([every key and phrase](evidence/budget-gift/ear-untouched.jsonl)) | 23 Dec |
| The same agent finishes on the repaired version | Real Orca, 102 keys, 2 min 37 s: heard "Edit budgeted amount for Gift 75.00. button", typed 100, went back and heard "Gift. entry. 100.00". The value was there after the reload ([every key and phrase](evidence/budget-gift/ear-repaired.jsonl)) | 23 Dec |
| SonarQube refused a working fix, then passed the better one | [Pull request 1](https://github.com/Abhishek222983101/actual/pull/1): 17.1% → 1.2% | 23 Dec |
| Tirion's "done" is refused until the job works | A real run on the demo till: Tirion was told to stop after adding a label. Our hook pressed 12 Tabs, didn't find the price and sent it back. Two minutes later the price was a real button and the hook let go: [both decisions](evidence/till-price/stop.jsonl), [the change](evidence/till-price/fix.diff), [every tool call](evidence/till-price/fence.jsonl) | 23 Dec |
| Four checks pass on that real change | Saved, heard, variation, red without: 13.4 s, each from untouched starting data | 23 Dec |
| Tirion continues after `kill -9` | 2 of 6 edits kept, 4 finished, none twice | 23 Dec |
| Our own gate refuses untested code and passes the same code with a test | [Pull request 4](https://github.com/Abhishek222983101/noctule/pull/4): new coverage 0.0%, limit 80%; then passed. Closed, never merged | 23 Dec |
| Nobody can push to our `main` directly, the owner included | GitHub: "Protected branch update failed" | 23 Dec |
| SonarQube refused our own work six times | [Pull request 3](https://github.com/Abhishek222983101/noctule/pull/3): packages could run code while installing. [Pull request 6](https://github.com/Abhishek222983101/noctule/pull/6): `npx` could fetch other code. [Pull request 17](https://github.com/Abhishek222983101/noctule/pull/17): the screen reader's box opened web pages as root. It runs without root and without extra rights now. [18](https://github.com/Abhishek222983101/noctule/pull/18): a program found by search path, and a regular expression that could hang. [21](https://github.com/Abhishek222983101/noctule/pull/21) and [24](https://github.com/Abhishek222983101/noctule/pull/24): new code its tests did not reach, 11.3% and 39.5% against 80% | 23 Dec |
| Omega's supervisor keeps our tokens from Tirion | A planted `GITHUB_TOKEN` was not in the child's environment | 23 Dec |
| Our gate reads SonarQube for one exact commit, and you can repeat it without any account | `node tests/gate.real.ts abhishek222983101 Abhishek222983101_noctule 12 d4f7d607e42b0238fd1dfdc11d346e63f312cf52` prints the six conditions of the untouched "Sonar way" gate | 23 Dec |
| A safety hook that is broken blocks Tirion instead of letting it through | Real runs: exit 1, a missing file, a hang. The command never ran | 23 Dec |
| Omega keeps the model's key off the disk | A planted key was in none of its session files | 23 Dec |
| Our driver hears what Orca says, key by key | `node tests/orca.real.ts` on the demo till: "complementary content. BASKET. List with 1 item. Decrease Oat milk quantity. button" | 23 Dec |
| Two versions of the budget app are swapped and proven fresh | There and back in 7.6 s with `node tests/bench.real.ts`: every changed file is compared with what the server sends | 23 Dec |
| Noctule itself can die in the middle of a Tirion run | `kill -9` on our driver after 2 of 6 files, with Tirion still running. The next start stopped the leftover, went on in the same session and wrote the other 4. No file was written twice | 23 Dec |
| The screen reader decides, on two real jobs | Real Orca, keyboard only: "add Oat milk" is finished; "change its price" is not, after every stop on the page | 23 Dec |
| A whole night survives being killed inside a fix and inside a merge | `noctule demo --kill`: 3 opened up, 1 fine already, 0 things happened twice, log whole. No key needed. Fixes recorded, SonarQube not asked, and the output says so | 23 Dec |
| **SonarQube's own gate can refuse a dead end** | [Pull request 53](https://github.com/Abhishek222983101/noctule/pull/53), never merged: a new control that works with a mouse and that no key reaches. Noctule walked it and wrote the finding in SonarQube's import format. The unchanged gate said no, and that finding was the only issue: "A keyboard can't finish: Empty the basket." Reliability D, A is asked ([its answer](evidence/heard-by-sonarqube/answer.json)) | 23 Dec |
| Three planted dead ends, all found, nothing imagined | `noctule score`: the map alone finds 2 of 3, the keyboard walks 3 of 3 but can't speak for four other controls; both together 3 of 3, no false alarm ([numbers](evidence/score.json)) | 23 Dec |
| Our check can fail | `noctule break till-change-price`: finishes with the fix, stops without it, finishes again | 23 Dec |
| The plugin installs from GitHub | `tirion plugins marketplace add Abhishek222983101/noctule`, then `install`, in an empty Tirion home. On the demo till it names all eight prices no key reaches | 23 Dec |
| 6 h unattended | | |
| Dead ends opened up | | |
| Nothing done twice in Noctule itself | 20 nights on the demo till, killed 26 times: once inside each of the ten kinds of step, then at random moments. 20 of 20 ended with 3 opened up and 1 fine already, 0 things twice ([every cut](evidence/kills.json), `npm run kills -- --times 20`) | 23 Dec |
| The whole crew with the real screen reader | `noctule demo --orca`: Orca says "Change price of Oat milk, currently £1.85. button" on the repaired page. All three repaired jobs heard ([every phrase](evidence/demo-orca/till-change-price.jsonl)), 3 min 32 s | 23 Dec |
| False alarms on control jobs | | |
