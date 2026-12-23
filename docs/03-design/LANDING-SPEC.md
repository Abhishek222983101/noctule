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
| The seven | Bats with fur, springs in ears and wings, one missing sense drawn on each. The one in front breathes, looks and acts |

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
One job's night, from stuck to opened. The clock in the bar shows the hour of the place you are in. One thought for each screen, few words.

| Hour | Section | What you see | What you do |
|---|---|---|---|
| **23:00** | **Take away the mouse** | The house, all lit. The lamp goes out and 454 windows go dark; the counter runs from 761 to 307 | Pull the cord, or scroll |
| **23:12** | The problem | One sentence lights up word by word; the way of the Tab key winds behind it and arrives nowhere | |
| **23:30** | **Set Gift to 100. No mouse.** | Four rows of the real screen and a keyboard that follows your keys | Use your own keyboard, then switch to the repaired version |
| **00:00** | **Nobody sees it. So we listen.** | The Ear, close up. What Orca really said, line by line | Play, pause, step, read it all |
| **01:00** | **Seven on shift** | The camera goes from bat to bat. The one in front moves and says its line | Scroll, or choose a name |
| **02:00** | **"Done" is not a word you can say** | Seven questions tick off as you scroll | |
| **02:40** | **It worked. SonarQube still said no.** | 17.1% against a limit of 3%, a stamp; 1.2%, another stamp | Open the pull request |
| **03:00** | **Pull the plug** | Hold the switch: the whole house goes black. Let go: the real log carries on | Hold, or press and hold Space |
| **04:30** | **One reads the code, one listens** | How a repair travels between Omega, the Ear, Tirion, the Referee and SonarQube | |
| **06:00** | **Lights on** | Only windows that were opened | |
| **06:40** | And then it's morning | A window in the sentence opens until it is the whole screen | |
| **07:00** | **The report is on the table** | A sheet with the jobs and how each ended | Read the report |
| after | **What we got wrong** | Five cards, each over the last: then and now | |
| after | **Nobody marks their own work** | The seven as a hand of cards | Turn one: what it may do, what it can never touch |
| after | **Run it tonight** | Four commands, four questions | Copy |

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
  tokens.css     colours, type, distances
  data/          built from runs/, never edited
  story/         the page, its words and its script
  parts/         borrowed parts, fitted (COMPONENTS.md)
  night/         the 3D picture
  report/        the morning report and its parts
```
