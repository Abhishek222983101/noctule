# src/jobs/

Job cards and the tiny address language they point with. The demo jobs
live in `demo-app/jobs/`.

- `address.ts` — `parseAddress("row(Gift) > budget")` gives typed steps;
  `resolve` turns one into a Playwright locator (the selector engine
  "noctule-row" reads the page's own labels, never writing to it); `find`
  also insists on exactly one visible match.
- `card.ts` — types, `parseCard` (all problems at once, DATA-MODEL §1) and
  `loadCards`; `views.ts` — `blindCard`, `handsCard` and `variationCard`,
  the Ear's, Tirion's and the hidden view of one card.
