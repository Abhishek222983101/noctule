# Open questions
| Id | Question | Settled by | If the answer is no |
|---|---|---|---|
| Q-04 | Does a copied Firefox profile give the Orca box the same starting data? | P2.4 | Budgeted amounts are the same each time anyway; only spending is random. Jobs use budgeted amounts |
| Q-07 | May the 6-hour run include a restart? | Ask the organisers | Our run has none on purpose; the kill is shown separately |
| Q-08 | Which gate do the organisers mean? | Ask the organisers | We use the built-in one, unchanged |

## Settled
| Id | Question | Answer, 23 Dec |
|---|---|---|
| Q-01 | Is there enough to do for a night? | Yes. Eight causes, 14 candidate jobs |
| Q-02 | Does Tirion continue after `kill -9`? | Yes, same session, nothing done twice |
| Q-03 | Can the bench prove which code it serves? | Yes, by comparing the served source with the disk |
| Q-04a | Same data in Chromium? | Yes, with a saved profile |
| Q-06 | Does an imported finding make SonarQube's unchanged gate refuse? | Yes. [Trial pull request](https://github.com/Abhishek222983101/noctule/pull/53): the dead end was its only issue, reliability D where A is asked |
| Q-05 | Omega's `SubagentSupervisor` for Tirion? | Yes. Clean environment, time limit and cancel stop the whole process group. Our launcher writes the process id first, to find an orphan after a crash of our own |
