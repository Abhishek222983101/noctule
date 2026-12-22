# For judges
> **Status: commands below work only after the build.** This line goes away when they have been run from a fresh clone.

## Five minutes, no keys
```bash
git clone https://github.com/Abhishek222983101/noctule && cd noctule && npm ci
npx noctule doctor --demo     # what is missing on this machine, if anything
npx noctule demo --kill       # one job, start to finish, killed halfway
npx noctule verify            # recount the published night
```
**What to look for in `demo --kill`:** the last table. Steps done before the cut, done after, **done twice: 0**.

**Do it by hand:** run `npx noctule demo`, kill it whenever you like (`kill -9` is fine), run it again.

In the demo Tirion's changes are recorded and labelled "recorded". With your own Tirion login: `noctule demo --live`. With Docker: `--orca` uses the real screen reader; without it speech is labelled "simulated".

## Check our claims yourself
| Claim | Look at |
|---|---|
| Nothing merged that SonarQube refused | Merged pull requests on the fork, each with SonarQube's check |
| 6 h or more, unattended | First and last line of `runs/<night>/night.jsonl`, and the times on GitHub |
| Tirion wrote it | `Tirion-Session` in each commit |
| The gate is unchanged | Quality gate page of the project |

## What we got wrong
In the report and in [LIMITS.md](LIMITS.md).
