import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { type JudgeInput, judge, type TirionResultFile } from "../src/hands/judge.ts";

// One result file in the measured shape that every part of it calls good.
const GOOD_FILE: TirionResultFile = {
  session_id: "sess_abc",
  outcome: { status: "completed" },
  exit_code: 0,
  exit_classification: "success",
  stop_reason: "end_turn",
  permissions: { denied: 0 },
  tools: { calls: 3 },
  final_text: "Done.",
  usage: { turn: { provider_request_attempts: 3 } },
};

// The two measured results of the real tirion running into its limits.
const STEP_LIMIT_FILE = JSON.parse(
  readFileSync(fileURLToPath(new URL("./fixtures/tirion-result-step-limit.json", import.meta.url)), "utf8"),
) as TirionResultFile;
const CANCELLED_FILE = JSON.parse(
  readFileSync(fileURLToPath(new URL("./fixtures/tirion-result-cancelled.json", import.meta.url)), "utf8"),
) as TirionResultFile;

const GOOD: JudgeInput = {
  status: "succeeded",
  failure: null,
  startFailure: null,
  file: GOOD_FILE,
  writtenHere: true,
  sessionRefusal: null,
  maxRequests: 60,
  fenceRan: true,
};

describe("judge", () => {
  it("a run that cannot start fails with the supervisor's error", () => {
    const judged = judge({ ...GOOD, status: null, failure: "no such file" });
    expect(judged.result).toBe("failed");
    expect(judged.sentence).toBe("The supervisor could not run Tirion: no such file");
  });

  it("a tirion that could not be spawned is named with the launcher's error", () => {
    const judged = judge({ ...GOOD, status: "failed", startFailure: "spawn ENOENT" });
    expect(judged.result).toBe("failed");
    expect(judged.sentence).toBe("Tirion could not be started: spawn ENOENT");
  });

  it("the time limit is its own verdict", () => {
    const judged = judge({ ...GOOD, status: "timed_out" });
    expect(judged.result).toBe("timed_out");
    expect(judged.sentence).toBe("Tirion ran into the time limit; the process group is stopped.");
  });

  it("a cancelled run is a failure", () => {
    const judged = judge({ ...GOOD, status: "cancelled" });
    expect(judged.result).toBe("failed");
    expect(judged.sentence).toBe("The run was cancelled before it finished.");
  });

  it("a result that is not of this turn decides nothing", () => {
    const missing = judge({ ...GOOD, file: null });
    expect(missing.result).toBe("failed");
    expect(missing.sentence).toMatch(/no readable result of this run/);
    const stale = judge({ ...GOOD, writtenHere: false });
    expect(stale.result).toBe("failed");
    expect(stale.sentence).toMatch(/no readable result of this run/);
  });

  it("a lost session is refused with the gate's sentence", () => {
    const judged = judge({ ...GOOD, sessionRefusal: "Tirion lost its earlier session." });
    expect(judged.result).toBe("failed");
    expect(judged.sentence).toBe("Tirion lost its earlier session.");
  });

  it("the fail-on-ask wall is named with its count", () => {
    const judged = judge({ ...GOOD, file: { ...GOOD_FILE, permissions: { denied: 2 } } });
    expect(judged.result).toBe("failed");
    expect(judged.sentence).toBe("Tirion was refused 2 times by the fail-on-ask permission.");
  });

  it("a permission stop is named", () => {
    const judged = judge({
      ...GOOD,
      file: { ...GOOD_FILE, stop_reason: "stopped_by_permission" },
    });
    expect(judged.result).toBe("failed");
    expect(judged.sentence).toBe("Tirion stopped on a permission: stopped_by_permission.");
  });

  it("the step limit is a limit, not a failure", () => {
    const byOutcome = judge({
      ...GOOD,
      file: { ...GOOD_FILE, outcome: { status: "incomplete", reason: "step_limit" } },
    });
    expect(byOutcome.result).toBe("limit");
    expect(byOutcome.sentence).toBe("Tirion used its steps up before it finished.");
    const byIncomplete = judge({ ...GOOD, file: { ...GOOD_FILE, incomplete: { reason: "step_limit" } } });
    expect(byIncomplete.result).toBe("limit");
  });

  it("tirion's own time limit is a time-out, ours is a cancel", () => {
    const own = judge({
      ...GOOD,
      file: { ...GOOD_FILE, outcome: { status: "cancelled" }, exit_code: 143 },
    });
    expect(own.result).toBe("timed_out");
    expect(own.sentence).toBe("Tirion ran into its own time limit.");
    const ours = judge({
      ...GOOD,
      status: "cancelled",
      file: { ...GOOD_FILE, outcome: { status: "cancelled" }, exit_code: 143 },
    });
    expect(ours.result).toBe("failed");
    expect(ours.sentence).toBe("The run was cancelled before it finished.");
  });

  it("reads the measured step-limit result", () => {
    const judged = judge({ ...GOOD, file: STEP_LIMIT_FILE, status: "failed" });
    expect(judged.result).toBe("limit");
    expect(judged.sentence).toBe("Tirion used its steps up before it finished.");
  });

  it("reads the measured cancelled result", () => {
    const judged = judge({ ...GOOD, file: CANCELLED_FILE, status: "failed" });
    expect(judged.result).toBe("timed_out");
    expect(judged.sentence).toBe("Tirion ran into its own time limit.");
  });

  it("an outcome that is not completed is named", () => {
    const cancelled = judge({ ...GOOD, file: { ...GOOD_FILE, outcome: { status: "cancelled" } } });
    expect(cancelled.result).toBe("failed");
    expect(cancelled.sentence).toBe("Tirion's outcome is cancelled.");
    const withoutOutcome: TirionResultFile = { ...GOOD_FILE };
    delete withoutOutcome.outcome;
    const absent = judge({ ...GOOD, file: withoutOutcome });
    expect(absent.sentence).toBe("Tirion's outcome is unknown.");
  });

  it("a classification that is not success is named", () => {
    const cancelled = judge({
      ...GOOD,
      file: { ...GOOD_FILE, exit_classification: "cancelled" },
    });
    expect(cancelled.result).toBe("failed");
    expect(cancelled.sentence).toBe("Tirion reported cancelled.");
    const withoutClassification: TirionResultFile = { ...GOOD_FILE };
    delete withoutClassification.exit_classification;
    const absent = judge({ ...GOOD, file: withoutClassification });
    expect(absent.sentence).toBe("Tirion reported no classification.");
  });

  it("an exit code is named", () => {
    const judged = judge({ ...GOOD, file: { ...GOOD_FILE, exit_code: 3 } });
    expect(judged.result).toBe("failed");
    expect(judged.sentence).toBe("Tirion left exit code 3.");
  });

  it("a failed status is named when the file looks good", () => {
    const judged = judge({ ...GOOD, status: "failed" });
    expect(judged.result).toBe("failed");
    expect(judged.sentence).toBe("The supervisor reported failed.");
  });

  it("the request limit comes from the counts", () => {
    const judged = judge({
      ...GOOD,
      file: { ...GOOD_FILE, usage: { turn: { provider_request_attempts: 60 } } },
    });
    expect(judged.result).toBe("limit");
    expect(judged.sentence).toBe("Tirion used its 60 model requests.");
  });

  it("tools without a fence line never count", () => {
    const judged = judge({ ...GOOD, fenceRan: false });
    expect(judged.result).toBe("failed");
    expect(judged.sentence).toBe("The fence did not run, so nothing of this turn counts.");
    const quiet = judge({ ...GOOD, fenceRan: false, file: { ...GOOD_FILE, tools: { calls: 0 } } });
    expect(quiet.result).toBe("finished");
  });

  it("everything in order is finished", () => {
    const judged = judge(GOOD);
    expect(judged.result).toBe("finished");
    expect(judged.sentence).toBe("Tirion finished and wrote its result.");
  });

  it("the first rule that speaks decides", () => {
    const judged = judge({
      ...GOOD,
      file: { ...GOOD_FILE, permissions: { denied: 2 }, outcome: { status: "cancelled" } },
    });
    expect(judged.sentence).toBe("Tirion was refused 2 times by the fail-on-ask permission.");
  });
});
