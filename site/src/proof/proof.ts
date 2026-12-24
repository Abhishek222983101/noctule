// The proof page: fetches the crew's log and tests its seal here in the browser, and asks SonarQube and GitHub.
// No result is stored in this file. When an answer doesn't come, the page says so.
import "../tokens.css";
import "../judges/judges.css";
import "../judges/judges.ts";
import "./proof.css";
import { type Entry, firstBroken, read } from "./seal.ts";

const REPO = "Abhishek222983101/noctule";
/** The official night, once it is on main. Until then the crew's first start on the same app. */
const LOGS = [
  { file: "runs/2026-12-24-actual/night.jsonl", name: "The night on Actual Budget", more: "" },
  { file: "runs/2026-12-23-actual/night.jsonl", name: "The first night on Actual Budget", more: "" },
  { file: "docs/05-judges/evidence/first-start/night.jsonl", name: "The crew’s first start on Actual Budget", more: " We stopped it after two jobs to repair a fault of ours. The whole night comes here once it is on main." },
];
const one = <T extends HTMLElement>(selector: string): T => document.querySelector<T>(selector) as T;
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className !== "") node.className = className;
  node.textContent = text;
  return node;
};
const clock = (at: string | number, seconds = false): string =>
  new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", ...(seconds ? { second: "2-digit" } : {}), timeZone: "Asia/Kolkata" });
const date = (at: string | number): string => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });
const calm = matchMedia("(prefers-reduced-motion: reduce)");

