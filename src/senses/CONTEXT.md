# src/senses/

What can be done to a page without a model: the Eye's mouse and camera (`eye.ts`), the keyboard's proof (`sweep.ts`, still to come), and the Ear's box and brain (`ear/`, still to come).

- `eye.ts`: `look(card, app, { shots, url? })` runs a job card by mouse in a fresh browser, takes `before.png`/`after.png` in `shots`, and answers `finished` or `unclear`; `shoot(page, file, { focus? })` takes a picture that repeats exactly; `comparePictures(a, b, { ignore? })` compares two PNGs and groups changed pixels into boxes.
- Everything the Eye decides "done" with lives in `../jobs/finished.ts`; the mouse steps live in `../jobs/steps.ts`.
- A BenchFault is thrown on. Anything else is "unclear": a mouse that can't do the job means a bad card.

Run the tests from the repository root: `npm test` (with coverage) or `npm run test:fast`.
