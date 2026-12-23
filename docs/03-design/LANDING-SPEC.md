# Landing page: scroll through one night
> `/` on the site. You start at 23:00 in the dark and scroll to 07:00. One building stands there the whole time. It is not decoration: **each window is a real control on Actual's screens**, taken from the lights-off map. Lit means a keyboard can reach it.

## Why this and not a normal page
A normal page would say "we make dead ends reachable". Here you see a dark building, you find out why it is dark, and you watch it light up in the order the crew really fixed it. A visitor who reads nothing still gets it.

## The building
| | |
|---|---|
| Data | `runs/<night>/map/before.json` and `after.json`: screen, component, reached or not |
| Floors | One per screen: Budget, Payees, Tags, Rules, Accounts, Reports |
| Windows | One per control, grouped in bays by component. A cause is a bay, so one fix lights a bay |
| Drawn with | One instanced mesh. About 1,000 windows, one draw call |
| Front | Open like a doll's house on the ground floor: seven small rooms, one per crew member |
| Around it | Sky dome that changes with the hour, a street, one lamp post, a fuse box |
| Nox | Folded paper bat, about 40 triangles, flies on a path tied to scroll |

## Paper
Everything in the picture is cut from paper, and every sheet is drawn by code in `site/src/night/paper.ts`: fibres, folds, brick, wallpaper, floorboards, wet stones, the moon. No picture file is loaded.

| Detail | Why it is there |
|---|---|
| Frame, sill and rain marks on each window | One window is one control. Up close it has to be a thing, not a pixel |
| Curtains, blinds, a plant | So a lit front is a house and not a chart. They never change what is lit |
| Light on the wall and in the wet street | It comes only from lit windows and the lamp. No other source |
| Rows of roofs behind | All dark: nobody measured them |
| Rings of sound at midnight | The bat listens to one dark window |
| The folded note, the seven stamps, the gate | They act out 02:00 to 02:40 as you scroll, forwards and back |
| Moon down, sun up | The hour, without reading the clock |

## The hours
The clock in the top bar shows the hour of the section you are in.

| Hour | Section | What you see | What you do | Built from |
|---|---|---|---|---|
| **23:00** | **Lights off** | Headline: "Turn the lights off and see what is left of your app." The lamp goes out as you scroll; most windows go dark with it | Pull the lamp cord, or scroll | Lantern Hero, Pull Lamp |
| **23:30** | **You try** | A small real budget table. "Set Gift to 100. No mouse." Your Tab presses are counted. What you would hear appears as text | Use your own keyboard. A button "Show me why not" for touch | Keyboard UI, Read Along Text |
| **00:00** | **Listen** | The camera comes close to one dark window. The recording plays: what the Ear heard | Play, pause, read along | Waveform player, Transcript |
| **01:00** | **The night shift** | The ground floor. Seven rooms, each with one missing sense drawn in: the Ear's room has no window | Move from room to room | Team Fan |
| **02:00** | **One job, seven checks** | A folded note goes from room to room. Each check stamps it | Step through with arrows | Build Pipeline, Image Compare |
| **02:40** | **Refused** | The gate closes. SonarQube's real words: 17.1% copied, limit 3%. Then the second try, 1.2%, and it opens | Open the pull request | Rubber stamp, Diff viewer |
| **03:00** | **Pull the plug** | The fuse box. Hold the button: everything goes black, only the log on disk still glows. Let go: it carries on from the same line | Hold to cut the power | Hold-to-confirm, Terminal |
| **04:30** | **Both sides** | Two lists: what only SonarQube saw, what only the Ear heard | Switch between them | Data Table |
| **06:00** | **Lights on** | Windows come on in recorded order. A line of text names each job as its bay lights | Drag along the night | Scroll timeline, Contribution Skyline |
| **07:00** | **Morning** | Paper-coloured page. The report folds out | Read it, or listen | Report page |
| after | **What we got wrong** | Plain list | | |
| after | **Run it tonight** | Three commands, questions and answers, big wordmark | Copy | Accordion, Giant Wordmark |

If the real number is small, the building stays partly dark at 07:00. **We never light a window that wasn't opened.** A half-dark building with an honest caption is better than a full one that lies.

## Before the night has run
The page builds with trial data and a visible line: "Trial data. The real night isn’t over yet."

## Scroll
Native scrolling. No library that takes it over. Sections are normal HTML in order; the 3D picture is one fixed layer behind them that reads the scroll position. Turn 3D off and nothing is lost but the picture.

## For people who can't see it, or can't move a mouse
- The 3D layer is hidden from screen readers. Each section says the same thing in text.
- "Skip to the report" is the first Tab stop.
- Hold-to-cut also works with Space, and a plain "Cut the power" button.
- Section 23:30 never traps focus. Escape leaves it.
- No text inside pictures.

- The hours at the side are ordinary links. On a phone they become one line under the bar.
- With reduced motion nothing moves, slides or blinks.

## Speed
| Budget | |
|---|---|
| First text on screen | under 1.5 s on a mid phone |
| JavaScript before 3D | under 130 KB compressed |
| 3D | loaded after first paint, under 250 KB, no model over 150 KB |
| Frames | 60 on the build laptop, 30 on a mid phone. Below 30 the still picture takes over |
| Pixel ratio | at most 2 |

## Files
```
site/src/
  tokens.css  main.tsx
  data/          built from runs/, never edited
  night/         Sky, Building, Rooms, Nox, FuseBox, useHour
  sections/      one file per row above
  report/        the morning report
  try/           the budget table, before and after
  ui/            21st.dev and Skiper parts, re-tokened
```

## If time is short
1. All sections in HTML with still pictures. 2. The building, sky and lights. 3. Fuse box. 4. Rooms. 5. Nox.
Each step is a page we could hand in.
