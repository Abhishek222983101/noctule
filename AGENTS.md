# Noctule: start here
A night crew of AI agents that finds jobs in a web app nobody can finish without a mouse, has Tirion fix the code, proves each fix with seven checks, and merges only what SonarQube passes. Omega runs it.

**Where are we?** [docs/04-build/CURRENT-STATE.md](docs/04-build/CURRENT-STATE.md) is the live checklist, with proof.

## Where to go
| You want to | Open | Then |
|---|---|---|
| Judge it | [docs/05-judges/CONTEXT.md](docs/05-judges/CONTEXT.md) | what it points to |
| Understand it | [CONTEXT.md](CONTEXT.md), one screen | [SYSTEM-ARCHITECTURE](docs/02-architecture/SYSTEM-ARCHITECTURE.md) |
| See how Tirion, Omega and SonarQube are used | [docs/01-product/SPONSOR-MATRIX.md](docs/01-product/SPONSOR-MATRIX.md) | the file named in the row |
| Build or change a part | [docs/04-build/CONTEXT.md](docs/04-build/CONTEXT.md) | it lists the exact files for each phase |
| Work on a page or its words | [docs/03-design/CONTEXT.md](docs/03-design/CONTEXT.md) | |
| Look up a name, state or limit | [docs/_shared/CANON.md](docs/_shared/CANON.md) | it wins over every other file |
| Know what is not allowed | [docs/_shared/HOUSE-RULES.md](docs/_shared/HOUSE-RULES.md) | read before any change |

## Layout
| Folder | Holds |
|---|---|
| `docs/` | Numbered in reading order. Each folder says what it is for in its `CONTEXT.md` |
| `docs/_shared/` · `docs/_templates/` | Names and rules that hold everywhere · blank sheets to copy |
| `_tools/` | Scripts that check this repository |
| `src/` · `tests/` | The tool and its tests |
| `site/` | The story page |

## Commands
`npm run check` types and lint · `npm test` tests with coverage · `python3 -I _tools/links.py` every link and input path in the docs

Load only what your row names. No step needs the whole repository.
