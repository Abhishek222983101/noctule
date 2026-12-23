# The Ear: src/senses/ear/

A listener who can't see answers whether a job can be done by keyboard alone
(docs/02-architecture/MODULES.md section 9.6). Two drivers behind one wall.

| File | Does |
|---|---|
| `listener.ts` | The shared interface: Heard, Listener, OpenListener, ALLOWED_KEYS, the record file. |
| `tree.ts` | Driver `tree`: the accessibility tree of headless Chromium instead of Orca. Fast, simulated. |
| `orca.ts` | Driver `orca`: real Orca and Firefox in the box, one phrase per key. |
| `box/` | The container: `Dockerfile`, `.dockerignore`, `inside.ts` (Orca and Firefox inside), `protocol.ts` (the request handling without Orca), `guidepup.d.ts`. |

The image `noctule-ear:<sha>` is built from `box/` only when it is missing.
Every answer line of the box starts `@noctule `; its other stdout is noise.
Proof with real Orca, run by hand: `node tests/orca.real.ts <url> <ready>
<button or "-"> <keys>`. Tests: `tests/ear-tree.test.ts`, `tests/ear-orca.test.ts`.
