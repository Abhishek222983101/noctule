# Borrowed parts
> Which published parts stand on the two pages, who made them, and what we changed. Three lists: code that is on the page, parts that only gave an idea, and parts we looked at and left out.

## On the page, as code
Each was taken from its author's published source and fitted: our colours and type, works by keyboard, quiet with reduced motion. The file names its author at the top.

### Story page (`site/src/parts/`)
| Part | Author and source | Where | Changed |
|---|---|---|---|
| Pull Lamp | [aqualang89](https://21st.dev/@aqualang89/components/pull-lamp), Ship Notes, MIT | 23:00, the light cord | Kept the cord physics and the metal; the lamp is the street lamp in the picture |
| Scroll word reveal | [motiondotdev](https://21st.dev/@motiondotdev/components/motion-scroll-word-reveal) | 23:12 | One sentence, read out whole to a screen reader |
| Path that follows scroll | Skiper 19, Gurvinder Singh · [skiper-ui.com](https://skiper-ui.com) | 23:12, the way of the Tab key | Colour, width, place |
| Keyboard UI | [satoriui](https://21st.dev/@satoriui/components/keyboard) | 23:30 | Goes down with your own keys |
| Waveform player | [xevrion](https://21st.dev/@xevrion/components/xevrion-waveform-player), MIT | 00:00 | One bar for each line Orca said |
| Waveform player and Read Along Text | [xevrion](https://21st.dev/@xevrion/components/xevrion-waveform-player), MIT, and 21st.dev 44846 | Morning report | The handover read out: the line being said lights up |
| Rubber stamp | [xevrion](https://21st.dev/@xevrion/components/xevrion-rubber-stamp), Yash Bavadiya, MIT | 02:40 | Stamps by scroll, with our two answers |
| Hold to Confirm | [ddoemonn](https://21st.dev/@ddoemonn/components/hold-to-confirm) | 03:00, the switch | The hold drives a breaker |
| Team Fan | [vovalopuh13](https://21st.dev/@vovalopuh13/components/cd-team-fan) | Nobody marks their own work | What each may and may not do, in place of skill bars |
| Dot Matrix Clock | [dharunkumar290](https://21st.dev/@dharunkumar290/components/dot-clock) | Clock in the bar | Only its dot font |
| Morphing Scroll Navbar | [laziekiki](https://21st.dev/@laziekiki/components/morphing-scroll-navbar) | The bar | One capsule, three widths |
| Giant Wordmark Footer | [dhxwhy](https://21st.dev/@dhxwhy/components/wordmark-reveal-footer) | Footer | Columns and letters only |
| Sonar Grid | [n1m4mz](https://21st.dev/@n1m4mz/components/sonar-grid) | Footer | Colour, slower |

### Morning report (`site/src/report/parts/`)
| Part | Author and source | Where | Changed |
|---|---|---|---|
| Agent Roster | [vamsiy78](https://21st.dev/@vamsiy78/components/agent-roster) | The crew | Says what each did; choosing one lists the jobs |
| Table 05 | [ephraimduncan](https://21st.dev/@ephraimduncan/components/table-05) | All jobs | No pages, no tick boxes, prints |
| Image Compare | [aadixc0de](https://21st.dev/@aadixc0de/components/image-compare) | Before and after | Side by side on paper |
| Diff Viewer | [aadixc0de](https://21st.dev/@aadixc0de/components/diff-viewer) | What Tirion changed | No accept or reject: SonarQube decides |
| Contribution Skyline | [support_596fe4b8](https://21st.dev/@support_596fe4b8/components/contribution-skyline) | The night in one picture | One row for each of the crew |
| Torch Reveal | rmahammad, [Motiq](https://motiq.dev/components/torch-reveal), MIT | Lights-off map | Two buttons do the same without a mouse |

Where no licence is shown at the source, the author and the link are given here and in the file.

## Only the idea
| Part | What it gave us |
|---|---|
| Skiper 40, links · Skiper 25, sound switch | The line that redraws under a link; the bars of the sound switch |
| [Read Along Text](https://21st.dev/@dhxwhy/components/read-along-text) · [Transcript](https://21st.dev/@aadixc0de/components/transcript) | Current line large, whole list one click away |
| [Terminal](https://21st.dev/@aadixc0de/components/terminal) | The frame around the log |
| [Build Pipeline](https://21st.dev/@ibrandify/components/build-pipeline) | Checks that fill in one by one |
| [Accordion](https://21st.dev/@boardui/components/accordion) | The questions. Ours is the browser's own `details`, so it works without JavaScript |
| [Scroll timeline](https://21st.dev/@ibrandify/components/scroll-timeline) | The hours at the side |
| [Aperture scroll hero](https://21st.dev/@deliverwebsite/components/aperture-scroll-hero) | 06:40: a small window between two words that opens onto the desk |
| [Animated Beam](https://21st.dev/@vamsiy78/components/animated-beam), after Magic UI | 04:30: work moving along a wire between the desks, round Omega |
| [Lantern Hero](https://21st.dev/@nikhiljainsam/components/lantern-hero) | The lamp that shows the house |

## Looked at and left out
[Story scroll](https://21st.dev/@boudjadjasamira/components/story-scroll) tips whole sections over, [Sticky stack](https://21st.dev/@xevrion/components/xevrion-sticky-stack) and [Scroll horizontal](https://21st.dev/@motiondotdev/components/motion-scroll-horizontal) do what the crew already does. [Prestige stacking cards](https://21st.dev/@vora-aryan/components/prestige-stacking-cards) showed our mistakes until 23 December: five screens of scrolling for five sentences. A second effect for the same job makes a page harder to read, not better.

## Libraries
Three.js (the street, which is filmed once and shown as film; live with `?3d`), Motion (movement), Lucide (icons), Tailwind CSS (borrowed parts). All MIT or ISC. The picture is loaded after the words, and the page is complete without it.

## Type and pictures
Familjen Grotesk, Hanken Grotesk and Commit Mono: SIL Open Font Licence. The house, the seven bats and the rooms are drawn by code in this repository. The seven portraits on the cards are photographs of that scene. No picture or model was bought or generated.
