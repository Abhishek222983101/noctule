# Tech stack
> What we use, why, and what we said no to. Versions are pinned. Marked ✓ if we ran it on the build laptop.

| Part | Choice | Why | Not |
|---|---|---|---|
| Language | TypeScript, run directly by Node 22.18+ | No build step: what you read is what runs. Omega is TypeScript | Python: a second language for one tool |
| Orchestration | `@future-agi/omega-core` 1.9.0 ✓ | Checkpoints, journal, verdict kernel, crew ledger | Our own queue: we would write a worse one |
| Coding agent | Tirion 0.6.0 ✓ | Hooks, sessions we can name, headless | |
| Code gate | SonarQube Cloud ✓ | The event's gate, and a real one | |
| Screen reader | Orca, in Guidepup's container 0.41.0 ✓ | Real speech on Linux, no desktop needed | NVDA, VoiceOver: need Windows or a Mac |
| Browser | Playwright 1.5x with Chromium ✓, Firefox in the Orca box ✓ | Orca works best with Firefox. Chromium is faster for the sweep | |
| Pictures | `pixelmatch`, `pngjs` | Small, exact, no service | Visual testing services: an account for one check |
| Tests | Vitest | Fast, coverage for SonarQube | |
| Site | Vite, React 19, Tailwind 4, `motion`, three.js with React Three Fiber | Static files, no server | Next.js: we need no server |
| Hosting | Vercel, static | Free, one command | |
| CI | GitHub Actions + SonarQube scan action | Coverage reaches the gate | Automatic analysis: can't take coverage |

**Dependencies we allow in `src/`:** `@future-agi/omega-core`, `playwright`, `pixelmatch`, `pngjs`. Anything else needs a line in DECISIONS.

## Models
Any OpenAI-style provider works. Set in `noctule.config.json`, key in the environment.

| Used for | Model | Price per million, in / out |
|---|---|---|
| Tirion, tries 1 and 2; Ear | GLM-5.3 Flash ✓ | $0.15 / $0.50 |
| Tirion, try 3 | GLM-5.4 ✓ answered | see provider |
| When the first is down | DeepSeek V4.1 Flash ✓ | $0.15 / $0.60, cached counted at $0.03 (our usage page: about $0.01 a million over all) |

The provider wants one session header per conversation, so `run.ts` sets it to our session name.

## Two analyses, two reasons
| Repository | How SonarQube runs | Why |
|---|---|---|
| `noctule` (ours) | In GitHub Actions, with coverage | Coverage is part of the gate |
| `actual` (fork) | SonarQube's automatic analysis | 366,000 lines; about 75 s per pull request with nothing to set up. It has no coverage condition, and the report says so |
