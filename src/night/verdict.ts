// Part 5.2: the last word (docs/02-architecture/MODULES.md §9.11). The seven
// check results of one commit go through Omega's promotion kernel; every
// answer, refusals too, lands in a hash-chained ledger. An edited line is
// found by re-verifying the chain, and a commit decided once is never
// decided again: the same results give the same answer from the ledger.

import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  createGroundTruthContract,
  createGroundTruthReceipt,
  createPromotionLedger,
  decidePromotion,
  type GroundTruthCheckStatus,
  type GroundTruthContract,
  type GroundTruthReceipt,
  type GroundTruthSubject,
  type PromotionDecision,
  type PromotionRule,
} from "@future-agi/omega-core";
import { CHECKS, type CheckId } from "../canon.ts";
import type { CheckResult } from "../referee/result.ts";

// The verdict the Night Desk acts on: merge on "promote", nothing otherwise.
export type Verdict = {
  word: "promote" | "reject" | "needs_human";
  sentence: string;
  reasons: string[];
  entry: number;
};

// One check result, as the referee or the gate produced it. The caller may
// attach `who` (the crew member that ran it) and the `commit` it ran on; a
// result naming another commit is refused, and a pass graded by the maker of
// the fix (who "hands") is refused by the kernel itself.
export type JudgedResult = CheckResult & { who?: string; commit?: string };

export type DecideInput = {
  job: string;
  commit: string;
  results: readonly JudgedResult[];
  // The night folder: the results' evidence paths are relative to it, and a
  // pass whose proof is not on the disk is no pass.
  root: string;
  ledgerFile: string;
  // Injected ISO clock, so a test can decide twice at the same instant.
  now?: () => string;
};

export type LedgerCheck = {
  ok: boolean;
  checkedEntries: number;
  sentence: string;
};

const SUBJECT_KIND = "release";
const PRODUCER = "hands";
// One receipt per check; its id is the check id, which the seven-check rule
// counts. "unclear" is never passed: its receipt says oracle_insufficient.
const STATE_STATUS: Record<CheckResult["state"], GroundTruthCheckStatus> = {
  passed: "passed",
  failed: "failed",
  unclear: "oracle_insufficient",
};

const CONTRACT: GroundTruthContract = createGroundTruthContract({
  id: "noctule-opened-up",
  subjectKind: SUBJECT_KIND,
  requiredTrustTier: "strong",
  allowedOracleKinds: ["execution"],
});

// The verifier of a check is the member of the canon's `who` ("Ear + Referee"
// names two; the first one ran the check). The gate's own result arrives with
// who "gate".
export function whoOf(check: CheckId, saidWho?: string): string {
  if (saidWho !== undefined && saidWho.trim() !== "") {
    return saidWho.trim();
  }
  const row = CHECKS.find((one) => one.id === check);
  if (row === undefined) {
    throw new Error(`"${check}" is not one of the canon's checks`);
  }
  return (row.who.split("+")[0] ?? row.who).trim().toLowerCase();
}

function receiptOf(result: JudgedResult, subject: GroundTruthSubject): GroundTruthReceipt {
  return createGroundTruthReceipt({
    id: result.check,
    generatedAt: new Date().toISOString(),
    subject,
    contract: CONTRACT,
    verifier: {
      id: whoOf(result.check, result.who),
      kind: "execution",
      trustTier: "strong",
      independent: true,
    },
    checks: [
      {
        id: `${result.check}-ran`,
        status: STATE_STATUS[result.state],
        assertions: [`${result.check}: ${result.sentence}`],
        evidenceRefs: result.evidence,
        summary: result.sentence,
        metadata: { state: result.state },
      },
    ],
  });
}

// A pass is only a pass when its proof is on the disk under the night's
// folder: a result that passed with no evidence at all, or with an evidence
// file that is missing or empty, comes back "unclear" and names what is not
// there. Nothing else about the result is changed.
function proofOf(root: string, result: JudgedResult): JudgedResult {
  if (result.state !== "passed") return result;
  if (result.evidence.length === 0) {
    return { ...result, state: "unclear", sentence: `${result.check}: its proof is not there` };
  }
  for (const path of result.evidence) {
    let there = false;
    try {
      there = statSync(join(root, path)).size > 0;
    } catch {
      there = false;
    }
    if (!there) {
      return { ...result, state: "unclear", sentence: `${result.check}: its proof ${path} is not there` };
    }
  }
  return result;
}

// All seven canon checks must have run; a missing one is never a silent pass.
const SEVEN_CHECKS: PromotionRule = {
  id: "noctule-seven-checks",
  code: "missing_check",
  description: "All seven checks of the canon must have run.",
  evaluate: (context) => {
    const have = new Set(context.receipts.map((one) => one.id));
    const missing = CHECKS.map((one) => one.id).filter((id) => !have.has(id));
    if (missing.length > 0) {
      return {
        status: "fail",
        severity: "needs_human",
        message: `checks that did not run: ${missing.join(", ")}`,
      };
    }
    return { status: "pass", message: "all seven checks ran" };
  },
};

// Timing is not evidence: two runs of the same checks differ in ms, so the
// fingerprint over the answers alone says whether a decision already exists.
function fingerprintOf(results: readonly JudgedResult[]): string {
  const rows = results
    .map((one) => ({ check: one.check, state: one.state, sentence: one.sentence, evidence: one.evidence }))
    .sort((a, b) => (a.check < b.check ? -1 : a.check > b.check ? 1 : 0));
  return JSON.stringify(rows);
}

