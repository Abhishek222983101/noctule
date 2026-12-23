import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { HandoffRecord } from "../src/night/crew.ts";
import { openCrew } from "../src/night/crew.ts";

const NOW = "2026-12-23T18:42:10.000Z";
const now = (): string => NOW;

let dir = "";

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "noctule-crew-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const handoffFile = (job: string, n: number): string => join(dir, "jobs", job, `handoff-${n}.json`);

function lines(file: string): string[] {
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "");
}

const EAR_TO_HANDS = {
  from: "ear",
  to: "hands",
  job: "budget-set-gift",
  says: "Stuck. The amount for Gift is never offered.",
  evidence: ["jobs/budget-set-gift/before/ear.jsonl", "jobs/budget-set-gift/before/sweep.json"],
} as const;

const SCOUT_TO_EAR = {
  from: "scout",
  to: "ear",
  job: "budget-set-gift",
  says: "Here is the card.",
  evidence: ["cards/budget-set-gift.md"],
} as const;

const jobFiles = (job: string): string[] => readdirSync(join(dir, "jobs", job)).sort();

function writeChildScript(): string {
  const crewModule = pathToFileURL(fileURLToPath(new URL("../src/night/crew.ts", import.meta.url))).href;
  return `try {
  const { openCrew } = await import(${JSON.stringify(crewModule)});
  const mode = process.argv[3];
  const crew = await openCrew({
    folder: process.argv[2],
    ...(mode === "crash" ? { crashAfter: "handoff-file" } : {}),
  });
  if (mode === "crash") {
    crew.handoff({
      from: "ear",
      to: "hands",
      job: "budget-set-gift",
      says: "Stuck. The amount for Gift is never offered.",
      evidence: ["jobs/budget-set-gift/before/ear.jsonl"],
    });
    console.log("handed");
  } else if (mode === "hold") {
    console.log("open");
    await new Promise(() => {});
  } else {
    console.log(JSON.stringify(crew.open()));
  }
} catch (error) {
  process.stderr.write("child error " + String(error) + "\\n");
  process.exit(3);
}
`;
}

interface ChildRun {
  code: number;
  stdout: string;
  stderr: string;
}

function runChild(mode: string): Promise<ChildRun> {
  const script = join(dir, "child.ts");
  writeFileSync(script, writeChildScript());
  const child = spawn(process.execPath, [script, dir, mode], { stdio: ["ignore", "pipe", "pipe"] });
  return collect(child);
}

function collect(child: ChildProcess): Promise<ChildRun> {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr?.on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("exit", (exitCode) => resolve({ code: exitCode ?? -1, stdout, stderr }));
    child.on("error", () => resolve({ code: -1, stdout, stderr }));
  });
}

function waitFor(child: ChildProcess, text: string): Promise<void> {
  return new Promise((resolve, reject) => {
    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      if (chunk.includes(text)) resolve();
    });
    child.on("exit", () => reject(new Error("the child left before it opened the crew")));
  });
}

describe("a handoff", () => {
  it("writes the handoff file first, then the ledger line", async () => {
    const crew = await openCrew({ folder: dir, now });
    try {
      const record = crew.handoff(EAR_TO_HANDS);
      expect(record.file).toBe("jobs/budget-set-gift/handoff-1.json");
      expect(existsSync(handoffFile("budget-set-gift", 1))).toBe(true);
      const written = JSON.parse(readFileSync(handoffFile("budget-set-gift", 1), "utf8")) as HandoffRecord;
      expect(written.from).toBe("ear");
      expect(written.to).toBe("hands");
      expect(written.at).toBe(NOW);
      expect(lines(join(dir, "crew.jsonl"))).toHaveLength(1);
      expect(crew.open()).toEqual([
        {
          job: "budget-set-gift",
          to: "hands",
          says: "Stuck. The amount for Gift is never offered.",
        },
      ]);
    } finally {
      await crew.close();
    }
  });

  it("completes the sender's open work, so work follows the handoff", async () => {
    const crew = await openCrew({ folder: dir, now });
    try {
      crew.handoff(SCOUT_TO_EAR);
      expect(crew.open().map((one) => one.to)).toEqual(["ear"]);
      crew.handoff(EAR_TO_HANDS);
      const open = crew.open();
      expect(open.map((one) => one.to)).toEqual(["hands"]);
      expect(open).toHaveLength(1);
    } finally {
      await crew.close();
    }
  });

  it("changes nothing when the same handoff is given twice", async () => {
    const crew = await openCrew({ folder: dir, now });
    try {
      const first = crew.handoff(EAR_TO_HANDS);
      const second = crew.handoff(EAR_TO_HANDS);
      expect(second).toEqual(first);
      expect(lines(join(dir, "crew.jsonl"))).toHaveLength(1);
      expect(existsSync(handoffFile("budget-set-gift", 2))).toBe(false);
      expect(crew.open()).toHaveLength(1);
    } finally {
      await crew.close();
    }
  });

  it("refuses an unknown member, a bad job id and an empty sentence", async () => {
    const crew = await openCrew({ folder: dir, now });
    try {
      expect(() => crew.handoff({ ...EAR_TO_HANDS, from: "boss" as "ear" })).toThrow(/crew/);
      expect(() => crew.handoff({ ...EAR_TO_HANDS, job: "budget" })).toThrow(/job id/);
      expect(() => crew.handoff({ ...EAR_TO_HANDS, says: "  " })).toThrow(/say something/);
    } finally {
      await crew.close();
    }
  });
});

