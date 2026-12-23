# Where we are
> **Read first, update last.** This is the live checklist. What each part must do: [BUILD-PLAN.md](BUILD-PLAN.md). Tick a line only when its "Done when" was seen, and write the proof next to it.
> Difficulty: 1 easy, 5 very hard.

**Now:** phases 0 to 4 are done. Phase 5, the night, is being joined together.

## P0 Ground
- [x] **0.1** Public repository and docs · difficulty 1
- [x] **0.2** Project setup, tests, lint · difficulty 1 · [#2](https://github.com/Abhishek222983101/noctule/pull/2)
- [x] **0.3** GitHub Actions and SonarQube with coverage · difficulty 2 · [#3](https://github.com/Abhishek222983101/noctule/pull/3): SonarQube refused our own workflow first, for letting packages run code while installing
- [x] **0.4** Protect `main` · difficulty 1 · a direct push was refused; untested code was refused at 0% coverage and passed with a test ([#4](https://github.com/Abhishek222983101/noctule/pull/4))

## P1 Names and memory
- [x] **1.1** Canon in code · difficulty 1 · a changed limit, a removed row and an added row are each named
- [x] **1.2** Tamper-evident log · difficulty 2 · 13,820 single edits, deletions and swaps of a real log were tried from outside its own tests; all were noticed
- [x] **1.3** Job cards and addresses · difficulty 2 · every kind of bad card is refused with the exact field; the hidden variation shows up in neither the Ear's nor Tirion's view
- [x] **1.4** Demo app · difficulty 2 · a mouse finishes all four jobs, a keyboard only one; everything else on the page works by keyboard

## P2 Senses
- [x] **2.1** Browser with fixed starting data · difficulty 2 · two runs from one saved profile start the same and the original stays untouched; bench faults are told apart from app faults
- [x] **2.2** Eye · difficulty 2 · finishes the four demo jobs by mouse, and four jobs of the untouched budget app; a job already done proves nothing
- [x] **2.3** Sweep · difficulty 3 · untouched budget app: Gift's budget is never reached in 86 Tabs, all the way round; three control jobs finish by keyboard
- [x] **2.4** Ear box, real Orca · difficulty 5 · real Orca, keys only: adding oat milk is finished, changing its price is not, after every stop of the page
- [x] **2.5** Ear brain · difficulty 4 · hears only words: adds oat milk and says DONE; says STUCK for the price after a full round; the code agrees both times; on the untouched budget app it gives up with real Orca, and says why
- [x] **2.6** Lights-off map · difficulty 3 · the real budget screen: 90 parts lit, 64 dark, the same as a list of all stops made by hand; a map that disagrees with its own walk is not drawn

## P3 Hands and bench
- [x] **3.1** Bench · difficulty 3 · the budget app went to another version and back in 7.6 s, every changed file proven fresh
- [x] **3.2** Tirion runner · difficulty 4 · kill -9 on our driver after 2 of 6 files: the next start stopped the leftover Tirion, went on in the same session, wrote the other 4, none twice
- [x] **3.3** Stop hook and fence · difficulty 3 · real Tirion: a label alone was refused by the Stop hook with what was heard; push, package.json and a move out of the folder were refused by the fence

## P4 Checks and gate
- [x] **4.1** Heard, saved, variation, red without · difficulty 4 · a real fix by Tirion passed all four in 13.4 s; label only, no name and one-row fixes refused, each by the expected check
- [x] **4.2** Looks same, own tests, dodges · difficulty 3 · a 1 px shift is found and named; a server that still sends old code never passes; a renamed test is not a new test
- [x] **4.3** GitHub · difficulty 3 · against a fake GitHub that counts writes: every step done twice gives one branch, one pull request, one merge, also when the answer is lost
- [x] **4.4** SonarQube and its words · difficulty 3 · against the live server: the commit that passed is passed, an older commit of the same pull request is refused as not ours

### Gates 1 to 4
- **Gate 1**, log and demo app: every edited, deleted or swapped line of a real log is found and named; a mouse finishes all four demo jobs.
- **Gate 2**, the real budget app: the Gift job is a dead end by sweep and by real Orca; the repaired version is finished by both; three of three good jobs are found fine.
- **Gate 3**, Tirion behind the hooks: refused after a label only, let go when the job worked; killed in the middle, the same command finished once.
- **Gate 4**, the checks: label-only, action-only, one-row and renamed-copy fixes refused; the real fix passes; an old commit's pass is not accepted.

## P5 The night
- [x] **5.1** Durable steps · difficulty 5 · a real process killed inside a step and started again five times: finished steps come from disk, one not marked safe to repeat is refused ([#38](https://github.com/Abhishek222983101/noctule/pull/38))
- [x] **5.2** Verdict and crew ledger · difficulty 3 · six of seven checks is never a pass; an edited line in the verdict ledger is named; open work is still there for a second process ([#35](https://github.com/Abhishek222983101/noctule/pull/35))
- [ ] **5.3** Night driver · difficulty 5
- [x] **5.4** Command line and doctor · difficulty 2 · every command answers `--help`; the doctor calls each model once and names the fix for what is missing. SonarQube refused it first, for a sort that differs between machines ([#39](https://github.com/Abhishek222983101/noctule/pull/39))
- [ ] **5.5** Kill and never-a-pass tests · difficulty 5
- [x] **5.6** Clean-up lane · difficulty 4 · only issues in files a route runs through, at most four a night, gone from SonarQube's list or not counted ([#36](https://github.com/Abhishek222983101/noctule/pull/36))
- [x] **5.7** Scout (extra) · difficulty 3 · finds the mouse-only parts of the budget app in its code (16 in `View`, 6 in `Cell`); a card counts only after the Eye finished it once ([#42](https://github.com/Abhishek222983101/noctule/pull/42))

## P6 Real app
- [x] **6.1** 18 job cards · difficulty 3 · the Eye finished all 18 jobs and every variation in the real app with a real mouse ([#37](https://github.com/Abhishek222983101/noctule/pull/37))
- [x] **6.2** Reset the fork · difficulty 1 · trial pull request closed; the fork's `master` is the original's commit `0873122`
- [ ] **6.3** Rehearsal with one kill · difficulty 5
- [ ] **6.4** Reset and doctor · difficulty 1

## P7 Official night
- [ ] **7.1** Freeze · difficulty 1
- [ ] **7.2** Start · difficulty 2
- [ ] **7.3** Watch, hands off, 6 h · difficulty 2
- [ ] **7.4** Close and verify · difficulty 2

## P8 Report
- [ ] **8.1** Report builder · difficulty 3
- [ ] **8.2** Report page · difficulty 3
- [ ] **8.3** Spoken bulletin · difficulty 2
- [ ] **8.4** Dead ends inside SonarQube · difficulty 3
- [ ] **8.5** Answer key score · difficulty 2

## P9 By day
- [ ] **9.1** Tirion plugin · difficulty 3
- [ ] **9.2** Judge demo · difficulty 3
- [ ] **9.3** `break` (extra) · difficulty 2

## P10 Site
- [ ] **10.1** Sections and tokens · difficulty 3
- [ ] **10.2** Building, sky, windows · difficulty 5
- [ ] **10.3** Try-it table and player · difficulty 3
- [ ] **10.4** Fuse box · difficulty 3
- [ ] **10.5** Rooms and Nox · difficulty 4
- [ ] **10.6** Keyboard, phone, no-3D checks · difficulty 3
- [ ] **10.7** Noctule on its own site · difficulty 2

## P11 Second night
- [ ] **11.1** Replay without a model · difficulty 3
- [ ] **11.2** Run it · difficulty 1
- [ ] **11.3** Notice a removed fix · difficulty 2

## P12 Hand-in
- [ ] **12.1** Real data and proofs everywhere · difficulty 2
- [ ] **12.2** Final readme · difficulty 2
- [ ] **12.3** Video, 3:00 at most · difficulty 3
- [ ] **12.4** Fresh clone test · difficulty 3
- [ ] **12.5** Posts and forms (owner) · difficulty 1

## Log
| When (IST) | What |
|---|---|
| 23 Dec, 04:20 | Documents written. Trials done: Orca, Stop hook, fence, SonarQube refusal and pass, Omega resume and journal, Tirion kill, same starting data |
