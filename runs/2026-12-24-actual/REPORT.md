# The morning report — actual

Thursday night, 24 December · night 2026-12-24-actual · 02:39 to 08:37

3 jobs opened up.

## Opened up

### budget-open-spent

Goal: See the purchases behind what was spent on Food

- Heard before: JUGGLER 1ce8d68c-eb08-463f-a13c-a93bee7b36c7 button … Account button … navigation. Sidebar. Switch file. button. Browse mode
- Heard after: not measured
- The control: not measured
- Pictures: before [before](jobs/budget-open-spent/before/eye.png) · after not measured
- Pull request: <https://github.com/Abhishek222983101/actual/pull/4>, merged
- SonarQube: OK

| Condition | Status | As returned |
| --- | --- | --- |
| new_reliability_rating | OK | 1 (limit 1) |
| new_security_rating | OK | 1 (limit 1) |
| new_maintainability_rating | OK | 1 (limit 1) |
| new_duplicated_lines_density | OK | 2.1 (limit 3) |
| new_security_hotspots_reviewed | OK | 100.0 (limit 100) |

The seven checks:

| Check | State | What was said |
| --- | --- | --- |
| heard | passed | 3 of 3 sweeps finished with the same route, and Orca heard "Show transactions for Food category. button" at the control. |
| saved | passed | 3 of 3 replays from a fresh page held: the screen is "/accounts" and "button(Delete filter)" is visible. |
| variation | passed | The job also works for a case nobody named. |
| red_without | passed | Without the fix no key reaches the control, all the way round the page. |
| looks_same | passed | Not one pixel changed. |
| own_tests | passed | all 2 own checks passed, all 6 earlier routes still work, and the diff brings a new test |
| sonarqube | passed | SonarQube passed this exact commit. |

### schedules-open-schedule

Goal: Open the Internet bill schedule to change it

- Heard before: tab … return … Menu. button
- Heard after: not measured
- The control: not measured
- Pictures: before [before](jobs/schedules-open-schedule/before/eye.png) · after not measured
- Pull request: <https://github.com/Abhishek222983101/actual/pull/5>, merged
- SonarQube: OK

| Condition | Status | As returned |
| --- | --- | --- |
| new_reliability_rating | OK | 1 (limit 1) |
| new_security_rating | OK | 1 (limit 1) |
| new_maintainability_rating | OK | 1 (limit 1) |
| new_duplicated_lines_density | OK | 0.0 (limit 3) |
| new_security_hotspots_reviewed | OK | 100.0 (limit 100) |

The seven checks:

| Check | State | What was said |
| --- | --- | --- |
| heard | passed | 3 of 3 sweeps finished with the same route, and Orca heard "Edit schedule for Internet bill. button" at the control. |
| saved | passed | 3 of 3 replays from a fresh page held: the screen is "/schedules" and "schedule-edit-modal" is visible. |
| variation | passed | The job also works for a case nobody named. |
| red_without | passed | Without the fix no key reaches the control, all the way round the page. |
| looks_same | passed | Not one pixel changed. |
| own_tests | passed | all 2 own checks passed, all 6 earlier routes still work, and the diff brings a new test |
| sonarqube | passed | SonarQube passed this exact commit. |

### tags-open-purchases

Goal: See every purchase tagged #​groceries

- Heard before: Filter tags&#46;&#46;&#46;. entry. Focus mode … Menu. button. Browse mode … leaving main content&#46;. menu. Focus mode
- Heard after: not measured
- The control: not measured
- Pictures: before [before](jobs/tags-open-purchases/before/eye.png) · after not measured
- Pull request: <https://github.com/Abhishek222983101/actual/pull/3>, merged
- SonarQube: OK

| Condition | Status | As returned |
| --- | --- | --- |
| new_reliability_rating | OK | 1 (limit 1) |
| new_security_rating | OK | 1 (limit 1) |
| new_maintainability_rating | OK | 1 (limit 1) |
| new_duplicated_lines_density | OK | 0.0 (limit 3) |
| new_security_hotspots_reviewed | OK | 100.0 (limit 100) |

