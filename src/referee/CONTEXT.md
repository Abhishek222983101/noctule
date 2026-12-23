# The Referee's code

Plain code only: it never asks a model for an opinion. One file per check, receipts from [result.ts](result.ts): `{check, state, sentence, evidence[], ms}`, the time measured by `runCheck`, the evidence written atomically by `saveEvidence`.

| File | What it does |
|---|---|
| `first.ts` | runs the first four in order — saved, heard, variation, red_without — and stops at the first that is not passed; the rest are left out, not passed |
| `heard.ts` | check 1: the sweep three times, then the route by ear; the navigation groups press until the phrase fits, and finished() must say yes |
| `saved.ts` | check 2: the route replayed three times, each on a fresh page; the old value is named, and a page that does not come back is unclear |
| `variation.ts` | check 3: the sweep on the hidden row; the row is only in the evidence file |
| `redWithout.ts` | check 4: the sweep at the commit before, on proven code; the bench must be back afterwards |
| `dodges.ts` | reads the diff before any check and names the dodges: silenced tools, removed or skipped tests, second names, copied blocks, hidden focusables, protected files |
| `looksSame.ts` | check 5: pictures at both commits through the bench, 0.05% and the patch rule, focus ring only |
| `ownTests.ts` | check 6: the app's own checks, the replay of earlier routes, and the new-test rule |
