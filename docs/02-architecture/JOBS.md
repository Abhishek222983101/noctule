# The jobs of the first night
> Actual Budget, desktop layout, demo data. Every job below is a **candidate**. It becomes a dead end only when the sweep and the Ear both say so (rule 2). Card format: [DATA-MODEL.md](DATA-MODEL.md).
> Paths are under `packages/desktop-client/src/components/`. Counts are how many controls of that kind stayed dark in our tour of the untouched app, 23 Dec.

## Expected dead ends
| # | Job id | What a person wants | Cause | Dark |
|---|---|---|---|---|
| 1 | `budget-set-amount` | Change the budgeted amount for Gift to 100 | `Cell` with `onExpose`, `table.tsx` | 13 |
| 2 | `payees-rename-payee` | Rename the payee Kroger to Kroger Market | the same `Cell` | 20 |
| 3 | `tags-describe-tag` | Change what the tag #clothing stands for | the same `Cell` | 17 |
| 4 | `payees-merge-two` | Merge the payee Publix into Kroger | `SelectCell`, `table.tsx`. A styled box with no role | 20 |
| 5 | `tags-delete-tag` | Delete the tag #dining-out | the same `SelectCell` | 17 |
| 6 | `payees-delete-payee` | Delete the payee Extra Watery | the same `SelectCell` | 20 |
| 7 | `payees-add-rule` | Start a rule for the payee Kroger | `CellButton`, `table.tsx` | 20 |
| 8 | `tags-open-purchases` | See every purchase tagged #groceries | the same `CellButton` | 17 |
| 9 | `budget-open-spent` | See the purchases behind what was spent on Food | `ExpenseCategoryMonth`, `budget/envelope/` | 13 |
| 10 | `budget-release-held` | Take back the money held for next month | `ToBudgetAmount`, `budget/envelope/budgetsummary/` | 3 |
| 11 | `budget-fold-group` | Fold away the Bills group | `SidebarGroup`, `budget/` | 3 |
| 12 | `budget-show-months` | Show three months side by side | `MonthCountSelector`, `budget/` | 3 |
| 13 | `reports-open-month` | Open the purchases of one month from the calendar report | `CalendarGraph`, `reports/graphs/` | 22 |
| 14 | `accounts-filter-tag` | See only purchases with the tag in this row | `DesktopTaggedNotes` | 27 |

Eight causes. **Order at night:** by dark controls per cause, so `Cell`, `SelectCell` and `CellButton` go first. Jobs 2 and 3 may open up through job 1's fix; then no new fix is made and the report says so.

## Jobs we expect to be fine
A crew that finds a dead end everywhere is not listening. These must come back `fine_already`.

| Job id | What a person wants | How a keyboard does it |
|---|---|---|
| `budget-open-last-month` | Look at last month's budget | ←, a published shortcut |
| `accounts-open-account` | Open the Ally Savings account | Arrow keys in the side list |
| `accounts-add-purchase` | Add a purchase of 12.57 at Kroger | T, a published shortcut |
| `schedules-open-schedule` | Open a schedule to change it | Tab |

`rules-delete-rule` was planned and dropped on 23 Dec: all four rules of the demo data belong to schedules, and the app refuses to delete those.

**Checked on 23 Dec:** the Eye finished all 18 jobs, and every hidden variation, with a real mouse.

## Rules for a good job card
1. **A goal a person would say out loud.** No component names, no "button".
2. **Finished means saved or shown.** Name the value to read after a reload, or the screen that must be open.
3. **A hidden variation** with another row or value. Tirion is never told it exists.
4. **The Eye has done it once.** No card is used before a mouse has finished it.
5. **Undo is free.** Every run starts from a fresh copy of the starting data.

## Not tonight
| What | Why |
|---|---|
| Phone layout | Phones use swipes, not Tab. Our tool does not test that, so we say nothing about it |
| Dragging to reorder, resizing the side bar | No clear saved result to check |
| Editing a purchase in the table | The app publishes shortcuts for it (J, Space, C). Needs a longer look before we call it anything |
