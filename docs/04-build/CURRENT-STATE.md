# Where we are
> **Read first, update last.** This is the live checklist. What each part must do: [BUILD-PLAN.md](BUILD-PLAN.md). Tick a line only when its "Done when" was seen, and write the proof next to it.
> Difficulty: 1 easy, 5 very hard.

**Now:** phases 0 to 9 are done. The second night (7.5) ran from 02:39 to 08:37 on 24 December: 7 dead ends, 3 repaired by Tirion and merged. The first night (7.3) stays as it was.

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

### Gates 1 to 5
- **Gate 1**, log and demo app: every edited, deleted or swapped line of a real log is found and named; a mouse finishes all four demo jobs.
- **Gate 2**, the real budget app: the Gift job is a dead end by sweep and by real Orca; the repaired version is finished by both; three of three good jobs are found fine.
- **Gate 3**, Tirion behind the hooks: refused after a label only, let go when the job worked; killed in the middle, the same command finished once.
- **Gate 4**, the checks: label-only, action-only, one-row and renamed-copy fixes refused; the real fix passes; an old commit's pass is not accepted.
- **Gate 5**, pull the plug: a night killed at 26 moments over 20 runs always ended with the same result, nothing done twice and a whole log.

## P5 The night
- [x] **5.1** Durable steps · difficulty 5 · a real process killed inside a step and started again five times: finished steps come from disk, one not marked safe to repeat is refused ([#38](https://github.com/Abhishek222983101/noctule/pull/38))
- [x] **5.2** Verdict and crew ledger · difficulty 3 · six of seven checks is never a pass; an edited line in the verdict ledger is named; open work is still there for a second process ([#35](https://github.com/Abhishek222983101/noctule/pull/35))
- [x] **5.3** Night driver · difficulty 5 · the whole crew walks a night on the till, and the real parts are wired behind the same driver: `noctule night` ([#46](https://github.com/Abhishek222983101/noctule/pull/46), [#51](https://github.com/Abhishek222983101/noctule/pull/51))
- [x] **5.4** Command line and doctor · difficulty 2 · every command answers `--help`; the doctor calls each model once and names the fix for what is missing. SonarQube refused it first, for a sort that differs between machines ([#39](https://github.com/Abhishek222983101/noctule/pull/39))
- [x] **5.5** Kill and never-a-pass tests · difficulty 5 · 20 of 20 nights ended well after 26 kills, one inside every kind of step and the rest at random moments; 0 things happened twice ([kills.json](../05-judges/evidence/kills.json))
- [x] **5.6** Clean-up lane · difficulty 4 · only issues in files a route runs through, at most four a night, gone from SonarQube's list or not counted ([#36](https://github.com/Abhishek222983101/noctule/pull/36))
- [x] **5.7** Scout (extra) · difficulty 3 · finds the mouse-only parts of the budget app in its code (16 in `View`, 6 in `Cell`); a card counts only after the Eye finished it once ([#42](https://github.com/Abhishek222983101/noctule/pull/42))

## P6 Real app
- [x] **6.1** 18 job cards · difficulty 3 · the Eye finished all 18 jobs and every variation in the real app with a real mouse ([#37](https://github.com/Abhishek222983101/noctule/pull/37))
- [x] **6.2** Reset the fork · difficulty 1 · trial pull request closed; the fork's `master` is the original's commit `0873122`
- [x] **6.3** Rehearsal with one kill · difficulty 5 · killed inside Tirion's fix and twice more, carried on by itself. Its repair then passed all seven checks and merged ([evidence](../05-judges/evidence/rehearsal/checks.json)). Ten faults of our own found and fixed, in [LIMITS](../05-judges/LIMITS.md)
- [x] **6.4** Reset and doctor · difficulty 1 · the app back on its untouched commit, doctor says ready

## P7 Official night
- [x] **7.1** Freeze · difficulty 1 · tag `night-2`, and `night-3` after one repair of our own at 18:27, in a folder nobody else works in. `night-1` was the first start
- [x] **7.2** Start · difficulty 2 · 23 Dec 15:34, 19 jobs, 6.2 hours. A first start at 14:57 was stopped by us after two jobs, for a fault in our listener ([#62](https://github.com/Abhishek222983101/noctule/pull/62))
- [x] **7.3** Watch, 6 h · difficulty 2 · 6 h 7 min from start to end, not hands off all the way: started again by hand at 18:12, after our film render filled the memory, and at 18:28, after a repair of one function. Both are in [LIMITS](../05-judges/LIMITS.md)
- [x] **7.4** Close and verify · difficulty 2 · 0 of 9 dead ends opened up; every number counted again from the log ([report](../../runs/2026-12-23-actual/REPORT.md))
- [x] **7.5** The night again, with the walk corrected and quicker models · difficulty 3 · [the plan](NIGHT-PLAN.md) · 3 of 7 dead ends opened up; every number counted again from the log ([report](../../runs/2026-12-24-actual/REPORT.md))

## P8 Report
- [x] **8.1** Report builder · difficulty 3 · every number comes from the night's folder, a missing one reads "not measured"; read against a real folder, which found three lines our own test night had hidden
- [x] **8.2** Report page · difficulty 3 · plain HTML, works without JavaScript, by keyboard and on a phone ([#52](https://github.com/Abhishek222983101/noctule/pull/52)). Shows trial data until the night has run
- [x] **8.3** Spoken bulletin · difficulty 2 · `noctule report` writes the text of the bulletin from the same numbers; the voice waits for the real night ([#50](https://github.com/Abhishek222983101/noctule/pull/50))
- [x] **8.4** Dead ends inside SonarQube · difficulty 3 · SonarQube's unchanged gate refused a pull request for our finding alone ([#53](https://github.com/Abhishek222983101/noctule/pull/53), never merged)
- [x] **8.5** Answer key score · difficulty 2 · three of three planted dead ends found, no false alarm; the map alone misses one, the walks alone can't speak for four ([score.json](../05-judges/evidence/score.json))

## P9 By day
- [x] **9.1** Tirion plugin · difficulty 3 · installed from GitHub into an empty Tirion home with two commands ([#47](https://github.com/Abhishek222983101/noctule/pull/47))
- [x] **9.2** Judge demo · difficulty 3 · a whole night with no key, killed twice, with the real Orca, and with a morning report at the end; the fixes in it are recorded
- [x] **9.3** `break` (extra) · difficulty 2 · finishes with the fix, stops without it, finishes again

## P10 Site
- [x] **10.1** Sections and tokens · difficulty 3 · every word is there without JavaScript, numbers made from the evidence by story-data.mjs, live
- [x] **10.2** Building, sky, windows · difficulty 5 · 761 windows, one per control of six real screens: 307 lit, 454 dark, as the map measured; 3D 140 KB, loaded after the words
- [x] **10.3** Try-it table and player · difficulty 3 · the small table has the real fault and the real repair; both tried by keyboard and by mouse; two real Orca recordings play at real speed
- [x] **10.4** Fuse box · difficulty 3 · hold by mouse or Space, or one plain press; the log in it is from a real cut
- [x] **10.5** Rooms and Nox · difficulty 4 · seven open rooms and Nox; nothing in them glows
- [x] **10.6** Keyboard, phone, no-3D checks · difficulty 3 · live site, four pages at 1440, 768 and 390 wide: no sideways scroll, no page error, every control met by Tab or, inside the little keyboard, by arrows (after the last cell of the table focus jumps to the way out; "Hear it" is one Shift+Tab back). Words stay without JavaScript, except the live log on the proof page, which says it needs it. Calm motion and blocked film files both show still pictures
- [x] **10.7** Noctule on its own site · difficulty 2 · 21 lit, 4 dark; the four are the example we left broken on purpose
- [x] **10.8** New look: one job's night in few words, real borrowed parts with credit, seven bats with a character, report with the result first · difficulty 4 · live; every control reached by keyboard at three widths, contrast at least 4.5:1, 51 to 61 pictures a second on the build laptop
- [x] **10.9** Same picture on every computer · difficulty 4 · the street is filmed from our own 3D scene and played back. Measured on the live site, headless, one laptop, at 1440 and 390 wide: on the Intel chip the film ran at 24 pictures a second at rest and 21 to 22 while scrolling; with the graphics chip off (software, SwiftShader) 24 and 22 to 25. It moved in every case, no still. Also new: one minute of what it is, a table to try with keyboard or mouse, and [five minutes for judges](https://noctule-night.vercel.app/judges/)

## P11 Second night
- [x] **11.1** Replay without a model · difficulty 3 · `noctule replay`; a test follows every file it loads, and none can reach a model
- [ ] **11.2** Run it · difficulty 1
- [x] **11.3** Notice a removed fix · difficulty 2 · one fix out on a scratch branch: that job is named with its last good commit, the others raise no alarm

## P12 Hand-in
- [x] **12.1** Real data and proofs everywhere · difficulty 2 · README, JUDGES and PROOFS: every file link exists, all 27 web links answered; night numbers agree with `noctule verify runs/2026-12-23-actual` and its report
- [x] **12.2** Final readme · difficulty 2 · strongest facts, live site, judges' tour and three lines to run it are at the top; a place is left for the video
- [x] **12.3** Video, 3:00 at most · difficulty 3 · 2 min 59 s, [on YouTube](https://www.youtube.com/watch?v=6SrNq2c3s_4)
- [x] **12.4** Fresh clone test · difficulty 3 · 23 Dec 18:00, the public repository at `af995f1` in an empty folder, no key: install 50 s, `demo --kill` 3 min 11 s, `break` 7 s, `score` 15 s, all as JUDGES.md says; nothing in the clone changed
- [ ] **12.5** Posts and forms (owner) · difficulty 1

## Log
| When (IST) | What |
|---|---|
| 23 Dec, 04:20 | Documents written. Trials done: Orca, Stop hook, fence, SonarQube refusal and pass, Omega resume and journal, Tirion kill, same starting data |