function reasonCodesOf(decision: PromotionDecision): string[] {
  const policy = decision.metadata?.promotionPolicy as { reasonCodes?: readonly string[] } | undefined;
  return [...(policy?.reasonCodes ?? [])];
}

// The verdict for a person, and for Tirion when it is sent back: which check
// said what. The kernel's own reason stays in the ledger.
function sentenceOf(word: Verdict["word"], commit: string, results: readonly JudgedResult[]): string {
  if (word === "promote") return `all seven checks passed on commit ${commit.slice(0, 7)}.`;
  const state = word === "reject" ? "failed" : "unclear";
  const said = results.filter((one) => one.state === state).map((one) => one.sentence);
  const missing = CHECKS.filter((row) => !results.some((one) => one.check === row.id)).map((row) => row.id);
  if (word === "needs_human" && missing.length > 0)
    said.push(`checks that did not run: ${missing.join(", ")}`);
  return said.length > 0
    ? said.join(" ")
    : `no check says why commit ${commit.slice(0, 7)} may not be merged.`;
}

function verdictOf(decision: PromotionDecision, entry: number, results: readonly JudgedResult[]): Verdict {
  const word = decision.decision;
  if (word !== "promote" && word !== "reject" && word !== "needs_human") {
    throw new Error(`the promotion kernel answered "${word}", which is not a verdict`);
  }
  const sentence = sentenceOf(word, decision.subject.id, results);
  return { word, sentence, reasons: reasonCodesOf(decision), entry };
}

type Marked = { job: string; results: string };

function markedMetadata(decision: PromotionDecision): Marked | undefined {
  const meta = decision.metadata?.noctule;
  if (typeof meta !== "object" || meta === null) return undefined;
  const { job, results } = meta as Partial<Marked>;
  if (typeof job !== "string" || typeof results !== "string") return undefined;
  return { job, results };
}

export function decide(input: DecideInput): Verdict {
  const { job, commit, root, ledgerFile } = input;
  const now = input.now ?? (() => new Date().toISOString());
  const seen = new Set<CheckId>();
  for (const result of input.results) {
    if (!CHECKS.some((one) => one.id === result.check)) {
      throw new Error(`"${result.check}" is not one of the canon's checks`);
    }
    if (seen.has(result.check)) {
      throw new Error(`the check "${result.check}" appears twice`);
    }
    seen.add(result.check);
    if (result.commit !== undefined && result.commit !== commit) {
      throw new Error(`the result of "${result.check}" is for commit ${result.commit}, not ${commit}`);
    }
  }
  // The proof is looked at before anything is written, so the fingerprint
  // and every receipt describe the results after it.
  const proofed = input.results.map((one) => proofOf(root, one));
  const ledger = createPromotionLedger(now, { filePath: ledgerFile });
  const fingerprint = fingerprintOf(proofed);
  const entries = ledger.list();
  for (const [position, entry] of entries.entries()) {
    const mark = markedMetadata(entry.decision);
    if (
      entry.decision.subject.id === commit &&
      mark !== undefined &&
      mark.job === job &&
      mark.results === fingerprint
    ) {
      return verdictOf(entry.decision, position + 1, proofed);
    }
  }
  const subject = { kind: SUBJECT_KIND, id: commit, metadata: { job } };
  const receipts = proofed.map((result) => receiptOf(result, subject));
  const decided = decidePromotion({
    subject,
    producer: { id: PRODUCER, kind: "agent" },
    receipts,
    contract: CONTRACT,
    customRules: [SEVEN_CHECKS],
    now,
  });
  ledger.record({
    ...decided,
    metadata: { ...decided.metadata, noctule: { job, results: fingerprint } },
  });
  return verdictOf(decided, ledger.list().length, proofed);
}

// The last word the ledger holds for one commit, read through the same ledger
// decide above wrote. The chain is checked first: a broken ledger is never a
// reason to merge, and a missing ledger is simply no verdict.
export function lastWord(ledgerFile: string, commit: string): Verdict["word"] | null {
  if (!existsSync(ledgerFile)) return null;
  const ledger = createPromotionLedger(() => new Date().toISOString(), { filePath: ledgerFile });
  const chain = ledger.verifyChain();
  if (!chain.valid) {
    const line = (chain.brokenAtSeq ?? 0) + 1;
    throw new Error(`the verdict ledger is broken: line ${line} (${chain.reason ?? "unknown"})`);
  }
  let word: Verdict["word"] | null = null;
  for (const entry of ledger.list()) {
    if (entry.decision.subject.id.toLowerCase() === commit.toLowerCase()) {
      word = verdictOf(entry.decision, 0, []).word;
    }
  }
  return word;
}

export function verifyVerdicts(ledgerFile: string): LedgerCheck {
  if (!existsSync(ledgerFile)) {
    return { ok: false, checkedEntries: 0, sentence: "the verdict ledger does not exist" };
  }
  const ledger = createPromotionLedger(() => new Date().toISOString(), { filePath: ledgerFile });
  const chain = ledger.verifyChain();
  if (chain.valid) {
    return {
      ok: true,
      checkedEntries: chain.checkedEntries,
      sentence: `all ${chain.checkedEntries} verdict lines verified`,
    };
  }
  const line = (chain.brokenAtSeq ?? 0) + 1;
  return {
    ok: false,
    checkedEntries: chain.checkedEntries,
    sentence: `line ${line} is the first broken one (${chain.reason ?? "unknown"})`,
  };
}
