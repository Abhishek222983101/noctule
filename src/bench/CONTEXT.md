# src/bench/

Part 2.1: `browser.ts` opens the bench's browser from the same starting data every time. A saved profile is copied to a fresh folder under `os.tmpdir()` (Singleton\* lock files skipped) and only the copy is opened; `close()` deletes it. `sweepOldCopies()` removes copies whose maker is gone, by process id and start ticks in the folder name.

`openPage()` goes to a page, waits for its ready text, then waits until the DOM is quiet for 300 ms (at most 5 s). Bench faults (`isBenchFault()`) are retried three times and then thrown as `BenchFault`; a ready text that never shows is `NotReady` and may be the app. Dialogs are dismissed and collected in `dialogs`.

Tests: `tests/browser.test.ts`, with real headless Chromium; `tests/helpers/site.ts` serves test pages. See docs/02-architecture/SYSTEM-ARCHITECTURE.md §8.
