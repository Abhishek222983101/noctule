# Decisions
> Newest first. What, why, what we gave up.

| # | Decision | Why | Gave up |
|---|---|---|---|
| 18 | Every part that talks to an outside tool has a check with the real tool, `tests/*.real.ts`, run by hand | Our own stand-ins agreed with our mistakes: four wrong SonarQube calls, hooks that never ran, wrong tool names. All tests were green each time | The check needs the real tool, so it isn't in CI |
| 17 | Omega's supervisor runs Tirion, through a small launcher that writes the process id to disk first | Omega gives the clean environment, the time limit and the stop of the whole group. The launcher covers the one case it can't: our own sudden death | A few lines more than a plain child process |
| 16 | Setup files (package.json, lock file, compiler, linter and test settings, workflows) are written by Claude Code; Tirion writes the code and its tests | Tirion treats such files as protected and asks a person for each edit. We run it so that it stops instead of approving itself | Not every file is Tirion's; the readme says so |
| 15 | Documents follow the Interpretable Context Methodology: one entry file that only points, a CONTEXT.md in each folder, shared rules once in `docs/_shared` | A person or an agent finds the right page in two steps and loads about 5,000 tokens for one build step | Numbers keep a hyphen (`01-product`): they are a reading order, not pipeline stages |
| 14 | Four watches: listen to everything before fixing anything | A true "before" picture | An earlier first fix |
| 13 | Order by cause, biggest first | One fix can open many doors | Order by importance to users |
| 12 | A dead end needs two witnesses | Each one alone was wrong once | Speed |
| 11 | Every run starts from a copy of a saved profile | The demo invents random numbers | Testing with fresh data |
| 10 | Find and stop orphaned Tirion processes | It happened | Letting it finish |
| 9 | Models through a provider that allows any agent | The other key we had is limited to a list of tools, and Tirion isn't on it | |
| 8 | A dodge list next to SonarQube | A rename got under the duplicate limit | |
| 7 | Merge into our fork, never upstream | Respect for maintainers | A higher count of merged work |
| 6 | One bench, one job at a time | Clear log, little memory | Speed |
| 5 | The referee is plain code | A model must not mark a model | Fuzzy cases go to a person |
| 4 | Real Orca for the night; simulated speech only for demo and tests | Honest claims | Speed |
| 3 | Actual Budget as the first app | Its own goals ask for full keyboard use; runs locally | |
| 2 | TypeScript without a build | What you read is what runs | Some syntax |
| 1 | The idea: find jobs that can't be finished without a mouse | Useful every week, and it can be proven. We found nobody else proving it this way | |
