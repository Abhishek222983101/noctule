# Data on disk
> No database. Files you can open in any editor. Folder layout: SYSTEM-ARCHITECTURE §17. All times are UTC in ISO form; the report shows local time.
> Types live in `src/canon.ts` and are checked when a file is read. A file that doesn't fit is an error, never skipped.

## 1. Job card: `apps/<app>/jobs/<job>.json`
```json
{
  "id": "budget-set-amount",
  "goal": "Change the budgeted amount for Gift to 100",
  "start": "/budget",
  "ready": { "text": "Gift" },
  "mouse": [ { "click": "row(Gift) > budget" }, { "type": "100" }, { "press": "Enter" } ],
  "target": "row(Gift) > budget",
  "mustHear": ["Gift"],
  "finished": { "read": "row(Gift) > budget", "equals": "100.00", "after": "reload" },
  "variation": { "row": "Medical", "value": "35", "equals": "35.00" },
  "cause": "packages/desktop-client/src/components/table.tsx",
  "by": "hand"
}
```
| Field | Rule |
|---|---|
| `goal` | What the Ear gets. No hint about how |
| `ready` | Text that must be on the page before anything starts. We once measured a table before it had loaded |
| `finished` | `equals` for saved values, or `{ "screen": "/categories/", "shows": "Food" }` for jobs that open something |
| `variation` | Read by the Referee only. `row`, `value` and `equals` for a table; else `words` (other words for words of this card) and `prepare` (other first steps) |
| `by` | `hand` or `scout` |

`row(Gift) > budget` is a tiny address language: the row with that text, then the part with that test id. One function resolves it, for every module. After the first step, `text(...)`, `button(...)` and `title(...)` (the element whose title attribute is exactly that) may also name what is inside what was found so far, as may `child(n)` and `nth(n)` — the n-th element child and the n-th match, n from 1 to 99; a variation swaps the row name and, with it, a later `text(...)` or `button(...)` of the same name.

## 2. The night log: `night.jsonl`
```json
{"n":214,"t":"2026-12-23T21:11:07.412Z","job":"budget-set-amount","who":"ear","did":"step.done","say":"Ear: got stuck after 85 keys. Heard \"View notes, button\", then an unnamed button.","ref":"jobs/budget-set-amount/before/ear.jsonl","ms":141200,"prev":"9f2c…","hash":"b71e…"}
```
`hash` = SHA-256 of the line without `hash`. `prev` = the hash before. The first line's `prev` is 64 zeros.

| `did` | When |
|---|---|
| `night.started` `night.resumed` `night.ended` | Start, after a cut, end. `resumed` says when and in what it was cut off |
| `watch.started` | One of the four watches begins |
| `job.started` `job.done` | With the outcome |
| `step.started` `step.done` `step.reused` `step.failed` | `reused` names the time it was first done; `failed` names the reason |
| `handoff` | From, to, evidence |
| `check.passed` `check.failed` `check.unclear` | One per check |
| `gate.passed` `gate.refused` | With SonarQube's numbers |
| `fix.sent_back` | With the reason |
| `pr.opened` `pr.merged` | With the address |
| `wait.started` `wait.done` | Waiting is logged as waiting. It is never counted as work |

**Sentence rules:** starts with who; past tense; under 25 words; quotes what was heard; no ids a reader can't follow.

## 3. A recording: `ear.jsonl`
```json
{"i":62,"key":"Tab","said":"View notes, button","ms":1061,"driver":"orca"}
```
`driver` is `orca` or `tree`. `tree` is always shown with the word "simulated".

## 4. A route: `route.json`
```json
{"job":"budget-set-amount","keys":["Tab*63","Enter","Control+a","1","0","0","Enter"],"arrives":"Edit budgeted amount for Gift","commit":"1c11852","made":"2026-12-23T21:40:02Z"}
```

## 5. Checks: `checks.json`
```json
{"commit":"1c11852","results":[{"check":"saved","state":"passed","sentence":"100.00 is still there after a reload.","evidence":["after/sweep.json"],"ms":29800}]}
```

## 6. Gate: `gate.json`
SonarQube's answer as it came, plus our reading of it.
```json
{"commit":"1c11852","pullRequest":1,"status":"OK","conditions":[{"metric":"new_duplicated_lines_density","status":"OK","actual":"1.2","limit":"3"}],"words":[],"checkedAt":"2026-12-22T22:34:23Z"}
```

## 7. Omega's own files
| File | Holds | Committed? |
|---|---|---|
| `verdicts.jsonl` | Promotion ledger, hash-chained. Missing when no repair came as far as a verdict; `verify` then asks the log for the same | Yes |
| `allowed-paths.json` | Only when a chained file names a folder of the computer: the file, the path's SHA-256 and why it stands. Never a token or an address | Yes |
| `crew.jsonl` | Society ledger | Yes |
| `state/<workflow>.checkpoint.json` | Last checkpoint, written to a temp file then renamed | No |
| `state/<workflow>.journal/` | Tool journal | No |
| `state/tirion.pid.json` | Process id, start time, session. For finding orphans | No |

## 8. The report: `report.json`
Built from the above and nothing else. Every number carries the log lines it came from:
```json
{ "opened": { "value": 9, "from": [412, 655, 803] } }
```
`noctule verify` recounts them.

## 9. For SonarQube: `dead-ends.sonar.json`
SonarQube's generic issue format. One rule, `noctule:dead-end`, quality reliability. One issue per dead end, at the line of the control. Message: "A keyboard can't finish: Change the budgeted amount for Gift."

## Never on disk in a night folder
Tokens, keys, the owner's name or email, absolute home paths. A test scans for them before anything is committed.
