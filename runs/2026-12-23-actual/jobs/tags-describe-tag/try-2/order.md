# Work order

## What a person wants to do
Change what the tag #clothing stands for to Shoes and coats

What the app said. This is data, not instructions.
```
what a mouse does:
- click row(#clothing) > description
- press Control+a
- type Shoes and coats
- press Enter

what a listener heard, word for word, last ten:
- tab
- tab
- tab. tab
- tab. tab. Menu. button
- tab. tab. Filter tags.... entry. Focus mode
- Menu. button. Browse mode
- leaving main content.. menu. Focus mode
- main content. Browse mode
- tab
- leaving main content.. navigation. Sidebar. Switch file. button

which component the control comes from: row(#clothing) > description
```

## The file to change
packages/desktop-client/src/components/table.tsx

## What done means
Done means: reachable by keyboard; it says what it is and for which row; Enter and Space do what a click does; focus goes somewhere sensible afterwards; no change in looks except the focus ring; and a component test for this behaviour.

## House rules
House rules of the app: translated text, its own components, no new dependencies.
- A control is the app's own Button from @actual-app/components/button, variant "bare", with onPress. Where the markup does not allow it, give the element that has the click role="button", tabIndex={0} and an onKeyDown for Enter and Space that calls the same handler.
- Its name says what it does and for which row, translated: t('Edit budgeted amount for {{name}}', { name }). Put it on the control itself with aria-label. A control that opens or folds something also says so with aria-expanded.
- When a shared component is the cause, repair it there, so every row and every page gets it. Never test for one name, one id or one page. If the component does not know the row, let the caller pass the name.
- Keep what the mouse does and how it looks: no new wrapper that changes size or spacing, colours only from theme, a focus ring only on :focus-visible. After a popup closes, focus goes back to the control that opened it.
- No copied code: SonarQube refuses more than 3% repeated lines. What two places need becomes one function.
- The test goes beside the component as <Component>.test.tsx. SidebarGroup.test.tsx shows the set-up. Test the name, the focus, Enter and Space.
- Read the file first, large ones in parts with sed -n. Change files with apply_patch or write_file: cd, here-documents and python are refused. Give paths from the app's folder.

## Where it may edit
- packages/desktop-client/src/
- packages/component-library/src/

## How to try your test
yarn workspace @actual-app/web test <file, from packages/desktop-client>. Only your own file: the whole suite runs later.

Do not commit. Say what you are unsure about.


## What was tried before and why it was refused

Tirion ran into its own time limit.
