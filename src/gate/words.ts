// Part 4.4: the refusal in plain words. Every failing condition becomes its
// own text: what was measured, what the limit is, and where the copies or the
// uncovered lines are. Issue text is quoted, never acted on.

import type { DuplicationBlock, DuplicationGroup, GateCondition, GateResult, SonarIssue } from "./sonar.ts";

export type RefusalDetails = {
  // The open issues of the pull request, from issues().
  issues?: readonly SonarIssue[];
  // The duplication blocks of the pull request's files, from duplicatedBlocks().
  duplications?: readonly DuplicationGroup[];
};

// Which rating belongs to which aspect, and which issues caused it.
const RATINGS: Record<string, { aspect: string; type: string }> = {
  new_reliability_rating: { aspect: "reliability", type: "BUG" },
  new_security_rating: { aspect: "security", type: "VULNERABILITY" },
  new_maintainability_rating: { aspect: "maintainability", type: "CODE_SMELL" },
};

// A component is "project:path"; the words speak of the path alone.
function filePathOf(component: string): string {
  const colon = component.indexOf(":");
  if (colon > 0 && !component.slice(0, colon).includes("/")) return component.slice(colon + 1);
  return component;
}

// 1 to 5 becomes A to E; anything else is said as it came.
function ratingLetter(actual: string): string {
  const value = Number(actual);
  if (Number.isInteger(value) && value >= 1 && value <= 5) {
    return ["A", "B", "C", "D", "E"][value - 1] ?? actual;
  }
  return actual;
}

// "lines 210 to 240 of a.tsx"
function spanOf(block: DuplicationBlock): string {
  return `lines ${block.from} to ${block.from + block.size - 1} of ${block.file}`;
}

// The biggest copied pair in the answer, if any.
function largestPair(
  groups: readonly DuplicationGroup[],
): { a: DuplicationBlock; b: DuplicationBlock } | null {
  let best: { a: DuplicationBlock; b: DuplicationBlock; size: number } | null = null;
  for (const group of groups) {
    const a = group.blocks[0];
    const b = group.blocks[1];
    if (a === undefined || b === undefined) continue;
    if (best === null || a.size > best.size) best = { a, b, size: a.size };
  }
  return best === null ? null : { a: best.a, b: best.b };
}

function sentencesFor(condition: GateCondition, details: RefusalDetails): string {
  const actual = condition.actual;
  const limit = condition.limit;
  if (actual === undefined || limit === undefined) {
    return `The gate failed on ${condition.metric}: the value is ${actual ?? "missing"}, the limit is ${limit ?? "missing"}.`;
  }
  const rating = RATINGS[condition.metric];
  if (rating !== undefined) {
    let sentence = `The new code's ${rating.aspect} rating is ${ratingLetter(actual)}, not A.`;
    for (const issue of details.issues ?? []) {
      if (issue.type !== rating.type) continue;
      const place =
        issue.line === null
          ? filePathOf(issue.component)
          : `${filePathOf(issue.component)} line ${issue.line}`;
      sentence += ` At ${place}: "${issue.message}".`;
    }
    return sentence;
  }
  if (condition.metric === "new_duplicated_lines_density") {
    let sentence = `${actual}% of your new lines are copies of other lines. The limit is ${limit}%.`;
    const pair = largestPair(details.duplications ?? []);
    if (pair !== null) {
      sentence += ` The largest: ${spanOf(pair.a)} are the same as ${spanOf(pair.b)}.`;
    }
    return sentence;
  }
  if (condition.metric === "new_coverage") {
    return `${actual}% of your new lines are covered by tests. The limit is ${limit}%.`;
  }
  if (condition.metric === "new_security_hotspots_reviewed") {
    return `Only ${actual}% of the new security hotspots were reviewed. The limit is ${limit}%.`;
  }
  // An unknown condition keeps its name, value and limit.
  return `The gate failed on ${condition.metric}: the value is ${actual}, the limit is ${limit}.`;
}

// One text per failing condition. A gate that did not refuse says nothing.
export function refusalWords(gate: GateResult, details: RefusalDetails = {}): string[] {
  if (gate.state !== "refused") return [];
  return gate.conditions
    .filter((condition) => condition.status !== "OK")
    .map((condition) => sentencesFor(condition, details));
}
