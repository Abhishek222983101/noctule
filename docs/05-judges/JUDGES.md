# For judges
Rather click than type? [The same tour on the site](https://noctule-night.vercel.app/judges/), five minutes, each point of your score sheet with its proof.

Everything here runs from a fresh clone, with no key and no account, except the Tirion plugin. You need Node 22 and git.

No time to run it? [GitHub runs these same commands on a clean machine](https://github.com/Abhishek222983101/noctule/actions/workflows/judges.yml) after every change.

```bash
git clone https://github.com/Abhishek222983101/noctule && cd noctule
npm ci && npx playwright install chromium
```

## Pull the plug (3 minutes)
```bash
node src/cli.ts demo --kill
```
A whole night on a small till: four jobs, three of them impossible without a mouse. It is killed with `SIGKILL` inside a fix and again inside a merge, and started again on the same folder. **Look at the last lines:** three opened up, one fine already, **0 things happened twice**, the log is whole.

Rather pull it yourself? Run `node src/cli.ts demo --folder /tmp/night`, kill it whenever you like, and run the same line again.

What is real there: the browser, the keyboard walks, the checks, Omega's steps and verdicts, git. What stands in: the fixes were recorded, the listener is simulated, SonarQube is not asked. The output says so too. With Docker, `--orca` uses the real screen reader.

## Can our check fail? (7 seconds)
```bash
node src/cli.ts break till-change-price
```
The fix goes in, comes out, and goes in again. The job must finish, stop, and finish.

## Do we find what was planted? (15 seconds)
```bash
node src/cli.ts score
```
Three dead ends are planted in the till and the crew is never told. Each sense is measured alone and both together, misses included.

## Hear a page from inside Tirion
```bash
npm link
tirion plugins marketplace add Abhishek222983101/noctule
tirion plugins install noctule@noctule
```
Then ask Tirion: "What does http://127.0.0.1:4173 sound like?" after `node demo-app/server.ts`. It names all eight prices that no key reaches.

## Check our claims
| Claim | Look at |
|---|---|
| A repair by Tirion went all the way on the real app | [The merged pull request](https://github.com/Abhishek222983101/actual/pull/2) on our fork, from the rehearsal before the night, with [every check](evidence/rehearsal/checks.json). In the official night none was ready in time |
| Nothing merged that SonarQube refused | [Our merged pull requests](https://github.com/Abhishek222983101/noctule/pulls?q=is%3Apr+is%3Amerged), each with SonarQube's check |
| SonarQube's gate is unchanged | [The project's gate](https://sonarcloud.io/project/overview?id=Abhishek222983101_noctule): the built-in "Sonar way" |
| Which code Tirion wrote | Commits with a `Tirion-Session` line. One without it was not written in a Tirion session |
| A cut does no harm | `npm run kills -- --times 20` (about 13 minutes), our run: [kills.json](evidence/kills.json) |
| Everything else | [PROOFS.md](PROOFS.md), one line per claim. An empty line is not proven yet |

What it can't do yet and what we don't know: [LIMITS.md](LIMITS.md).
