# Flows
> Who does what, step by step. States: SYSTEM-ARCHITECTURE §12.

## 1. First night on an app
```mermaid
flowchart LR
  A[noctule doctor] -->|all green| B[noctule night --app actual]
  B --> C[Go to bed]
  C --> D[Report link in the morning]
  D --> E{Needs you?}
  E -->|yes| F[Read those first]
  E -->|no| G[Skim what opened up]
  F & G --> H[Pick a pull request to send on]
```
**If `doctor` finds something:** one line per problem and the command that fixes it. The night does not start.

## 2. Reading the report
1. **Needs you:** each with one question and two answers.
2. **Opened up:** the job, before and after in the listener's words, pull request, SonarQube link.
3. **Refused:** what was tried, who said no.
4. **What we did not check.**
5. Press play for the bulletin.

## 3. Checking that a fix is real (a doubter)
`noctule break budget-set-amount` takes the fix out on the bench, plays the same keys, shows the failure, and puts it back.

## 4. Pull the plug (a judge)
```mermaid
flowchart LR
  A[git clone, npm ci] --> B[noctule demo --kill]
  B --> C[Works on the small app]
  C --> D[Killed in the middle of a step]
  D --> E[Starts again by itself]
  E --> F[Shows: done before, done now, done twice = 0]
```
By hand: start `noctule demo`, press Ctrl+C or `kill -9` whenever you like, start it again.

## 5. By day, with Tirion
1. A developer asks Tirion to change a screen.
2. Tirion wants to finish. The plugin replays the known routes of that screen.
3. One no longer works: Tirion is told which one and what was heard, and fixes it before saying done.

## 6. When a job needs a person
The crew stops on that job only. It writes the question, what it tried and what it would do. The night goes on.

## 7. Sending a fix to the real project
A person does this. The report has the pull request text ready, following that project's rules for AI work: one at a time, short, proof attached, and an empty place where the person writes their own summary.
