# Corner Till — demo app (Part 1.4)

A one-screen till for a small grocer, used by the crew as the demo app to judge. Plain browser JavaScript, no framework, no build step.

## Start it

- In tests: `startDemo()` from `demo-app/server.ts` returns `{ url, close }`.
- Standalone: `node demo-app/server.ts` serves it at http://127.0.0.1:4173 (pass a port as the first argument to change it).
- It serves only `index.html`, `till.css` and `till.js` from this folder; anything else is a 404.

The demo has faults on purpose. It is meant to be judged, not fixed blindly.
