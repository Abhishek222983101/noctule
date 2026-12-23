// Weight. Whatever hangs, turns or looks here gets where it is going like a thing with a mass.
export class Spring {
  x: number;
  v = 0;
  private readonly k: number;
  private readonly c: number;
  /** `speed`: how often it would swing in a second. `calm`: 1 stops dead, less swings on. */
  constructor(speed: number, calm: number, x = 0) {
    const w = speed * Math.PI * 2;
    this.k = w * w;
    this.c = 2 * calm * w;
    this.x = x;
  }
  to(goal: number, s: number): number {
    let left = Math.min(0.1, s);
    while (left > 0) {
      const step = Math.min(left, 1 / 120);
      this.v += ((goal - this.x) * this.k - this.v * this.c) * step;
      this.x += this.v * step;
      left -= step;
    }
    return this.x;
  }
  at(x: number): void {
    this.x = x;
    this.v = 0;
  }
}

export const ease = (share: number): number => {
  const x = Math.min(1, Math.max(0, share));
  return x * x * (3 - 2 * x);
};
/** How far `now` has come between two moments, 0 to 1. */
export const between = (now: number, from: number, to: number): number => Math.min(1, Math.max(0, (now - from) / (to - from)));
