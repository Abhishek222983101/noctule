# The Ear: src/senses/ear/

A listener who can't see answers whether a job can be done by keyboard alone (docs/02-architecture/MODULES.md §9.6).

| File | Does |
|---|---|
| `listener.ts` | The shared interface: Heard, Listener, OpenListener, ALLOWED_KEYS, the record file. |
| `tools.ts` | The five Omega tools; every rule in code: key budget, allow list, Tab round before stuck. |
| `ear.ts` | `listen()`: one Omega run on the blind card, verdict read from code. |
| `tree.ts` | Driver `tree`: the accessibility tree of headless Chromium instead of Orca. Fast, simulated. |
| `orca.ts`, `box/` | Driver `orca`: real Orca and Firefox in the box; `box/` holds its container. |

The image `noctule-ear:<sha>` is built from `box/` only when it is missing. Every answer line of the box starts `@noctule `; its other output is noise.

Tests: `tests/ear-tree.test.ts`, `tests/ear-orca.test.ts`, `tests/ear-tools.test.ts`, `tests/ear.test.ts`.
Run by hand: `node tests/ear.real.ts <url> <ready> <card.json> <tree|orca>` (provider settings in the environment); `node tests/orca.real.ts <url> <ready> <button or "-"> <keys>`.
