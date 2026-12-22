# We questioned ourselves first
> Hard questions about this design, with our answers. Where the answer changed the design, it says so.

## Is it real?
**Isn't this just an accessibility checker?** Checkers read code or the page and compare with rules. We try to finish a job. On our first job they found other things and missed this one.

**Isn't it just Playwright with Tab?** That is our first witness. It can't tell you what was spoken or find another way round. That is why there are two.

**Do blind people really Tab through everything?** Mostly not. They use headings, tables and lists. So a dead end here is a keyboard fact plus what Orca said, and we don't claim more. One expert Orca command does open Actual's budget box. We say so.

**Why not ask a model to look at the page?** Because then a model marks a model's work.

## Can it be fooled?
**Tirion adds a label but no action.** Enter does nothing. `heard` fails.
**Tirion adds an action but no label.** The row's name isn't spoken. `heard` fails.
**Tirion hard-codes the one row.** `variation` fails.
**Tirion hides the control from the listener.** Dodge list.
**Tirion edits the test.** Fence and dodge list.
**The job worked all along.** `red_without` fails, and the change is thrown away.
**Tirion renames things to please SonarQube.** It did, in our trial. *Changed the design:* dodge list.

## Will it survive the night?
**Power cut in the middle of an edit.** Tried with a real kill. Tirion carried on in the same session.
**Only our program dies, Tirion lives.** Happened by accident. *Changed the design:* orphans are found and stopped.
**The app shows different numbers each time.** It does. *Changed the design:* every run starts from a copy of one saved profile.
**Another program changes the network.** Happened: pages failed to load when a container restarted. *Changed the design:* bench faults are retried and never count against the app.
**SonarQube is slow.** We wait ten minutes, then `unclear`. Never "probably fine".
**The model runs out.** Second model, and waiting is logged as waiting.

## Is it useful?
**Would a maintainer want 14 pull requests from a robot?** No. So nothing is sent. They get a list, and a person picks one.
**What about the second night?** Known routes are replayed with no model. That is the part a team keeps.
**Does it work on other apps?** It needs a page address, a few job cards and a way to start the app. Finding which component made a control needs React in development mode. On other apps that part is empty and Tirion has to search.
**What does it cost?** About 9 cents of model time for the first fix, both turns.

## Is it safe?
**Can a page trick the Ear?** It can only press keys in a throwaway browser. Its word is never proof.
**Can the crew change the gate?** No. We also read the conditions back at the start of each night and compare.
**Who merges?** The crew, into our own fork, after seven checks. Into anyone else's project: only a person.

## What we still don't know
See [OPEN-QUESTIONS.md](../04-build/OPEN-QUESTIONS.md) and [LIMITS.md](../05-judges/LIMITS.md).
