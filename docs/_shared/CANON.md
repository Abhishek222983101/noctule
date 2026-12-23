# Canon: names, states and limits
> One place for every name and number. Code, docs, report and site use these words and no others. To change one, change it here first, then everywhere, in the same pull request.

## 1. Words
| Word | Meaning | Never call it |
|---|---|---|
| **Noctule** | The product. A noctule is a bat that hunts at night by sound | NightOwl, the bot |
| **Night** | One unattended run, from start to morning report | Batch, pipeline |
| **App** | The product being fixed. Tonight: Actual Budget | Target, SUT |
| **Job** | One thing a person must be able to finish. "Change the budgeted amount for Gift to 100" | Test case, task |
| **Lead** | A hint that a dead end may be near. Not proof | Bug, finding |
| **Dead end** | A job a mouse can finish and a keyboard cannot. Needs two witnesses: the sweep and the Ear | Violation |
| **Try** | One go at fixing a job. At most three | Iteration |
| **Recording** | Every key pressed and every phrase spoken, in order, on disk | Trace |
| **Route** | The keys that finish a job, kept after a fix so the job can be replayed with no model | Script, macro |
| **Bench** | The one running copy of the app that the crew works on | Environment |
| **Check** | One of the seven things that must hold before a fix counts | Assertion |
| **Watch** | One of the four parts of a night: `listening`, `fixing`, `cleaning`, `dawn` | Phase, stage |
| **Cause** | The shared component behind one or more dead ends | |
| **Lights-off map** | A dark picture of a screen where only what the keyboard can reach is lit | Heatmap |
| **Morning report** | What a person reads at 07:00 | Dashboard |
| **Bulletin** | The one-minute spoken version of the report | Podcast |

## 2. The crew
Each member lacks a sense on purpose, so none of them can mark its own work.

| Id | Name | Runs on | Can | Cannot |
|---|---|---|---|---|
| `scout` | **Scout** | Omega agent (model) | Read leads, code and SonarQube issues; propose jobs | Use the app, change code |
| `ear` | **Ear** | Omega agent (model) + real Orca | Press keys, hear speech | See the screen, the code, or the hidden variation |
| `eye` | **Eye** | Plain code, Chromium | Use the mouse, read saved values, take screenshots | See the code, form an opinion |
| `hands` | **Hands** | **Tirion**, supervised by Omega | Change the app's code | Touch tests-as-evidence, gate settings, git, tokens; see the hidden variation |
| `referee` | **Referee** | Plain code | Replay keys, compare, decide | Use a model |
| `gate` | **Gate** | **SonarQube Cloud** | Pass or refuse a commit | Be configured by the crew |
| `desk` | **Night Desk** | Plain code | Open pull requests, write the report | Approve anything |

## 3. Outcomes of a job
| Id | On screen | Means |
|---|---|---|
| `opened_up` | **Opened up** | It was a dead end. All seven checks pass. Merged into our copy. If another job's fix did it, the report names that job |
| `fine_already` | **Fine already** | A keyboard could finish it from the start |
| `refused` | **Refused** | A fix was written, but a check or SonarQube said no three times. Not merged |
| `needs_a_person` | **Needs a person** | The crew must not decide this alone. The report says why |
| `unclear` | **Unclear** | Evidence is missing or contradicts itself. Never counted as good |
| `cleaned` | **Cleaned** | Clean-up lane only: a SonarQube issue is gone and every job through that file still works |

**An error is never a pass.** No speech, no analysis, no saved value, no answer: the result is `unclear` or `refused`, never `opened_up`.

## 4. The seven checks
| # | Id | Plain question | Who |
|---|---|---|---|
| 1 | `heard` | Can the job now be finished by keyboard, and does Orca say what the control is? | Ear + Referee |
| 2 | `saved` | After a reload, is the new value really there? | Referee |
| 3 | `variation` | Does it also work for a case nobody told Tirion about? | Referee |
| 4 | `red_without` | With the fix taken out, does it fail again? | Referee |
| 5 | `looks_same` | Does the screen look the same, apart from the focus ring? | Eye |
| 6 | `own_tests` | Do the app's own type check, lint and tests pass, and do earlier routes still work? | Referee |
| 7 | `sonarqube` | Does SonarQube pass this exact commit, with its gate unchanged? | Gate |

## 5. States of a job
`queued` → `seen` → `listened` → `dead_end` → `fixing` → `fixed` → `checked` → `in_review` → `passed` → `merged` → `closed`

Side exits, allowed from any state: `fine_already`, `refused`, `needs_a_person`, `unclear`. Full diagram: SYSTEM-ARCHITECTURE §12.

## 6. Limits
| Name | Value | Why this value |
|---|---|---|
| `TRIES_MAX` | 3 | First try plus two send-backs. One send-back was enough in the trial |
| `TIRION_TIMEOUT` | 25 min per try | 4 to 6 min with a quick model. It was 15 until the official night, where a slow free model ran out of time with a working repair in its hands |
| `TIRION_REQUESTS` | 100 per turn | Measured 13 to 23 with the first models, 57 and more with DeepSeek V4.1 Flash, which takes smaller steps |
| `STOP_HOOK_REFUSALS` | 4 per try | Then the turn may end and the try counts as failed. Stops an endless loop |
| `SWEEP_TABS` | 400 | The budget page needs 63; a full round of it is under 260 |
| `EAR_KEYS` / `EAR_TURNS` | 400 / 30 | Measured 117 to 159 keys |
| `EAR_TIMEOUT` | 8 min | The largest page, 86 stops, is heard once in about 2 min; the rest is for trying. It was 12 |
| `REPEATS` | 3 | The report says "3 of 3", never "passes" |
| `GATE_WAIT` | 10 min | Measured 75 s for a pull request |
| `JOB_MAX` | 60 min | Then `needs_a_person` |
| `NIGHT_USD_MAX` | 8 | It was 5 with free models. A paid night is planned at about 5 |
| `DISK_MIN` / `RAM_MIN` | 1 GB / 1.5 GB | Below this no new job starts. A whole night writes about 0.6 GB: one search index of Tirion at a time, and the records |

## 7. Names on disk and on GitHub
| Thing | Form | Example |
|---|---|---|
| Night id | `YYYY-MM-DD-<app>` (local date at start) | `2026-12-23-actual` |
| Job id | `<area>-<verb>-<thing>` | `budget-set-amount` |
| Branch | `noctule/<job id>` | `noctule/budget-set-amount` |
| Tirion session | `noctule.<night>.<job>.t<try>` | `noctule.2026-12-23-actual.budget-set-amount.t1` |
| Commit trailers | `Noctule-Job`, `Noctule-Try`, `Tirion-Session` | |
| Step key | `<job>/<step>#<try>` | `budget-set-amount/fix#1` |
