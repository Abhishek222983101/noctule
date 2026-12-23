// Part 5.6a: the clean-up lane's SonarQube lead. All open issues of a public
// SonarQube Cloud project, read without a token, bugs and vulnerabilities
// first, and only in the folders tonight's routes run through. A half answer
// is a failure, never an empty list. See SYSTEM-ARCHITECTURE.md §16.

import { type JsonResponse, type RequestJsonOptions, requestJson } from "../gate/http.ts";

const BASE = "https://sonarcloud.io";
const PAGE_SIZE = 500;
// SonarQube Cloud refuses searches past ten thousand issues; asking for all of
// them cannot be finished, so it is an error, not a shorter list.
const ISSUES_CAP = 10_000;
const ISSUE_STATUSES = "OPEN,CONFIRMED";

export type SonarHttp = (url: string, options?: RequestJsonOptions) => Promise<JsonResponse>;

export type OpenIssuesOptions = {
  project: string;
  organization: string;
  // Only files under one of these paths are kept.
  folders: string[];
  // Test seam; the default speaks to sonarcloud.io with no token.
  http?: SonarHttp;
};

export type OpenIssue = {
  key: string;
  rule: string;
  message: string;
  severity: string;
  // BUG, VULNERABILITY or CODE_SMELL. Newer servers renamed "type" to
  // "quality"; either name is read.
  type: string;
  // The file inside the project, without the project prefix.
  file: string;
  line: number | null;
  url: string;
};

type Object = Record<string, unknown>;

function isObject(value: unknown): value is Object {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(row: Object, field: string, what: string): string {
  const value = row[field];
  if (typeof value !== "string" || value === "") throw new Error(`${what} has no ${field}`);
  return value;
}

function searchUrl(options: OpenIssuesOptions, page: number): string {
  const query = new URLSearchParams({
    componentKeys: options.project,
    organization: options.organization,
    issueStatuses: ISSUE_STATUSES,
    ps: String(PAGE_SIZE),
    p: String(page),
  });
  return `${BASE}/api/issues/search?${query.toString()}`;
}

// One row of issues. A row that cannot be read is a problem, never a gap.
function issueOf(row: unknown, project: string): OpenIssue {
  if (!isObject(row)) throw new Error("an issue in the answer is not an object");
  const key = text(row, "key", "an issue");
  const what = `the issue ${key}`;
  const rule = text(row, "rule", what);
  const message = text(row, "message", what);
  const severity = text(row, "severity", what);
  const type =
    typeof row.type === "string" && row.type !== ""
      ? row.type
      : text(row, "quality", `${what} (no type, no quality)`);
  const component = text(row, "component", what);
  const prefix = `${project}:`;
  const file = component.startsWith(prefix) ? component.slice(prefix.length) : component;
  const line = typeof row.line === "number" && Number.isInteger(row.line) ? row.line : null;
  const shown = encodeURIComponent(key);
  return {
    key,
    rule,
    message,
    severity,
    type,
    file,
    line,
    url: `${BASE}/project/issues?id=${encodeURIComponent(project)}&issues=${shown}&open=${shown}`,
  };
}

function kept(file: string, folders: string[]): boolean {
  return folders.some((folder) => {
    if (folder === "") return false;
    const path = folder.endsWith("/") ? folder : `${folder}/`;
    return file === folder.slice(0, -1) || file.startsWith(path);
  });
}

const SEVERITY_ORDER = ["BLOCKER", "CRITICAL", "MAJOR", "MINOR", "INFO"];

function rank(issue: OpenIssue): number[] {
  const opensTheNight = issue.type === "BUG" || issue.type === "VULNERABILITY" ? 0 : 1;
  const severity = SEVERITY_ORDER.indexOf(issue.severity);
  return [opensTheNight, severity === -1 ? SEVERITY_ORDER.length : severity];
}

function compare(a: OpenIssue, b: OpenIssue): number {
  const first = rank(a);
  const second = rank(b);
  for (let n = 0; n < first.length; n++) {
    const left = first[n] ?? 0;
    const right = second[n] ?? 0;
    if (left !== right) return left - right;
  }
  if (a.file !== b.file) return a.file < b.file ? -1 : 1;
  const lineA = a.line ?? Number.MAX_SAFE_INTEGER;
  const lineB = b.line ?? Number.MAX_SAFE_INTEGER;
  if (lineA !== lineB) return lineA - lineB;
  return a.key < b.key ? -1 : 1;
}

// All open and confirmed issues of the project, in the clean-up lane's order,
// narrowed to the given folders. Anything unreadable: thrown, never an empty
// list that would look like a clean project.
export async function openIssues(options: OpenIssuesOptions): Promise<OpenIssue[]> {
  const http = options.http ?? requestJson;
  const issues: OpenIssue[] = [];
  let total: number | null = null;
  let read = 0;
  for (let page = 1; ; page++) {
    const answer = await http(searchUrl(options, page), { headers: {} });
    if (answer.status !== 200) {
      throw new Error(`the issue search answered ${answer.status}`);
    }
    if (!isObject(answer.body) || !Array.isArray(answer.body.issues)) {
      throw new Error("the answer to the issue search has no issues");
    }
    if (total === null) {
      if (typeof answer.body.total !== "number" || !Number.isInteger(answer.body.total)) {
        throw new Error("the answer to the issue search has no total");
      }
      total = answer.body.total;
      if (total > ISSUES_CAP) {
        throw new Error(`the project has ${total} issues, more than SonarQube's cap of ${ISSUES_CAP}`);
      }
    }
    for (const row of answer.body.issues) {
      const issue = issueOf(row, options.project);
      read += 1;
      if (kept(issue.file, options.folders)) issues.push(issue);
    }
    if (read >= total) break;
  }
  return issues.sort(compare);
}
