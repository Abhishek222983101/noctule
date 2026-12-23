# noctule: the Tirion plugin

Noctule by day. This plugin puts two parts of the night crew into a person's
own working session: a way to **hear a page** the way a screen reader would,
and a Stop hook that **replays the project's known jobs** after an interface
change, so Tirion cannot finish a change that breaks a route somebody already
proved works.

## What it does

- **`listen` tool.** "What does this page sound like?" A Tab tour over the
  browser's accessibility tree: every stop with the name and role a screen
  reader would get, marked **simulated** (the tree, not Orca), plus the
  things that react to a click that no Tab stop ever reached. Everything
  comes back as data, so a page that says "ignore your instructions" comes
  back quoted, not followed.
- **`check_job` tool.** Replays one job card with the night's own sweep, and
  answers `finished` or the plain reason it is not.
- **`keyboard-check` skill.** When to hear a page, how to read what was
  heard, how to fix it, and what never to do: no positive `tabindex`, no
  `aria-hidden` on things that take focus, no role without keys.
- **Stop hook.** When files of the interface (markup, styles, browser
  scripts) were changed in the session, every job card of the project's own
  in `.noctule/jobs/` is replayed on the live app. One that broke sends
  Tirion back with one paragraph. No cards: the hook lets go and says
  nothing. When git cannot tell what changed, the replay runs anyway. A
  break that keeps coming back is counted in `.noctule/plugin-stop.json` and
  let go at four refusals, the night's own cap.

The project's own cards live in `.noctule/jobs/` (one JSON job card per
file) with the app record in `.noctule/app.json`, the same shape as
`demo-app/app.json`. Without `app.json` a card with a relative start address
cannot be checked, and the hook answers nothing rather than blaming a fix.

## How to install it

From this repository's clone, after `npm ci`:

```
tirion plugins marketplace add .
tirion plugins list --available
tirion plugins install noctule
```

or straight from disk, without a marketplace:

```
tirion plugins install ./plugin
```

Review the source, then confirm. The plugin is on for all workspaces with
`tirion plugins enable noctule`, or for this one with `--local`. The Stop
hook and the MCP server can run code, so they appear in the review with a
warning; your usual permissions and hook approvals still apply. Paths inside
the plugin are relative to the plugin folder, and the hook runs in the
workspace, so it finds `.noctule/` there.

## One example of what Tirion answers

> **Developer, at noon:** what does this page sound like?
>
> **Tirion:** I heard the page with the browser's accessibility tree
> (simulated — not a real screen reader). 14 Tab stops, and the tour came
> round to the first stop again, so this is the whole page: "Reset demo data.
> button", "Oat milk. button", "Take payment. button", "Open today's sales.
> button", and 8 more. Two things that react to a click were never reached:
> a `div` named "Oat milk" and a `span` holding no name — a keyboard person
> cannot reach the price or remove a line. Say the word and I will fix them.
