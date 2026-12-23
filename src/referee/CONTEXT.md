# The Referee's code

Plain code only: it never asks a model for an opinion. One file per check, receipts from [result.ts](result.ts).

| File | What it does |
|---|---|
| `dodges.ts` | reads the diff before any check and names the dodges: silenced tools, removed or skipped tests, second names, copied blocks, hidden focusables, protected files |
| `looksSame.ts` | check 5: pictures at both commits through the bench, 0.05% and the patch rule, focus ring only |
| `ownTests.ts` | check 6: the app's own checks, the replay of earlier routes, and the new-test rule |
