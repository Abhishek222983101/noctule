// Part 5.3d tests. Each recorded patch alone passes the real checks, and the
// three run at the same time, each in its own night folder. The parts answer
// one by one. A restarted demoParts on the same folder acts nothing twice:
// after the fix, after the commit, after the open and after the merge. Every
// test gets a fresh temporary folder and cleans it up. The whole night
// through the driver is skipped until src/night/driver.ts is there.

import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { branchOf, git } from "../src/bench/git.ts";
import { type JobCard, parseCard } from "../src/jobs/card.ts";
import { openLog } from "../src/log/log.ts";
import { verifyChain } from "../src/log/verify.ts";
import { demoParts } from "../src/night/demo.ts";
import { runNight } from "../src/night/driver.ts";
import { openDurable } from "../src/night/durable.ts";
import type { Checked, Listened, Opened, Swept } from "../src/night/parts.ts";
import type { StepContext } from "../src/night/types.ts";

const here = dirname(fileURLToPath(import.meta.url));
const repo = dirname(here);

const DEAD_ENDS = ["till-change-price", "till-remove-line", "till-open-sales"] as const;
const GATE = "demo stand-in, SonarQube was not asked";

function card(id: string): JobCard {
  return parseCard(JSON.parse(readFileSync(join(repo, "demo-app", "jobs", `${id}.json`), "utf8")), id);
}

function freshFolder(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

function must<T>(value: T | null | undefined, why: string): T {
  if (value === null || value === undefined) throw new Error(why);
  return value;
}

const context: StepContext = { resumed: false, signal: new AbortController().signal };

const STUCK: Swept = { result: "reached_but_dead", sentence: "", heard: [], route: [], evidence: [] };
const SILENT: Listened = { result: "stuck", says: "", heard: [], evidence: [] };
const PASSED: Checked = { results: [], verdict: "passed", reason: "test" };

const ask = () => ({ try: 1, round: 1, strong: false, reason: null, swept: STUCK, listened: SILENT });

type EffectRow = {
  what: string;
  job: string;
  state: string;
  found?: boolean;
  commit?: string;
  trailer?: string;
};

function effectsOf(folder: string): EffectRow[] {
  const file = join(folder, "effects.jsonl");
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .trim()
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as EffectRow);
}

// The finished acts, counted the way the kill tests count them: a "done"
// line without found: true is one act.
function doneCount(folder: string, what: string): number {
  return effectsOf(folder).filter((one) => one.what === what && one.state === "done" && one.found !== true)
    .length;
}

function doneTwice(folder: string): string[] {
  const seen = new Map<string, number>();
  const twice: string[] = [];
  for (const one of effectsOf(folder)) {
    if (one.state !== "done" || one.found === true) continue;
    const key = `${one.what}/${one.job}/${one.commit ?? one.trailer ?? ""}`;
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    if (count > 1) twice.push(key);
  }
  return twice;
}

function cleanup(folder: string): void {
  rmSync(folder, { recursive: true, force: true });
}