The seven checks:

| Check | State | What was said |
| --- | --- | --- |
| heard | passed | 3 of 3 sweeps finished with the same route, and Orca heard "" at the control. |
| saved | passed | 3 of 3 replays from a fresh page held: the screen is "/accounts" and "button(Delete filter)" is visible. |
| variation | passed | The job also works for a case nobody named. |
| red_without | passed | Without the fix the control is reached but says nothing: Arrived at "View Transactions" after 23 Tab presses and 0 arrow presses. The job finished, but the card must hear #​groceries, and what was said was "View Transactions". |
| looks_same | passed | Not one pixel changed. |
| own_tests | passed | all 2 own checks passed, all 6 earlier routes still work, and the diff brings a new test |
| sonarqube | passed | SonarQube passed this exact commit. |

## One fix, many doors

| Cause | Controls | Jobs opened |
| --- | --- | --- |
| packages/desktop-client/src/components/table&#46;tsx | row(Gift) &gt; budget, row(Kroger) &gt; text(Kroger), row(#​groceries) &gt; text(View Transactions) | 1 of 3 |
| packages/desktop-client/src/components/budget/MonthCountSelector&#46;tsx | title(Choose the number of months shown at a time) &gt; child(3) | 0 of 1 |
| packages/desktop-client/src/components/budget/SidebarGroup&#46;tsx | text(Bills) | 0 of 1 |
| packages/desktop-client/src/components/budget/envelope/EnvelopeBudgetComponents&#46;tsx | row(Food) &gt; category-month-spent | 1 of 1 |
| packages/desktop-client/src/components/budget/envelope/budgetsummary/ToBudgetAmount&#46;tsx | budget-summary &gt; nth(2) &gt; text(0.00) | 0 of 1 |
| packages/desktop-client/src/components/reports/graphs/CalendarGraph&#46;tsx | text(November 2026) | 0 of 1 |

## Refused

budget-release-held: the third try failed: Does it also work for a case nobody told Tirion about? It works for one row but not for others.

## Unclear: the night could not say

- budget-fold-group: Does the screen look the same, apart from the focus ring? looks_same: the check could not run: page&#46;goto: Timeout 25000ms exceeded. Call log: &#91;2m…
- budget-set-amount: With the fix taken out, does it fail again? The bench could not prove the code it serves is the commit before the fix…
- budget-show-months: Does the screen look the same, apart from the focus ring? looks_same: the check could not run: nothing has focus, so the ring cannot…

## Needs a person

(none this night)

## Cleaned

(none this night)

## Who found what

- The Ear, stuck in the page: budget-fold-group, budget-open-spent, budget-release-held, budget-set-amount, budget-show-months, schedules-open-schedule, tags-open-purchases
- SonarQube, reading the code: (none this night)

## Fine already

accounts-add-purchase: Add a purchase of 12.57 at Kroger to Ally Savings · accounts-open-account: Open the Ally Savings account · budget-open-account-form: Start adding a new account · budget-open-last-month: Look at last month's budget · payees-rename-payee: Rename the payee Kroger to Corner Shop · reports-open-month: See the purchases of November from the calendar report

## The night itself

- Working: 4 h 47 min
- Waiting: 1 h 8 min
- Cut off: 1 min
- Cost: $2.42
- Model requests: 631

## Not checked

- No disabled person has tested the results yet: we removed keyboard dead ends, we did not prove anyone's experience.
- One screen reader (Orca), one language, desktop size.
- A dead end is judged for the job cards we have: other dead ends exist that we never looked at.
- A hash chain shows edits in the middle of a log; it can't stop its author from writing a new one.
- The voice in our recordings is added afterwards: the words are Orca's.

## Recount it

`noctule verify` recounts every number from the night folder.

Last log line hash: `1bb37ec136b1390279bc2d45dea12c0009fd5e43a5af27e4721fe1f03a71e205`
