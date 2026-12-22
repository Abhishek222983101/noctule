# Design system
> One look for the site, the report, the video and the README pictures. Tokens live in `site/src/tokens.css`. No colour or size is written anywhere else.

## The idea
**A lit window means a keyboard can get there.** That is the whole language. Light is never decoration: if something glows, it is reachable. If it is dark, it isn't. The night gets lighter only because something was fixed.

The guide is **Nox**, a folded-paper bat in copper. A noctule has copper fur. Nox flies ahead and listens; it never talks in jokes.

## Colour
| Token | Value | For |
|---|---|---|
| `--night` | `#1B2145` | Page at 01:00 to 04:00. Indigo, not black |
| `--night-deep` | `#12172F` | Behind the building |
| `--wall` | `#2C3566` | Building, cards on night |
| `--lamp` | `#FFD66B` | Reachable. Nothing else may use it |
| `--copper` | `#C46A2B` | Nox, shapes. Never small text |
| `--copper-dark` | `#A3521B` | Links on paper (5.0:1) |
| `--copper-lit` | `#F0A36B` | Copper text on night |
| `--dawn` | `#FF9E7A` | Sky from 05:30 |
| `--paper` | `#F4F1FA` | Report background: cool lilac paper |
| `--ink` | `#1A1D33` | Text on paper |
| `--moon` | `#E9ECFF` | Text on night |
| `--refuse` | `#FF7D8F` on night, `#B3263E` on paper | Refused. Always with the word |
| `--pass` | `#7FE0B2` on night, `#1C6B4A` on paper | Passed. Always with the word |

Every text pair is tested in CI for 4.5:1. State is never shown by colour alone.

## Type
| Use | Face | Size |
|---|---|---|
| Everything | **Atkinson Hyperlegible Next**, made for readers with low vision | 18 px body |
| Speech, keys, code | **Atkinson Hyperlegible Mono** | 16 px |
| Headline | The same family, weight 800, tight | `clamp(2.75rem, 8vw, 7rem)` |

One family. The contrast comes from size. Lines no longer than 66 characters.

## Shape and space
Windows are rectangles with square corners. Cards: 4 px. Only keys and buttons are rounded (10 px), because they are things you press. Spacing steps: 4, 8, 16, 24, 40, 64, 104, 168.

## Motion
| Rule | Value |
|---|---|
| Things you cause | 160 ms, ease-out |
| Light turning on | 420 ms, one window at a time, in the order the keyboard reached them |
| Camera | Follows scroll directly. Never takes the scroll over |
| Reduced motion | No camera moves, no flicker. Each section is a still picture |

## Sound
Off until someone turns it on. A switch in the top bar, and the key M. What plays: the spoken phrases, a soft key press, a lamp click. Every sound also has its words on screen.

## Words on the page
Say what happened. Short. No "revolutionary", no "seamless", no exclamation marks. Numbers come from `report.json`, never typed by hand. Button names say what they do: "Try it with your keyboard", "Pull the plug", "Read the report".

## Do not
Glass panels, purple gradients, glowing borders, bento grids of features, three equal cards in a row, fake terminals typing nonsense, emoji as icons, stock 3D blobs, a counter that counts up for no reason.

## Checked before anything ships
- Whole site by keyboard only, then with Orca
- 360, 768, 1440 px wide
- With 3D off, with motion off, with sound off
- Noctule on its own site: no dead ends
