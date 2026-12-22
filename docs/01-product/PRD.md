# Product requirements
> What we build and how we know it is done. **How** is in SYSTEM-ARCHITECTURE. **When** is in BUILD-PLAN.

## Who it is for
| Who | Has this problem | Wants |
|---|---|---|
| **Maintainer of a web app** | An accessibility backlog nobody has hours for | Small, proven pull requests and a short note |
| **Developer changing a screen at noon** | Can't tell if they just locked someone out | An answer before the change is finished |
| **Team lead** | "We use AI for code" but can't show it is safe | Evidence per change that they can check |

## The promise
Leave it running. In the morning some jobs that needed a mouse no longer do, each with proof, and nothing was merged that SonarQube refused.

## Features
Must = the project fails without it. Should = expected at hand-in. Extra = only when all above are done.

| Id | Feature | Level | Done when |
|---|---|---|---|
| F-01 | **Job by mouse, keys and ear** | Must | The Gift job is a dead end on the original app and passes on the fixed one, with recordings |
| F-02 | **Two witnesses** | Must | Four jobs that work come back `fine_already` |
| F-03 | **Tirion fixes, and can't say done early** | Must | The log shows a refused "done" from a real run, if one happens; a test shows it always |
| F-04 | **Seven checks** | Must | Three fake fixes are all refused |
| F-05 | **SonarQube decides on the exact commit** | Must | A refusal goes back to Tirion in plain words and the next commit is judged again |
| F-06 | **Nothing twice** | Must | `kill -9` inside each kind of step; no repeated step, commit or pull request |
| F-07 | **One readable log** | Must | A stranger can tell the story of a job from the log alone |
| F-08 | **Morning report** | Must | Every number can be traced; needs-you comes first; read in under two minutes |
| F-09 | **Judge demo without keys** | Must | `noctule demo --kill` works from a fresh clone |
| F-10 | **Lights-off map** | Should | Before and after picture for three screens |
| F-11 | **Clean-up lane** | Should | At least five SonarQube issues gone, each with its link |
| F-12 | **The gate can hear** | Should | A dead end shows up inside SonarQube on our own repository |
| F-13 | **Plugin for Tirion** | Should | Installs with one command; `listen` works on a local page |
| F-14 | **Second night** | Should | Every route replayed with no model; time and cost shown |
| F-15 | **Story site** | Should | Works by keyboard, passes our own tool |
| F-16 | **Spoken bulletin** | Should | One minute, same facts as the report |
| F-17 | **Answer key** | Should | Found, missed and false alarms published for the demo app |
| F-18 | **Take it out yourself** (`noctule break`) | Extra | One command turns a check red |
| F-19 | **Scout proposes new jobs** | Extra | One job from the Scout is used at night |

**Cut order when time runs out:** F-19, F-18, F-16, F-13, F-12, F-11. F-01 to F-09 are never cut.

## Not building
Phone layouts, colour contrast, a hosted service, accounts, a dashboard that needs a server, automatic pull requests to strangers.

## How we measure it
| Measure | Goal |
|---|---|
| Run without a person | 6 h or more |
| Dead ends opened up | 8 or more |
| Repeated side effects after a kill | 0 |
| False alarms on the four control jobs | 0 |
| Checks passed on silence or errors | 0 |
| Time to read the report | under 2 min |
| Coverage of new code in our repository | 80% or more |

A missed goal is published as missed.
