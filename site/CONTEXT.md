# site: the story page and the morning report
The pages a person reads. No runtime dependency: React only writes the HTML while building.

| Input | Output |
|---|---|
| `data/report.json`, made by `noctule report` | `/morning/`, plain HTML |
| `public/nights/<night>/` pictures of that night | the before and after pictures |

- `npm run dev`, `npm run check`, `npm run build` (inside this folder, after `npm ci`).
- Every number comes from `report.json`. A missing one reads "not measured".
- Colours, type and spacing live in `src/tokens.css` ([DESIGN-SYSTEM](../docs/03-design/DESIGN-SYSTEM.md)).
- Works without JavaScript, by keyboard, at 360 px, and on paper.
