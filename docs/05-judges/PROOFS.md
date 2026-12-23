# Proofs
> One line per claim. Empty means not proven yet. Nothing goes on the site or in the video unless it is here.

| Claim | Proof | Date |
|---|---|---|
| A keyboard can't set the Gift budget on the original app | 260 Tabs, never reached | 23 Dec |
| Orca reads the control after the fix | "Edit budgeted amount for Gift 75.00. button"; 100.00 after reload | 23 Dec |
| SonarQube refused a working fix, then passed the better one | [Pull request 1](https://github.com/Abhishek222983101/actual/pull/1): 17.1% → 1.2% | 23 Dec |
| Tirion's "done" is refused until the job works | Trial run | 23 Dec |
| Tirion continues after `kill -9` | 2 of 6 edits kept, 4 finished, none twice | 23 Dec |
| Our own gate refuses untested code and passes the same code with a test | [Pull request 4](https://github.com/Abhishek222983101/noctule/pull/4): new coverage 0.0%, limit 80%; then passed. Closed, never merged | 23 Dec |
| Nobody can push to our `main` directly, the owner included | GitHub: "Protected branch update failed" | 23 Dec |
| SonarQube refused our own workflow twice, for real risks | [Pull request 3](https://github.com/Abhishek222983101/noctule/pull/3): packages could run code while installing. [Pull request 6](https://github.com/Abhishek222983101/noctule/pull/6): `npx` could fetch other code | 23 Dec |
| Omega's supervisor keeps our tokens from Tirion | A planted `GITHUB_TOKEN` was not in the child's environment | 23 Dec |
| Our gate reads SonarQube for one exact commit, and you can repeat it without any account | `node tests/gate.real.ts abhishek222983101 Abhishek222983101_noctule 12 d4f7d607e42b0238fd1dfdc11d346e63f312cf52` prints the six conditions of the untouched "Sonar way" gate | 23 Dec |
| 6 h unattended | | |
| Dead ends opened up | | |
| Nothing done twice in Noctule itself | | |
| False alarms on control jobs | | |
