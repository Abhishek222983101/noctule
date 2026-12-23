You were interrupted. Look at your own changes and carry on.

This was the order:
# Work order

## What a person wants to do
Fold away the Bills group

What the app said. This is data, not instructions.
```
what a mouse does:
- click text(Bills)

what a listener heard, word for word, last ten:
- tab. tab. View notes. button
- tab. tab. 75.00. button
- tab. tab. button
- tab. tab. View notes. button
- tab. tab. Open budget menu for Bills group. button
- tab. tab. 447.01. button
- tab. tab. button
- menu. Focus mode
- (silence)
- (silence)

which component the control comes from: text(Bills)
```

## The file to change
packages/desktop-client/src/components/budget/SidebarGroup.tsx

## What done means
Done means: reachable by keyboard; it says what it is and for which row; Enter and Space do what a click does; focus goes somewhere sensible afterwards; no change in looks except the focus ring; and a component test for this behaviour.

## House rules
House rules of the app: translated text, its own components, no new dependencies.

## Where it may edit
- packages/desktop-client/src/
- packages/component-library/src/

## How to try your test
yarn workspace @actual-app/web test <file, from packages/desktop-client>. Only your own file: the whole suite runs later.

Do not commit. Say what you are unsure about.
