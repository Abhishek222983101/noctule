# Task sheet for Tirion
> Copy, fill in, save as `.tasks/<part>.md` (not committed). One part per sheet.
```
Part <number and name> of docs/04-build/BUILD-PLAN.md.
Read first: docs/_shared/HOUSE-RULES.md, docs/_shared/CANON.md, docs/02-architecture/MODULES.md section <9.x>, <one more file at most>. Load nothing else.

Build: <files>
Interface: <exact exported names and types>
Must: <3 to 6 rules, each testable>
Known traps: <what we already tripped over>
Tests: <cases, including the ones that must fail>
Only touch: <folders>

Done means: `npm run check` and `npm test` pass, coverage of the new files is 80% or more, and <what a person can see>.
Do not commit. Do not add a dependency. If something here is wrong or impossible, stop and say so.
End with: files changed, what you are unsure about.
```
**Traps to paste where they fit**
- Omega: import from `@future-agi/omega-core`. `idempotent: true` goes inside `annotations`.
- Orca: `press(key, { capture: true })`, or you hear only the key's name. One container at a time, `docker run --init`, host network.
- Wait for the card's `ready` text before measuring anything.
- Kill a process group, not a process id. Check nothing is left.
- Node runs TypeScript by removing types: no `enum`, no parameter properties, imports end in `.ts`.
