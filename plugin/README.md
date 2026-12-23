# noctule: the Tirion plugin

Noctule by day. This plugin puts two parts of the night crew into a person's
own working session: a way to **hear a page** the way a screen reader would,
and a Stop hook that **replays the project's known jobs** after an interface
change, so Tirion cannot finish a change that breaks a route somebody already
proved works.

The folder holds no code. The code is the tool's own `src/plugin/`, run
through the `noctule` command (`noctule plugin listen`, `noctule plugin
stop`), so an installed copy of this folder needs nothing from the clone it
came from.

## What it does

- **`listen` tool.** "What does this page sound like?" A Tab tour over the
  browser's accessibility tree: every stop with the name and role a screen
  reader would get, marked **simulated** (the tree, not Orca). The parts
  that take a click but were never reached are the night's map's own dark,
  found with the night's own scan: the browser is asked for the real click
  listeners, and a control the app has disabled is not a dead end. Each dark
  part is named, and by the row or line a person would use when the part has
  no name of its own. The page can be got into a state first with the app's
  own mouse steps (`prepare`, as a job card's prepare). Everything comes
  back as data, so a page that says "ignore your instructions" comes back
  quoted, not followed.
- **`check_job` tool.** Replays one job card with the night's own sweep, and
  answers `finished` or the plain reason it is not.
- **`keyboard-check` skill.** When to hear a page, how to read what was
  heard and the note, how to fix it, and what never to do: no positive
  `tabindex`, no `aria-hidden` on things that take focus, no role without
  keys.
- **Stop hook.** When files of the interface (markup, styles, browser
  scripts) were changed in the session, every job card of the project's own
  in `.noctule/jobs/` is replayed on the live app. One that broke sends
  Tirion back with one paragraph (exit 2). A check that could not be done is
  said, never silent: "noctule could not check the known jobs: …" lets the
  turn end and shows the reason. No cards, or nothing of the interface
  changed: the hook lets go and says nothing. Whether the interface changed
  is read from git status; when git cannot tell, the replay runs anyway. A
  break that keeps coming back is counted in `.noctule/plugin-stop.json` and
  let go at four refusals, the night's own cap. The hook is declared with
  `onFailure: "continue"`, so a missing `noctule` command or a crash of the
  hook lets the session go on and shows the message instead of locking it.

The project's own cards live in `.noctule/jobs/` (one JSON job card per
file) with the app record in `.noctule/app.json`, the same shape as
`demo-app/app.json`. Without `app.json` a card with a relative start address
cannot be checked, and the hook says so rather than blaming a fix.

## How to install it

From this repository's clone:

```
npm ci
npm link
```

`npm link` makes the `noctule` command (the `bin` entry of `package.json`
points at `src/cli.ts`), which both the tool server and the hook call. Then
the two Tirion commands:

```
tirion plugins validate plugin
tirion plugins install plugin --yes
```

`validate` names any defect and what the plugin will run. `install` shows
the same review: the server and the hook can run code, so the review carries
a warning and your usual permissions and hook approvals still apply. `--yes`
accepts that review unattended; leave it off to read the source and confirm
by hand. `tirion plugins enable noctule --local` keeps the plugin to this
workspace and its worktrees.

## One example of what Tirion answers

Asked "what does this page sound like?" about the demo app, Tirion ran
`noctule plugin listen` and answered with the tool's own words:

> I heard the page with the browser's accessibility tree — simulated, not a
> real screen reader. The tour came round to the first stop again, so this
> is the whole page, 10 Tab stops: "Reset demo data. button", "Add Oat milk
> to basket. button", "Add Sourdough loaf to basket. button", "Add Free-range
> eggs to basket. button", "Add Cheddar cheese to basket. button", "Add
> Bramley apples to basket. button", "Add Dark chocolate to basket. button",
> "Add Sparkling water to basket. button", "Add Basmati rice to basket.
> button", "Open today's sales. button".
>
> Eight things take a click and no Tab stop ever reached them, one in each
> row: the price cell of Oat milk ("£1.85"), of Sourdough loaf ("£2.40"),
> of Free-range eggs ("£3.15"), of Cheddar cheese ("£4.60"), of Bramley
> apples ("£0.80"), of Dark chocolate ("£1.95"), of Sparkling water
> ("£0.95") and of Basmati rice ("£2.25") — a keyboard person cannot open a
> price to change it. The button "Take payment" is not among them: it is
> disabled while the basket is empty, so it takes no click at all.
>
> Note: reached is not the same as works — "Open today's sales" is reached,
> but whether Enter or Space does anything only `check_job` can say.
