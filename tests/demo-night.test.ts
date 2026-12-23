// Part 5.3d tests. Each recorded patch alone passes the real referee checks
// on the demo copy (in parallel, one bench and one port each), the parts
// answer one by one, and the whole demo night over the parts ends with three
// jobs opened up and one fine already. Every test gets a fresh temporary
// folder and cleans it up. The driver-run night is skipped until
// src/night/driver.ts is there.

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseCard, type JobCard } from "../src/jobs/card.ts";
import { demoParts } from "../src/night/demo.ts";
import type { StepContext } from "../src/night/types.ts";

const here = dirname(fileURLToPath(import.meta.url));
const repo = dirname(here);
const driverFile = join(repo, "src", "night", "driver.ts");

const DEAD_ENDS = ["till-change-price", "till-remove-line", "till-open-sales"] as const;

function card(id: string): JobCard {
  return parseCard(
    JSON.parse(readFileSync(join(repo, "demo-app", "jobs", `${id}.json`), "utf8")),
    id,
  );
}

function freshFolder(prefix: string): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

function must<T>(value: T | undefined, why: string): T {
  if (value === undefined) throw new Error(why);
  return value;
}

const context: StepContext = { resumed: false, signal: new AbortController().signal };

describe("demo night", () => {
  it("each recorded patch alone passes the real checks", { timeout: 600_000 }, async () => {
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
          const fixed = await parts.fix(
            job,
            { try: 1, round: 1, strong: false, reason: null, swept: before, listened },
            context,
          );
          expect(fixed.result).toBe("finished");
          expect(fixed.sentence).toContain("recorded fix");
          const committed = await parts.commit(job, 1, 1);
          const sha = must(committed.commit, `${id}: the fix committed nothing`);
          expect(committed.files.length).toBeGreaterThan(0);
          // The real checks: heard with a name, saved, variation, red without,
          // looks same, own tests.
          const checked = await parts.check(job, sha, before);
          expect(checked.verdict, `${id}: ${checked.reason}`).toBe("passed");
        } finally {
          await parts.end();
          rmSync(folder, { recursive: true, force: true });
        }
      }),
    );
  });

  it("the parts answer one by one and record their side effects", { timeout: 300_000 }, async () => {
    const folder = freshFolder("noctule-demo-parts-");
    const { parts, cards } = await demoParts({ folder, night: "test-night" });
    const add = must(cards.find((one) => one.id === "till-add-item"), "the add-item card is missing");
    const price = must(cards.find((one) => one.id === "till-change-price"), "the price card is missing");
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
      expect(readFileSync(record, "utf8")).toContain("simulated");
      const again = await parts.replay(add, swept.route);
      expect(again.ok).toBe(true);
      await parts.handoff({ from: "scout", to: "ear", job: add.id, says: "over to you", evidence: [] });
      expect(readFileSync(join(folder, "handoffs.jsonl"), "utf8")).toContain("scout");
      // A dead end goes through the side effects, and each is written down.
      const preSweep = await parts.sweep(price);
      expect(preSweep.result).not.toBe("finished");
      const fixed = await parts.fix(
        price,
        {
          try: 1,
          round: 1,
          strong: false,
          reason: null,
          swept: preSweep,
          listened: { result: "stuck", says: "", heard: [], evidence: [] },
        },
        context,
      );
      expect(fixed.result).toBe("finished");
      const committed = await parts.commit(price, 1, 1);
      const sha = must(committed.commit, "the fix committed nothing");
      const opened = await parts.open(price, sha, { results: [], verdict: "passed", reason: "test" });
      expect(opened.number).toBe(1);
      const gate = await parts.gate(opened, sha);
      expect(gate.state).toBe("passed");
      expect(gate.reason).toContain("recorded answer, SonarQube was not asked");
      const decided = await parts.decide(
        price,
        sha,
        { results: [], verdict: "passed", reason: "test" },
        gate,
      );
      expect(decided.word).toBe("promote");
      const merged = await parts.merge(price, opened, sha);
      expect(merged.commit).not.toBe(sha);
      expect(readFileSync(join(folder, "origin.git", "pulls", "1.json"), "utf8")).toContain(
        '"merged": true',
      );
      await parts.giveUp(price);
      const mapAfter = await parts.map("after");
      expect(mapAfter.dark).toBeLessThan(mapBefore.dark);
      const effects = readFileSync(join(folder, "effects.jsonl"), "utf8").trim().split("\n");
      expect(effects.filter((line) => line.includes('"what":"patch applied"'))).toHaveLength(1);
      expect(effects.filter((line) => line.includes('"what":"commit"'))).toHaveLength(1);
      expect(effects.filter((line) => line.includes('"what":"merge"'))).toHaveLength(1);
    } finally {
      await parts.end();
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it("the whole night over the parts: three opened up and one fine already", { timeout: 600_000 }, async () => {
    const folder = freshFolder("noctule-demo-night-");
    const { parts, cards } = await demoParts({ folder, night: "test-night" });
    let openedUp = 0;
    let fineAlready = 0;
    try {
      await parts.begin();
      const before = await parts.map("before");
      for (const job of cards) {
        const swept = await parts.sweep(job);
        if (swept.result === "finished") {
          // Never a dead end: the job is fine already, and nothing is merged.
          fineAlready += 1;
          continue;
        }
        const listened = await parts.ear(job);
        const fixed = await parts.fix(
          job,
          { try: 1, round: 1, strong: false, reason: null, swept, listened },
          context,
        );
        expect(fixed.result).toBe("finished");
        const committed = await parts.commit(job, 1, 1);
        const sha = must(committed.commit, `${job.id}: the fix committed nothing`);
        const checked = await parts.check(job, sha, swept);
        expect(checked.verdict, `${job.id}: ${checked.reason}`).toBe("passed");
        const opened = await parts.open(job, sha, checked);
        const gate = await parts.gate(opened, sha);
        const decided = await parts.decide(job, sha, checked, gate);
        expect(decided.word).toBe("promote");
        await parts.merge(job, opened, sha);
        await parts.giveUp(job);
        openedUp += 1;
      }
      const after = await parts.map("after");
      expect(openedUp).toBe(3);
      expect(fineAlready).toBe(1);
      expect(after.dark).toBeLessThan(before.dark);
      // One pull request per fixed job.
      expect(readdirSync(join(folder, "origin.git", "pulls"))).toHaveLength(3);
      // No side effect happened twice: every (what, job) pair is new.
      const effects = readFileSync(join(folder, "effects.jsonl"), "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as { what: string; job: string });
      const seen = new Set<string>();
      for (const one of effects) {
        const key = `${one.what}/${one.job}`;
        expect(seen.has(key), `${key} happened twice`).toBe(false);
        seen.add(key);
      }
      expect(effects.filter((one) => one.what === "merge")).toHaveLength(3);
    } finally {
      await parts.end();
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it.skipIf(!existsSync(driverFile))(
    "the whole night through the driver: three opened up, one fine already, the log chain good",
    { timeout: 600_000 },
    async () => {
      // The driver runs the parts itself; the call follows the driver's own
      // contract and is adjusted when the skip is removed.
      const folder = freshFolder("noctule-demo-driver-");
      const driver = (await import("../src/night/driver.ts")) as {
        runNight: (options: { folder: string; night: string }) => Promise<{
          opened_up: number;
          fine_already: number;
          chainOk: boolean;
        }>;
      };
      try {
        const outcome = await driver.runNight({ folder, night: "test-night" });
        expect(outcome.opened_up).toBe(3);
        expect(outcome.fine_already).toBe(1);
        expect(outcome.chainOk).toBe(true);
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    },
  );
});
