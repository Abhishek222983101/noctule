# Design system
> One look for the site, the report, the video and the README pictures. Tokens live in `site/src/tokens.css`. No colour or size is written anywhere else.

## The idea
**A lit window means a keyboard can get there.** That is the whole language. Light is never decoration: if something glows, it is reachable. If it is dark, it isn't. The night gets lighter only because something was fixed.

The look is a city late at night: green-black sky, one brick house, one yellow lamp. The seven of the crew are bats with fur, weight and a job; what each one lacks is drawn on it. They say one short line each, always as text.

## Colour
| Token | Value | For |
|---|---|---|
| `--night` / `--night-deep` | `#15211D` / `#0A110F` | Sky, page, log windows. Green-black, never blue |
| `--wall` | `#4B372E` | Brick |
| `--lamp` | `#F3C969` | Reachable, and the one main action on night |
| `--copper` / `--copper-dark` / `--copper-lit` | `#B8643A` / `#7D3F22` / `#E6A883` | Fur; notes on paper; names on night |
| `--dawn` | `#E2B199` | Sky from 05:30 |
| `--paper` / `--sheet` | `#E4E7E0` / `#F8F8F3` | Morning side: fog and paper |
| `--ink` / `--ink-soft` | `#151C19` / `#46514C` | Text on paper |
| `--moon` / `--moon-soft` | `#EEECE2` / `#B0BAB1` | Text on night |
| `--refuse-*`, `--pass-*` | one for night, one for paper | Always with the word |

Every text pair is at least 4.5:1. State is never shown by colour alone.

## Type
| Use | Face |
|---|---|
| Headlines, big numbers | **Familjen Grotesk** 500, tight |
| Text | **Hanken Grotesk** 400 and 600, 17 px and up |
| Log, code | **Commit Mono** |

Headlines `clamp(2.25rem, 4.4vw, 4.25rem)`, the first one up to 5.75rem. No line longer than 66 characters. No all-capitals labels.

## Shape and space
Radius follows size: 6 to 8 px on keys and small buttons, 10 to 16 px on cards and windows. The house has square corners. Distances: 4, 8, 16, 24, 48, 64, 96, 160.

## Motion
| Rule | Value |
|---|---|
| Things you cause | 160 ms, one easing everywhere: `cubic-bezier(0.22, 1, 0.36, 1)` |
| Light turning on | 420 ms, one window at a time, in the order the keyboard reached them |
| Camera | Follows scroll directly. Never takes the scroll over |
| Reduced motion | No camera moves, no flicker. Each section is a still picture |

## Sound
Off until someone turns it on. A switch in the top bar, and the key M. What plays: the spoken phrases, a soft key press, a lamp click. Every sound also has its words on screen.

## Words on the page
Say what happened. Short. No "revolutionary", no "seamless", no exclamation marks. Numbers come from `report.json`, never typed by hand. Button names say what they do: "Try it without a mouse", "Hold to cut the power", "Read the report".

## Do not
Glass panels, purple gradients, glowing borders, bento grids of features, three equal cards in a row, fake terminals typing nonsense, emoji as icons, stock 3D blobs, a counter that counts up for no reason.

## Checked before anything ships
- Whole site by keyboard only, then with Orca
- 360, 768, 1440 px wide
- With 3D off, with motion off, with sound off
- Noctule on its own site: no dead ends