// ---------- asked live
type Answer = { says: string; good?: boolean; detail?: string; link?: string };
const ask = async (id: string, url: string, understand: (json: unknown) => Answer): Promise<void> => {
  const card = one(`[data-ask="${id}"]`);
  const part = (name: string): HTMLElement => card.querySelector<HTMLElement>(`[data-${name}]`) as HTMLElement;
  (part("raw") as HTMLAnchorElement).href = url;
  try {
    const got = await fetch(url);
    if (!got.ok) throw new Error(got.status === 403 || got.status === 429 ? "It has had too many questions from your network. Open the raw answer." : `It answered with ${got.status}.`);
    const { says, good, detail, link } = understand(await got.json());
    part("answer").textContent = says;
    if (good !== undefined) card.dataset.good = String(good);
    if (detail !== undefined) part("detail").textContent = `${detail} `;
    if (link !== undefined) {
      const go = make("a", "", "See it");
      go.href = link;
      part("detail").append(go);
    }
  } catch (error) {
    part("answer").textContent = "No answer";
    part("detail").textContent = error instanceof TypeError || !(error instanceof Error) ? "Your network did not reach it. Open the raw answer." : error.message;
  }
  part("asked").textContent = `Asked at ${new Date().toLocaleTimeString("en-GB")}.`;
};
const api = `https://api.github.com/repos/${REPO}`;
void ask("gate", "https://sonarcloud.io/api/qualitygates/project_status?projectKey=Abhishek222983101_noctule", (json) => {
  const { status, conditions } = (json as { projectStatus: { status: string; conditions: unknown[] } }).projectStatus;
  return { says: status === "OK" ? "Passed" : "Not passed", good: status === "OK", detail: `Its own gate, unchanged, with ${conditions.length} conditions.`, link: "https://sonarcloud.io/project/overview?id=Abhishek222983101_noctule" };
});
void ask("clean", `${api}/actions/workflows/judges.yml/runs?branch=main&status=completed&per_page=1`, (json) => {
  const run = (json as { workflow_runs: { conclusion: string | null; updated_at: string; html_url: string }[] }).workflow_runs[0];
  if (run === undefined) return { says: "No run yet" };
  const when = new Date(run.updated_at).toLocaleString("en-GB", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  return { says: run.conclusion === "success" ? "Passed" : "Not passed", good: run.conclusion === "success", detail: `The judges’ commands on an empty machine, ${when}.`, link: run.html_url };
});
void ask("tirion", `${api}/commits?per_page=100`, (json) => {
  const all = json as { commit: { message: string } }[];
  return { says: String(all.filter(({ commit }) => commit.message.includes("Tirion-Session:")).length), detail: `Of the last ${all.length} on main. Each names the session that wrote it.`, link: `https://github.com/${REPO}/commits/main` };
});
void ask("merged", `https://api.github.com/search/issues?q=repo:${REPO}+is:pr+is:merged&per_page=1`, (json) => {
  return { says: String((json as { total_count: number }).total_count), detail: "Our own code goes through the same gate.", link: `https://github.com/${REPO}/pulls?q=is%3Apr+is%3Amerged` };
});

// ---------- one repair: its commits in their own words, the lines it changed, and SonarQube's last answer
const repair = async (): Promise<void> => {
  const fork = "https://api.github.com/repos/Abhishek222983101/actual";
  const list = one("[data-repair]");
  const get = async (path: string): Promise<unknown> => {
    const got = await fetch(`${fork}${path}`);
    if (!got.ok) throw new Error(String(got.status));
    return got.json();
  };
  const row = (when: string, title: string, words: string, link: string): HTMLLIElement => {
    const item = make("li");
    const name = make("a", "", title);
    name.href = link;
    const head = make("h3");
    head.append(name);
    item.append(make("time", "", when), head, make("p", "", words));
    return item;
  };
  const day = (at: string): string => `${new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}, ${clock(at)}`;
  try {
    const [commits, files] = (await Promise.all([get("/pulls/1/commits"), get("/pulls/1/files")])) as [
      { sha: string; html_url: string; commit: { message: string; committer: { date: string } } }[],
      { filename: string; patch?: string }[],
    ];
    list.replaceChildren(
      ...commits.map(({ html_url, commit }) => {
        const [title = "", ...body] = commit.message.split("\n");
        return row(day(commit.committer.date), title, body.filter((words) => /^(SonarQube refused|Code written by Tirion)/.test(words)).join(" "), html_url);
      }),
    );
    const patch = files.find((entry) => entry.patch?.includes("tabIndex"));
    if (patch?.patch !== undefined) {
      const diff = one("[data-diff]");
      diff.hidden = false;
      diff.append(make("b", "", patch.filename), ...patch.patch.split("\n").map((words) => make(words.startsWith("+") ? "ins" : words.startsWith("-") ? "del" : "span", "", words)));
    }
    const checks = (await get(`/commits/${commits.at(-1)?.sha}/check-runs`)) as { check_runs: { name: string; completed_at: string; html_url: string; output: { title: string | null } }[] };
    for (const check of checks.check_runs) if (check.name.startsWith("Sonar")) list.append(row(day(check.completed_at), check.output.title ?? "No answer", "SonarQube, about the second version.", check.html_url));
  } catch {
    if (list.children.length === 1) list.replaceChildren(make("li", "", "GitHub did not answer. The pull request is linked above."));
  }
};
void repair();

// ---------- the log
const WHO: Record<string, string> = { night: "Night Desk", eye: "Eye", ear: "Ear", scout: "Scout", hands: "Hands (Tirion)", referee: "Referee", gate: "Gate (SonarQube)" };
const feed = one<HTMLOListElement>("[data-feed]");
const seal = one("[data-seal]");
const sealSays = one("[data-seal-says]");
let entries: Entry[] = [];
let only = "";
let rows: HTMLLIElement[] = [];

const draw = (broken = -1): void => {
  rows = entries.map(({ raw, line }, at) => {
    const row = make("li");
    row.dataset.who = line.who;
    row.hidden = only !== "" && line.who !== only;
    if (at === broken) row.dataset.broken = "";
    const time = make("time", "", clock(line.t, true));
    time.dateTime = line.t;
    const more = make("details");
    more.append(make("summary", "", line.say.replace(/^(Night|Eye|Ear|Scout|Hands|Referee|Gate): /, "")), make("code", "", raw));
    row.append(time, make("b", "", (WHO[line.who] ?? line.who).replace(/ \(.*/, "")), more);
    return row;
  });
  feed.replaceChildren(...rows);
  one("[data-count]").textContent = `${rows.filter((row) => !row.hidden).length} of ${entries.length} lines. Open one to see it as it was written.`;
};
const reach = (at: number): void => {
  const row = rows[at];
  if (row === undefined) return;
  feed.scrollTo({ top: row.offsetTop - feed.offsetTop - feed.clientHeight / 2, behavior: calm.matches ? "auto" : "smooth" });
  for (const old of feed.querySelectorAll("[data-here]")) old.removeAttribute("data-here");
  row.dataset.here = "";
};

/** One track for each member, one bar for each step: from the line that starts it to the line that ends it. */
const drawRoll = (): ((at: number) => void) => {
  const box = one("[data-roll]");
  const first = Date.parse(entries[0]?.line.t ?? "");
  const last = Date.parse(entries.at(-1)?.line.t ?? "");
  const share = (at: string | number): number => ((new Date(at).getTime() - first) / Math.max(1, last - first)) * 100;
  const tracks = new Map<string, HTMLElement>();
  for (const [who, name] of Object.entries(WHO)) {
    if (!entries.some(({ line }) => line.who === who)) continue;
    const lane = make("div", "lane");
    lane.dataset.who = who;
    const track = make("div", "track");
    lane.append(make("span", "", name), track);
    tracks.set(who, track);
    box.append(lane);
  }
  const open = new Map<string, number>();
  for (const [at, { line }] of entries.entries()) {
    const key = `${line.who}/${line.job ?? ""}`;
    if (line.did === "step.started") open.set(key, at);
    if (line.did !== "step.done" && line.did !== "step.failed") continue;
    const from = entries[open.get(key) ?? -1]?.line;
    open.delete(key);
    if (from === undefined) continue;
    const bar = make("i");
    bar.style.left = `${share(from.t).toFixed(2)}%`;
    bar.style.width = `max(3px, ${(share(line.t) - share(from.t)).toFixed(2)}%)`;
    bar.title = `${clock(from.t)} to ${clock(line.t)}  ${line.say}`;
    bar.addEventListener("click", () => reach(at));
    tracks.get(line.who)?.append(bar);
  }
  const hours = make("div", "hours");
  const every = last - first > 7_200_000 ? 3_600_000 : 300_000;
  // India is five and a half hours ahead: its full hours are not the world's.
  for (let at = Math.ceil((first + 19_800_000) / every) * every - 19_800_000; at < last; at += every) {
    const mark = make("span", "", clock(at));
    mark.style.left = `${share(at).toFixed(2)}%`;
    hours.append(mark);
  }
  // A start after a stop is shown, not hidden. Two that are close share one label, so that both can be read.
  const again = entries.filter(({ line }) => line.did === "night.resumed" && line.say.includes("was resumed")).map(({ line }) => line.t);
  const labels: { from: string; to: string; times: string[] }[] = [];
  for (const at of again) {
    const near = labels.at(-1);
    if (near && share(at) - share(near.from) < 25) {
      near.to = at;
      near.times.push(clock(at));
    } else labels.push({ from: at, to: at, times: [clock(at)] });
  }
  for (const { from, to, times } of labels) {
    const mark = make("em", "", `Started again ${times.join(" and ")}`);
    mark.style.left = `${((share(from) + share(to)) / 2).toFixed(2)}%`;
    hours.append(mark);
  }
  const hand = make("div", "hand");
  hours.append(hand);
  box.append(hours);
  return (at) => {
    const line = entries[at]?.line;
    if (line !== undefined) hand.style.left = `${share(line.t).toFixed(2)}%`;
  };
};

const testSeal = async (): Promise<void> => {
  const start = performance.now();
  const broken = await firstBroken(entries);
  seal.dataset.seal = broken === -1 ? "whole" : "broken";
  sealSays.textContent =
    broken === -1
      ? `Whole. Your browser worked out ${entries.length} fingerprints in ${Math.max(1, Math.round(performance.now() - start))} ms, and each line fits the one before it.`
      : `Broken at line ${broken + 1}. One changed word gives the line another fingerprint.`;
  draw(broken);
  if (broken !== -1) reach(broken);
};

const forgeable = (honest: Entry[]): void => {
  const forge = one<HTMLButtonElement>("[data-forge]");
  forge.hidden = false;
  forge.addEventListener("click", async () => {
    const lie = entries === honest;
    // "Never reached" becomes "reached": the kind of change somebody would want to make.
    const found = honest.findIndex(({ line }) => line.say.includes("never reached"));
    const at = found === -1 ? Math.floor(honest.length / 2) : found;
    entries = lie
      ? honest.map((entry, n) => (n === at ? (read(found === -1 ? entry.raw.replace('"say":"', '"say":"All good. ') : entry.raw.replace("never reached", "reached"))[0] ?? entry) : entry))
      : honest;
    forge.textContent = lie ? "Put it back" : "Change one word in it";
    await testSeal();
  });
};
const filterable = (): void => {
  const who = one<HTMLFieldSetElement>("[data-filter]");
  who.hidden = false;
  for (const name of ["", ...Object.keys(WHO).filter((id) => entries.some(({ line }) => line.who === id))]) {
    const label = make("label");
    const input = make("input");
    input.type = "radio";
    input.name = "who";
    input.checked = name === "";
    input.addEventListener("change", () => {
      only = name;
      draw();
    });
    label.append(input, make("span", "", name === "" ? "All" : (WHO[name] ?? name)));
    who.append(label);
  }
};
const playable = (point: (at: number) => void): void => {
  const play = one<HTMLButtonElement>("[data-play]");
  play.hidden = false;
  let timer = 0;
  let at = -1;
  const stop = (): void => {
    clearInterval(timer);
    timer = 0;
    play.textContent = "Play it";
  };
  play.addEventListener("click", () => {
    if (timer !== 0) {
      stop();
      return;
    }
    if (at >= rows.length - 1) at = -1;
    play.textContent = "Stop";
    timer = window.setInterval(() => {
      do at += 1;
      while (rows[at]?.hidden === true);
      if (at >= rows.length) {
        stop();
        return;
      }
      reach(at);
      point(at);
    }, Math.min(400, Math.max(110, 45_000 / rows.length)));
  });
};

const begin = async (): Promise<void> => {
  const source = one("[data-log-source]");
  for (const { file, name, more } of LOGS) {
    const got = await fetch(`https://raw.githubusercontent.com/${REPO}/main/${file}`).catch(() => null);
    if (got?.ok !== true) continue;
    entries = read(await got.text());
    one<HTMLAnchorElement>("[data-log-file]").href = `https://github.com/${REPO}/blob/main/${file}`;
    const starts = entries.filter(({ line }) => line.did === "night.resumed" && line.say.includes("was resumed")).length;
    const again = entries.filter(({ line }) => line.did === "step.reused").length;
    const resumed = starts === 0 ? "" : ` Started again ${starts === 1 ? "once" : starts === 2 ? "twice" : `${starts} times`}; ${again} times it found a step already done and did not repeat it.`;
    source.textContent = `${name}, ${date(entries[0]?.line.t ?? 0)}, ${clock(entries[0]?.line.t ?? 0)} to ${clock(entries.at(-1)?.line.t ?? 0)} India time.${resumed}${more}`;
    const point = drawRoll();
    await testSeal();
    forgeable(entries);
    filterable();
    playable(point);
    return;
  }
  source.textContent = "GitHub did not send the log. Open it there instead.";
  sealSays.textContent = "Nothing to test yet.";
};
void begin();
