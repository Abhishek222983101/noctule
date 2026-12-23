import { StackingCards } from "../parts/StackingCards.tsx";

const ITEMS = [
  { label: "The count", tag: "too high", title: "We counted controls as dark that were not.", description: "A list we had marked as out of reach could be walked with the arrow keys. We counted again.", meta: [{ label: "Then", value: "Tab only" }, { label: "Now", value: "Tab and arrow keys" }] },
  { label: "The walk", tag: "too fast", title: "We pressed keys faster than any person.", description: "The app could not keep up, and a job that works was called dead. The walk goes at a person’s pace now.", meta: [{ label: "Then", value: "As fast as it can" }, { label: "Now", value: "One key, then wait" }] },
  { label: "The Ear", tag: "gets lost", title: "The Ear can lose its way.", description: "It is a model, and models wander. So its word alone never makes a dead end.", meta: [{ label: "Then", value: "One witness" }, { label: "Now", value: "The walk has to agree" }] },
  { label: "The first cut", tag: "did not recover", title: "The first time we killed it, it stayed dead.", description: "Git had died holding its lock. The crew now looks at the world first, before it repeats a step.", meta: [{ label: "Then", value: "Stuck on a lock" }, { label: "Now", value: "Carries on" }] },
  { label: "What is still open", tag: "no proof yet", title: "No disabled person has tested this.", description: "We removed dead ends for keyboards. We did not prove anyone’s experience, and we do not say so.", meta: [{ label: "Shown", value: "The job can be finished" }, { label: "Not shown", value: "That it is pleasant" }] },
];

/** What went wrong while building it, one card over the other. */
export const Mistakes = () => <StackingCards items={ITEMS} top={96} />;