describe("hidden words", () => {
  it("counts a word only as a whole word, case ignored", async () => {
    const crew = await openCrew({ folder: dir, now, hidden: () => ["35", "variation-2"] });
    try {
      expect(() => crew.handoff({ ...EAR_TO_HANDS, says: "The price is 35.00." })).toThrow(/variation/);
      expect(() => crew.handoff({ ...EAR_TO_HANDS, says: "See VARIATION-2 now." })).toThrow(/variation/);
      const amounts = crew.handoff({ ...EAR_TO_HANDS, says: "The price is 135.00 and 356.00." });
      expect(amounts.file).toBe("jobs/budget-set-gift/handoff-1.json");
      const longer = crew.handoff({ ...EAR_TO_HANDS, to: "ear", says: "Check Variations-2 first." });
      expect(longer.to).toBe("ear");
    } finally {
      await crew.close();
    }
  });

  it("takes its words per job, so another job may name them", async () => {
    const crew = await openCrew({
      folder: dir,
      now,
      hidden: (job) => (job === "budget-set-gift" ? ["variation-2"] : []),
    });
    try {
      expect(() => crew.handoff({ ...EAR_TO_HANDS, says: "Also try variation-2." })).toThrow(/variation/);
      const other = crew.handoff({
        from: "ear",
        to: "hands",
        job: "gift-list-reorder",
        says: "Handle variation-2 here too.",
        evidence: [],
      });
      expect(other.file).toBe("jobs/gift-list-reorder/handoff-1.json");
    } finally {
      await crew.close();
    }
  });
});

describe("finish", () => {
  it("completes the open work of the job, whoever holds it", async () => {
    const crew = await openCrew({ folder: dir, now });
    try {
      crew.handoff(SCOUT_TO_EAR);
      crew.handoff(EAR_TO_HANDS);
      expect(crew.open()).toHaveLength(1);
      crew.finish("budget-set-gift", "Merged into our copy by the Night Desk.");
      expect(crew.open()).toEqual([]);
      expect(lines(join(dir, "crew.jsonl"))).toHaveLength(3);
    } finally {
      await crew.close();
    }
  });

  it("changes nothing the second time, and writes nothing without open work", async () => {
    const crew = await openCrew({ folder: dir, now });
    try {
      crew.handoff(EAR_TO_HANDS);
      crew.finish("budget-set-gift", "Done.");
      crew.finish("budget-set-gift", "Done.");
      expect(crew.open()).toEqual([]);
      expect(lines(join(dir, "crew.jsonl"))).toHaveLength(2);
      crew.finish("gift-list-reorder", "Nothing was ever open.");
      expect(lines(join(dir, "crew.jsonl"))).toHaveLength(2);
      expect(() => crew.finish("gift", "not a job id")).toThrow(/job id/);
    } finally {
      await crew.close();
    }
  });
});

