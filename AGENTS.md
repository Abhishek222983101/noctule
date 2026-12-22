# Working on Noctule

**Read:** `docs/04-build/CURRENT-STATE.md`, `docs/CANON.md`, your part of `docs/04-build/BUILD-PLAN.md`, that module in `docs/02-architecture/SYSTEM-ARCHITECTURE.md` §9. Nothing else unless your task names it.

## Rules

- One part per branch. Tests come with it. Stop when its "Done when" holds.
- TypeScript run directly by Node 22.18+: no `enum`, no parameter properties, imports end in `.ts`.
- Runtime dependencies: `@future-agi/omega-core`, `playwright`, `pixelmatch`, `pngjs`. Ask before adding one. Never import from the `@omega` scope.
- **An error is never a pass.** Silence, a time-out or a missing file gives `unclear`.
- Never weaken a test, a check or SonarQube's gate. Never change code only to move a metric. Report the failure instead.
- Use the words and limits in CANON. No new names for old things.
- No secrets, emails or personal paths in code, logs or test data.
- Never write "accessible" or "compliant" as a result. Say which job ran, with which reader.
- Every interface part must work by keyboard and be spoken clearly. We would look silly otherwise.

## Commands

`npm run check` types and lint · `npm test` tests with coverage

## After

Add a line to `CURRENT-STATE.md`. If you reversed something, add one to `DECISIONS.md`.