describe("demo night", () => {
  it("each recorded patch alone passes the real checks", { timeout: 60_000 }, async () => {
    await Promise.all(
      DEAD_ENDS.map(async (id) => {
        const folder = freshFolder("noctule-demo-patch-");
        const job = card(id);
        const { parts } = await demoParts({ folder, night: "test-night" });
        try {
          await parts.begin();
          // The planted dead end first: no key finishes the job before the fix.
          const before = await parts.sweep(job);
          expect(before.result).not.toBe("finished");
          const listened = await parts.ear(job);
          expect(listened.result).toBe("stuck");
          const fixed = await parts.fix(job, ask(), context);
          expect(fixed.result).toBe("finished");
          expect(fixed.sentence).toBe("Hands: used the recorded fix (demo).");
          const committed = await parts.commit(job, 1, 1);
          const sha = must(committed.commit, `${id}: the fix committed nothing`);
          // The real checks: heard with a name, saved, variation, red without,
          // looks same, own tests.
          const checked = await parts.check(job, sha, before);
          expect(checked.verdict, `${id}: ${checked.reason}`).toBe("passed");
        } finally {
          await parts.end();
          cleanup(folder);
        }
      }),
    );
  });

  it("the parts answer one by one", { timeout: 45_000 }, async () => {
    const folder = freshFolder("noctule-demo-parts-");
    const { parts, cards } = await demoParts({ folder, night: "test-night" });
    const add = must(
      cards.find((one) => one.id === "till-add-item"),
      "the add-item card is missing",
    );
    const price = must(
      cards.find((one) => one.id === "till-change-price"),
      "the price card is missing",
    );
    try {
      expect(parts.room().ok).toBe(true);
      await parts.begin();
      const mapBefore = await parts.map("before");
      expect(mapBefore.lit).toBeGreaterThan(0);
      const seen = await parts.eye(add);
      expect(seen.ok).toBe(true);
      const swept = await parts.sweep(add);
      expect(swept.result).toBe("finished");
      expect(swept.route.length).toBeGreaterThan(0);
      const listened = await parts.ear(add);
      expect(listened.result).toBe("finished");
      const record = must(listened.evidence[0], "the listening left no record");
      expect(readFileSync(join(folder, record), "utf8")).toContain("simulated");
      const again = await parts.replay(add, swept.route);
      expect(again.ok).toBe(true);
      await parts.handoff({ from: "scout", to: "ear", job: add.id, says: "over to you", evidence: [] });
      expect(existsSync(join(folder, "crew.jsonl"))).toBe(true);
      await parts.finished?.(add.id, "the mouse finished it");
      // A dead end is fixed by the recorded patch, and the side effect is
      // written as it happens: start, then done.
      const preSweep = await parts.sweep(price);
      expect(preSweep.result).not.toBe("finished");
      const fixed = await parts.fix(price, ask(), context);
      expect(fixed.result).toBe("finished");
      expect(doneCount(folder, "patch applied")).toBe(1);
      // The gate is the stand-in, and the real verdict asks for a person when
      // no checks ran at all.
      const opened: Opened = { number: 1, url: "file://nowhere" };
      const gate = await parts.gate(opened, "0".repeat(40));
      expect(gate.reason).toBe(GATE);
      expect(gate.conditions).toEqual([]);
      const decided = await parts.decide(add, "0".repeat(40), PASSED, gate);
      expect(decided.word).toBe("needs_human");
      expect(existsSync(join(folder, "verdicts.jsonl"))).toBe(true);
    } finally {
      await parts.end();
      cleanup(folder);
    }
  });

  it("a restart after the fix looks first and applies nothing twice", { timeout: 45_000 }, async () => {
    const folder = freshFolder("noctule-demo-restart-fix-");
    const job = card("till-change-price");
    const first = await demoParts({ folder, night: "test-night" });
    const fixed = await first.parts.fix(job, ask(), context);
    expect(fixed.result).toBe("finished");
    await first.parts.end();
    const second = await demoParts({ folder, night: "test-night" });
    try {
      // The set-up is reused, not made again: the marker names the port.
      const setup = JSON.parse(readFileSync(join(folder, "setup.json"), "utf8")) as { port: number };
      expect(typeof setup.port).toBe("number");
      const again = await second.parts.fix(job, ask(), context);
      expect(again.sentence).toBe("looked first: the recorded fix was already there.");
      expect(again.result).toBe("finished");
      expect(doneCount(folder, "patch applied")).toBe(1);
      expect(doneTwice(folder)).toEqual([]);
    } finally {
      await second.parts.end();
      cleanup(folder);
    }
  });

  it("a restart after the commit finds the same commit", { timeout: 45_000 }, async () => {
    const folder = freshFolder("noctule-demo-restart-commit-");
    const job = card("till-change-price");
    const first = await demoParts({ folder, night: "test-night" });
    await first.parts.fix(job, ask(), context);
    const committed = await first.parts.commit(job, 1, 1);
    const sha = must(committed.commit, "the fix committed nothing");
    await first.parts.end();
    const second = await demoParts({ folder, night: "test-night" });
    try {
      const again = await second.parts.commit(job, 1, 1);
      expect(again.commit).toBe(sha);
      expect(doneCount(folder, "commit")).toBe(1);
      expect(doneTwice(folder)).toEqual([]);
    } finally {
      await second.parts.end();
      cleanup(folder);
    }
  });

  it("a restart after the open reuses the pull request", { timeout: 45_000 }, async () => {
    const folder = freshFolder("noctule-demo-restart-open-");
    const job = card("till-change-price");
    const first = await demoParts({ folder, night: "test-night" });
    await first.parts.fix(job, ask(), context);
    const committed = await first.parts.commit(job, 1, 1);
    const sha = must(committed.commit, "the fix committed nothing");
    const opened = await first.parts.open(job, sha, PASSED);
    await first.parts.end();
    const second = await demoParts({ folder, night: "test-night" });
    try {
      const again = await second.parts.open(job, sha, PASSED);
      expect(again.number).toBe(opened.number);
      expect(again.url).toBe(opened.url);
      expect(readdirSync(join(folder, "origin.git", "pulls"))).toHaveLength(1);
      expect(doneCount(folder, "push")).toBe(1);
      expect(doneCount(folder, "pull request opened")).toBe(1);
      expect(doneTwice(folder)).toEqual([]);
    } finally {
      await second.parts.end();
      cleanup(folder);
    }
  });

  it("a restart after the merge merges nothing twice and the till stands on main", {
    timeout: 45_000,
  }, async () => {
    const folder = freshFolder("noctule-demo-restart-merge-");
    const till = join(folder, "till");
    const job = card("till-change-price");
    const first = await demoParts({ folder, night: "test-night" });
    await first.parts.fix(job, ask(), context);
    const committed = await first.parts.commit(job, 1, 1);
    const sha = must(committed.commit, "the fix committed nothing");
    const opened = await first.parts.open(job, sha, PASSED);
    const merged = await first.parts.merge(job, opened, sha);
    await first.parts.giveUp(job);
    await first.parts.end();
    const second = await demoParts({ folder, night: "test-night" });
    try {
      const again = await second.parts.merge(job, opened, sha);
      expect(again.commit).toBe(merged.commit);
      expect(doneCount(folder, "merge")).toBe(1);
      expect(doneTwice(folder)).toEqual([]);
      // After the merge the till stands on main at the merged commit, clean.
      expect(await branchOf(till)).toBe("main");
      expect(await git(till, ["status", "--porcelain"])).toBe("");
      expect((await git(till, ["rev-parse", "HEAD"])).trim()).toBe(merged.commit);
      expect((await git(till, ["rev-parse", "refs/remotes/origin/main"])).trim()).toBe(merged.commit);
    } finally {
      await second.parts.end();
      cleanup(folder);
    }
  });

  it("a restart writes the lost done line with found: true", { timeout: 45_000 }, async () => {
    const folder = freshFolder("noctule-demo-restart-line-");
    const job = card("till-change-price");
    const first = await demoParts({ folder, night: "test-night" });
    await first.parts.fix(job, ask(), context);
    const committed = await first.parts.commit(job, 1, 1);
    const sha = must(committed.commit, "the fix committed nothing");
    await first.parts.end();
    // A kill between the act and its line: the commit's done line is gone.
    const rows = effectsOf(folder);
    writeFileSync(
      join(folder, "effects.jsonl"),
      `${rows
        .slice(0, -1)
        .map((one) => JSON.stringify(one))
        .join("\n")}\n`,
    );
    const second = await demoParts({ folder, night: "test-night" });
    try {
      const found = effectsOf(folder).filter(
        (one) => one.what === "commit" && one.state === "done" && one.found === true,
      );
      expect(found).toHaveLength(1);
      // The act is not redone either.
      const again = await second.parts.commit(job, 1, 1);
      expect(again.commit).toBe(sha);
      expect(doneCount(folder, "commit")).toBe(0);
      expect(doneTwice(folder)).toEqual([]);
    } finally {
      await second.parts.end();
      cleanup(folder);
    }
  });

  it("the whole night: three opened up and one fine already", { timeout: 600_000 }, async () => {
    const folder = freshFolder("noctule-demo-night-");
    const { parts, cards } = await demoParts({ folder, night: "test-night" });
    const log = openLog(join(folder, "night.jsonl"));
    const durable = openDurable({ stateDir: join(folder, "durable"), log });
    try {
      const summary = await runNight({
        cards,
        parts,
        durable,
        log,
        now: () => new Date(),
        // A job must fit before the night ends: two hours of runway, while the
        // whole night still takes only a few minutes when every job passes.
        until: new Date(Date.now() + 2 * 60 * 60_000),
      });
      expect(summary.endedBecause).toBe("finished");
      const byOutcome = (name: string): number =>
        summary.outcomes.filter((one) => one.outcome === name).length;
      expect(byOutcome("opened_up"), JSON.stringify(summary.outcomes)).toBe(3);
      expect(byOutcome("fine_already"), JSON.stringify(summary.outcomes)).toBe(1);
      // The chain of the log is good: every line verifies against its hash.
      expect(verifyChain(readFileSync(join(folder, "night.jsonl"), "utf8")).ok).toBe(true);
    } finally {
      await parts.end();
      log.close();
      cleanup(folder);
    }
  });
});