describe("capacity", () => {
  it("lets ten jobs sit open with the Night Desk, none refused", async () => {
    const crew = await openCrew({ folder: dir, now });
    try {
      for (let n = 1; n <= 10; n += 1) {
        crew.handoff({
          from: "referee",
          to: "desk",
          job: `budget-set-gift-${n}`,
          says: "Ready to merge.",
          evidence: ["verdicts.jsonl"],
        });
      }
      const open = crew.open();
      expect(open).toHaveLength(10);
      expect(new Set(open.map((one) => one.job)).size).toBe(10);
      expect(open.every((one) => one.to === "desk")).toBe(true);
    } finally {
      await crew.close();
    }
  });
});

describe("a handoff cut between its steps", () => {
  it("reuses the file a killed second process left, and records once", async () => {
    const cut = await runChild("crash");
    expect(cut.code).toBe(3);
    expect(cut.stderr).toContain("crashed after writing");
    expect(jobFiles("budget-set-gift")).toEqual(["handoff-1.json"]);
    expect(existsSync(join(dir, "crew.jsonl"))).toBe(false);

    const crew = await openCrew({ folder: dir, now });
    try {
      const record = crew.handoff(EAR_TO_HANDS);
      expect(record.file).toBe("jobs/budget-set-gift/handoff-1.json");
      expect(jobFiles("budget-set-gift")).toEqual(["handoff-1.json"]);
      expect(lines(join(dir, "crew.jsonl"))).toHaveLength(1);
      expect(crew.open()).toEqual([
        {
          job: "budget-set-gift",
          to: "hands",
          says: "Stuck. The amount for Gift is never offered.",
        },
      ]);
    } finally {
      await crew.close();
    }
  });

  it("makes no second assignment when only the ledger line is missing", async () => {
    const crew = await openCrew({ folder: dir, now });
    try {
      crew.handoff(EAR_TO_HANDS);
      const raw = lines(join(dir, "crew.jsonl"));
      writeFileSync(join(dir, "crew.jsonl"), "");
      expect(crew.open()).toHaveLength(1);
      const record = crew.handoff(EAR_TO_HANDS);
      expect(record.file).toBe("jobs/budget-set-gift/handoff-1.json");
      expect(jobFiles("budget-set-gift")).toEqual(["handoff-1.json"]);
      expect(lines(join(dir, "crew.jsonl"))).toHaveLength(1);
      expect(crew.open()).toHaveLength(1);
      expect(crew.open()[0]?.to).toBe("hands");
      expect(raw).toHaveLength(1);
    } finally {
      await crew.close();
    }
  });
});

describe("after a crash", () => {
  it("close() never hangs longer than five seconds", async () => {
    const script = join(dir, "child.ts");
    writeFileSync(script, writeChildScript());
    const child = spawn(process.execPath, [script, dir, "hold"], { stdio: ["ignore", "pipe", "pipe"] });
    await waitFor(child, "open");
    child.kill("SIGKILL");
    await collect(child);

    const crew = await openCrew({ folder: dir, now });
    const started = Date.now();
    await crew.close();
    expect(Date.now() - started).toBeLessThan(5000);
  });
});

describe("after a restart", () => {
  it("keeps the open work, seen by a real second process", async () => {
    const first = await openCrew({ folder: dir, now });
    first.handoff(EAR_TO_HANDS);
    await first.close();

    const handed = await runChild("");
    expect(handed.code).toBe(0);
    expect(JSON.parse(handed.stdout.trim())).toEqual([
      {
        job: "budget-set-gift",
        to: "hands",
        says: "Stuck. The amount for Gift is never offered.",
      },
    ]);
  });

  it("hands the next step to the next member after reopening", async () => {
    const first = await openCrew({ folder: dir, now });
    first.handoff(SCOUT_TO_EAR);
    await first.close();
    const second = await openCrew({ folder: dir, now });
    try {
      second.handoff(EAR_TO_HANDS);
      expect(second.open().map((one) => one.to)).toEqual(["hands"]);
      expect(jobFiles("budget-set-gift")).toContain("handoff-2.json");
      expect(lines(join(dir, "crew.jsonl"))).toHaveLength(2);
    } finally {
      await second.close();
    }
  });

  it("leaves no absolute path in its ledgers", async () => {
    const crew = await openCrew({ folder: dir, now });
    crew.handoff(EAR_TO_HANDS);
    await crew.close();
    expect(readFileSync(join(dir, "crew.jsonl"), "utf8").includes(tmpdir())).toBe(false);
    expect(readFileSync(handoffFile("budget-set-gift", 1), "utf8").includes(tmpdir())).toBe(false);
  });
});
