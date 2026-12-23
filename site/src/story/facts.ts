// The shape of data/story.json, which story-data.mjs makes from the evidence in docs/.
export type Heard = { key: string; said: string; ms: number };
export type Floor = { name: string; path: string; at: string; windows: string };
export type Story = {
  building: Floor[];
  gift: {
    untouched: { keys: number; around: Heard[] };
    repaired: { keys: number; around: Heard[] };
    listener: { untouched: number; repaired: number };
  };
  stop: { time: string; result: string; sentence: string }[];
  kills: { nights: number; cuts: number; good: number; twice: number };
  score: { planted: number; map: number; walks: number; together: number; falseAlarms: number };
  deadEndGate: { pullRequest: number; status: string };
  log: { before: string[]; after: string[]; resumed: string };
};

export type Pane = "l" | "d" | "u" | "o";

export const countOf = (floors: Floor[], ...kinds: Pane[]): number =>
  floors.reduce((sum, floor) => sum + [...floor.windows].filter((pane) => kinds.includes(pane as Pane)).length, 0);

export const REPO = "https://github.com/Abhishek222983101/noctule";
export const FORK = "https://github.com/Abhishek222983101/actual";
