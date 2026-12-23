// The doctor's checks: every finding ready and missing, dependencies that say
// "not checked" instead of counting twice, a hanging program ends by the
// limit, and a key never appears anywhere. Nothing here runs a real program,
// a real fetch or a real browser: doctor takes all of it injected.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  type DoctorOptions,
  type DoctorSettings,
  defaultFetch,
  defaultRun,
  doctor,
  type Finding,
  type RunProgram,
  type RunResult,
  tirionIsZero6,
} from "../src/doctor.ts";
import { boxImage } from "../src/senses/ear/orca.ts";

const GB = 1024 ** 3;

type Answer = { code: number | null; out: string };

function fakeRun(answers: Record<string, Answer>): RunProgram {
  return (file, args) => {
    const answer = answers[`${file} ${args.join(" ")}`];
    const result: RunResult = answer
      ? { ...answer, timedOut: false, err: "" }
      : { code: 1, timedOut: false, out: "", err: "" };
    return Promise.resolve(result);
  };
}

const APP_URL = "http://127.0.0.1:4173";

const folders: string[] = [];

function newApp(): string {
  const folder = mkdtempSync(join(tmpdir(), "doctor-app-"));
  folders.push(folder);
  writeFileSync(
    join(folder, "app.json"),
    JSON.stringify({
      id: "till",
      name: "Corner Till",
      url: APP_URL,
      shortcuts: [],
      edit: ["."],
      checks: [],
      bench: {
        folder: ".",
        start: ["node", "server.ts", "4173"],
        serves: "plain",
        root: ".",
        ready: "Corner Till",
        proof: "till.js",
      },
      fresh: { start: "/", ready: { text: "Oat milk" }, prepare: [{ click: "open-sales" }] },
    }),
  );
  mkdirSync(join(folder, "jobs"));
  writeFileSync(
    join(folder, "jobs", "till-open-sales.json"),
    JSON.stringify({
      id: "till-open-sales",
      goal: "Open the sales list",
      start: "/",
      ready: { text: "Oat milk" },
      mouse: [{ click: "open-sales" }],
      target: "open-sales",
      mustHear: ["sales"],
      finished: { screen: "/", shows: "sales-list" },
    }),
  );
  return folder;
}

afterEach(() => {
  while (folders.length > 0) {
    const folder = folders.pop();
    if (folder !== undefined) rmSync(folder, { recursive: true, force: true });
  }
});

const SETTINGS: DoctorSettings = {
  keyEnvs: ["NOCTULE_MODEL_KEY"],
  models: [
    {
      name: "hands",
      model: "z-ai/glm-5.3-flash",
      baseUrl: "https://api.example.test/v1",
      keyEnv: "NOCTULE_MODEL_KEY",
    },
  ],
  sonar: { project: "noctule_fork", organization: "noctule" },
  base: "master",
};

const TOOL_CALL = JSON.stringify({ choices: [{ message: { tool_calls: [{ id: "call_1" }] } }] });

function goodRun(app: string): RunProgram {
  return fakeRun({
    "git --version": { code: 0, out: "git version 2.45.0\n" },
    "docker ps": { code: 0, out: "CONTAINER ID IMAGE\n" },
    "gh auth status": { code: 0, out: "Logged in\n" },
    "tirion --version": { code: 0, out: "tirion 0.6.0.998+810b44006d6a\n" },
    "tirion --help": { code: 0, out: "Options: --hooks-config @<file>\n" },
    "which systemd-inhibit": { code: 0, out: "/usr/bin/systemd-inhibit\n" },
    [`git -C ${app} status --porcelain`]: { code: 0, out: "" },
    [`git -C ${app} rev-parse --abbrev-ref HEAD`]: { code: 0, out: "master\n" },
  });
}

async function readyOptions(app?: string): Promise<DoctorOptions> {
  const options: DoctorOptions = {
    settings: SETTINGS,
    env: { NOCTULE_MODEL_KEY: "k", GH_TOKEN: "t" },
    node: "22.11.0",
    diskFree: () => Promise.resolve(20 * GB),
    memoryFree: () => Promise.resolve(8 * GB),
    openChromium: () => Promise.resolve({ close: () => Promise.resolve() }),
    nightRunning: () => false,
    askModel: () => Promise.resolve({ status: 200, text: TOOL_CALL }),
    limits: { program: 2_000, browser: 2_000, fetch: 2_000, check: 4_000 },
  };
  if (app === undefined) return options;
  const base = goodRun(app);
  const image = await boxImage();
  const answers: Record<string, Answer> = {
    [`docker image inspect ${image}`]: { code: 0, out: "[]" },
  };
  options.app = app;
  options.run = (file, args, timeout) => {
    const key = `${file} ${args.join(" ")}`;
    const answer = answers[key];
    if (answer !== undefined) return Promise.resolve({ ...answer, timedOut: false, err: "" });
    return base(file, args, timeout);
  };
  options.fetch = (url: string) =>
    Promise.resolve(
      url.includes("/qualitygates/project_status?projectKey=")
        ? { status: 200, text: "{}" }
        : url === APP_URL
          ? { status: 200, text: "ok" }
          : null,
    );
  return options;
}

function byWhat(findings: Finding[], what: string): Finding {
  const finding = findings.find((row) => row.what === what);
  expect(finding, `no finding for ${what}`).toBeDefined();
  return finding as Finding;
}

describe("doctor", () => {
  it("every check is ready when the machine has everything", async () => {
    const app = newApp();
    const findings = await doctor(await readyOptions(app));
    expect(findings.length).toBe(19);
    expect(byWhat(findings, "models").found).toBe("z-ai/glm-5.3-flash answers with a tool call");
    for (const finding of findings) {
      expect(finding.state, `${finding.what}: ${finding.found}`).toBe("ready");
      expect(finding.fix, finding.what).toBe("");
    }
    expect(byWhat(findings, "Tirion").found).toContain("tirion 0.6.0.998+810b44006d6a");
    expect(byWhat(findings, "app checkout").found).toContain("on the base branch master");
    expect(byWhat(findings, "SonarQube").found).toContain("readable without a token");
  });

  it("a machine without the app still answers every machine check", async () => {
    const findings = await doctor(await readyOptions());
    expect(findings.length).toBe(14);
    expect(findings.find((finding) => finding.what === "app.json")).toBeUndefined();
  });

  it("the broken machine names each problem", async () => {
    const app = newApp();
    writeFileSync(join(app, "app.json"), "{ not json");
    const findings = await doctor({
      app,
      settings: SETTINGS,
      env: {},
      node: "20.1.0",
      run: fakeRun({
        "git --version": { code: 1, out: "" },
        "docker ps": { code: 1, out: "" },
        "tirion --version": { code: 0, out: "tirion 0.5.9\n" },
        "tirion --help": { code: 0, out: "Options: --session-id\n" },
        "gh auth status": { code: 1, out: "not logged in\n" },
        [`git -C ${app} status --porcelain`]: { code: 0, out: "" },
        [`git -C ${app} rev-parse --abbrev-ref HEAD`]: { code: 0, out: "master\n" },
      }),
      fetch: (url: string) =>
        Promise.resolve(
          url.includes("/qualitygates/project_status?projectKey=")
            ? { status: 403, text: "forbidden" }
            : { status: 500, text: "down" },
        ),
      diskFree: () => Promise.resolve(0.5 * GB),
      memoryFree: () => Promise.resolve(0.5 * GB),
      openChromium: () => Promise.reject(new Error("chromium is not installed")),
      nightRunning: () => true,
      askModel: () => Promise.resolve({ status: 400, text: "{}" }),
      limits: { program: 2_000, browser: 2_000, fetch: 2_000, check: 4_000 },
    });
    for (const what of [
      "Node",
      "git",
      "Docker",
      "Chromium",
      "Tirion",
      "Tirion hooks",
      "model key NOCTULE_MODEL_KEY",
      "GitHub",
      "SonarQube",
      "disk",
      "memory",
      "app.json",
    ]) {
      expect(byWhat(findings, what).state, what).toBe("missing");
      expect(byWhat(findings, what).fix, what).not.toBe("");
    }
    expect(byWhat(findings, "Tirion").found).toContain("0.5.9");
    expect(byWhat(findings, "SonarQube").found).toContain("403");
    expect(byWhat(findings, "models").state).toBe("warning");
    expect(byWhat(findings, "models").found).toBe("not checked, because the key is missing");
    expect(byWhat(findings, "night lock").state).toBe("warning");
    expect(byWhat(findings, "night lock").found).toContain("not checked, because app.json is missing");
    expect(byWhat(findings, "app page").state).toBe("warning");
    expect(byWhat(findings, "app page").found).toContain("not checked, because app.json is missing");
    expect(byWhat(findings, "job cards").state).toBe("ready");
  });

  it("a check that hangs on a failed one says not checked, and is not counted again", async () => {
    const app = newApp();
    const findings = await doctor({
      ...(await readyOptions(app)),
      appProblem: 'no app named "nope"; the apps are actual',
    });
    for (const what of ["app.json", "job cards", "app checkout", "app page", "night lock"]) {
      expect(byWhat(findings, what).state, what).toBe("warning");
      expect(byWhat(findings, what).found, what).toContain("not checked, because no app named");
      expect(byWhat(findings, what).fix, what).toBe("");
    }
    const counted = findings.filter((finding) => finding.state === "missing");
    expect(counted).toEqual([]);
  });

  it("a broken app.json holds the page, the checkout and the lock, but not the cards", async () => {
    const app = newApp();
    writeFileSync(join(app, "app.json"), "{ not json");
    const findings = await doctor(await readyOptions(app));
    expect(byWhat(findings, "app.json").state).toBe("missing");
    expect(byWhat(findings, "app.json").found).toContain("not JSON");
    expect(byWhat(findings, "job cards").state).toBe("ready");
    for (const what of ["app checkout", "app page", "night lock"]) {
      expect(byWhat(findings, what).state, what).toBe("warning");
      expect(byWhat(findings, what).found, what).toContain("not checked, because app.json is missing");
    }
  });

  it("missing settings is its own finding, and the checks that hang on it are not counted", async () => {
    const app = newApp();
    const base = await readyOptions(app);
    delete base.settings;
    const findings = await doctor({
      ...base,
      settingsBecause: "noctule.config.json is missing",
      env: { GH_TOKEN: "t" },
    });
    expect(byWhat(findings, "settings").state).toBe("missing");
    expect(byWhat(findings, "settings").fix).toContain("noctule.config.json");
    expect(byWhat(findings, "model key").state).toBe("warning");
    expect(byWhat(findings, "model key").found).toContain(
      "not checked, because noctule.config.json is missing",
    );
    expect(byWhat(findings, "SonarQube").state).toBe("warning");
    expect(byWhat(findings, "app checkout").state).toBe("warning");
    expect(byWhat(findings, "app page").state).toBe("ready");
    const counted = findings.filter((finding) => finding.state === "missing");
    expect(counted.map((finding) => finding.what)).toEqual(["settings"]);
  });

  it.each([
    ["on the repair's branch", "rev-parse --abbrev-ref HEAD", "noctule/budget-fold-group\n"],
    ["with half a repair in it", "status --porcelain", " M src/SidebarGroup.tsx\n"],
  ])("a carried-on night takes the checkout %s", async (_what, command, out) => {
    const app = newApp();
    const base = goodRun(app);
    const options = {
      ...(await readyOptions(app)),
      run: (file: string, args: string[], timeout: number) =>
        `${file} ${args.join(" ")}` === `git -C ${app} ${command}`
          ? Promise.resolve({ code: 0, timedOut: false, out, err: "" })
          : base(file, args, timeout),
    };
    expect(byWhat(await doctor(options), "app checkout").state).toBe("missing");
    const carried = byWhat(await doctor({ ...options, carryingOn: true }), "app checkout");
    expect(carried.state).toBe("ready");
    expect(carried.found).toContain("the night goes on from there");
  });

  it("the checkout on a branch that is not the base is named with the fix", async () => {
    const app = newApp();
    const base = goodRun(app);
    const findings = await doctor({
      ...(await readyOptions(app)),
      run: (file, args, timeout) => {
        const key = `${file} ${args.join(" ")}`;
        if (key === `git -C ${app} rev-parse --abbrev-ref HEAD`) {
          return Promise.resolve({ code: 0, timedOut: false, out: "develop\n", err: "" });
        }
        return base(file, args, timeout);
      },
    });
    expect(byWhat(findings, "app checkout").state).toBe("missing");
    expect(byWhat(findings, "app checkout").found).toContain("not on the base branch master");
    expect(byWhat(findings, "app checkout").fix).toContain("switch master");
  });

  it("memory between 1.5 GB and 5 GB is a warning, and the disk never advises rm -rf", async () => {
    const app = newApp();
    const findings = await doctor({
      ...(await readyOptions(app)),
      memoryFree: () => Promise.resolve(3 * GB),
      diskFree: () => Promise.resolve(0.5 * GB),
    });
    expect(byWhat(findings, "memory").state).toBe("warning");
    expect(byWhat(findings, "memory").fix).toContain("5 GB");
    expect(byWhat(findings, "disk").state).toBe("missing");
    expect(byWhat(findings, "disk").fix).toBe("Free at least 1 GB of disk space.");
  });

  it("the Orca image and sleep can only warn, never stop the night", async () => {
    const app = newApp();
    const base = goodRun(app);
    const findings = await doctor({
      ...(await readyOptions(app)),
      run: (file, args, timeout) => {
        const key = `${file} ${args.join(" ")}`;
        if (key === "which systemd-inhibit" || key === "which caffeinate") {
          return Promise.resolve({ code: 1, timedOut: false, out: "", err: "" });
        }
        if (key.startsWith("docker image inspect")) {
          return Promise.resolve({ code: 1, timedOut: false, out: "", err: "" });
        }
        return base(file, args, timeout);
      },
    });
    expect(byWhat(findings, "Orca image").state).toBe("warning");
    expect(byWhat(findings, "Orca image").fix).toContain("first listening");
    expect(byWhat(findings, "sleep").state).toBe("warning");
  });

  it("a program that hangs ends by the limit as a missing finding", async () => {
    const app = newApp();
    const base = goodRun(app);
    const findings = await doctor({
      ...(await readyOptions(app)),
      limits: { program: 60, browser: 2_000, fetch: 2_000, check: 4_000 },
      run: (file, args, timeout) => {
        const key = `${file} ${args.join(" ")}`;
        if (key === "git --version") return new Promise<RunResult>(() => {});
        return base(file, args, timeout);
      },
    });
    expect(byWhat(findings, "git").state).toBe("missing");
    expect(byWhat(findings, "git").found).toContain("did not finish in time");
  });

  it("the model key is never printed anywhere", async () => {
    const app = newApp();
    const findings = await doctor({
      ...(await readyOptions(app)),
      env: { NOCTULE_MODEL_KEY: "SECRET-KEY-VALUE-42", GH_TOKEN: "t" },
    });
    expect(byWhat(findings, "model key NOCTULE_MODEL_KEY").state).toBe("ready");
    expect(JSON.stringify(findings)).not.toContain("SECRET-KEY-VALUE-42");
  });

  it("a token is enough for GitHub even when gh has no login", async () => {
    const app = newApp();
    const base = goodRun(app);
    const findings = await doctor({
      ...(await readyOptions(app)),
      run: (file, args, timeout) => {
        const key = `${file} ${args.join(" ")}`;
        if (key === "gh auth status") return Promise.resolve({ code: 1, timedOut: false, out: "", err: "" });
        return base(file, args, timeout);
      },
    });
    expect(byWhat(findings, "GitHub").state).toBe("ready");
  });

  it("Tirion's version is judged by major and minor only", () => {
    expect(tirionIsZero6("tirion 0.6.0.998+810b44006d6a")).toBe(true);
    expect(tirionIsZero6("tirion 0.6.12")).toBe(true);
    expect(tirionIsZero6("tirion 0.5.9")).toBe(false);
    expect(tirionIsZero6("tirion 1.6.0")).toBe(false);
    expect(tirionIsZero6("tirion")).toBe(false);
  });

  it("a model without its key is not checked, and a wrong answer is never a pass", async () => {
    const app = newApp();
    const findings = await doctor({
      ...(await readyOptions(app)),
      env: { GH_TOKEN: "t" },
    });
    expect(byWhat(findings, "models").state).toBe("warning");
    expect(byWhat(findings, "models").found).toBe("not checked, because the key is missing");
  });

  it("each wrong model answer gets its own sentence", async () => {
    const app = newApp();
    const findings = await doctor({
      ...(await readyOptions(app)),
      askModel: (url, body) => {
        void body;
        expect(url).toBe("https://api.example.test/v1/chat/completions");
        return Promise.resolve({ status: 200, text: JSON.stringify({ choices: [{ message: {} }] }) });
      },
    });
    expect(byWhat(findings, "models").state).toBe("missing");
    expect(byWhat(findings, "models").found).toContain("gave no tool call at api.example.test (200)");

    const refused = await doctor({
      ...(await readyOptions(app)),
      askModel: () => Promise.resolve({ status: 401, text: "unauthorized" }),
    });
    expect(byWhat(refused, "models").found).toContain("is refused at api.example.test (401)");
    expect(byWhat(refused, "models").fix).toContain("export NOCTULE_MODEL_KEY");

    const silent = await doctor({
      ...(await readyOptions(app)),
      askModel: () => Promise.resolve(null),
    });
    expect(byWhat(silent, "models").state).toBe("missing");
    expect(byWhat(silent, "models").found).toContain("did not answer at api.example.test");

    const unserved = await doctor({
      ...(await readyOptions(app)),
      askModel: () => Promise.resolve({ status: 400, text: "{}" }),
    });
    expect(byWhat(unserved, "models").found).toContain("is not served at api.example.test (400)");
    expect(byWhat(unserved, "models").fix).toBe("Change models.hands.model in noctule.config.json.");
  });

  it("missing settings holds the models too", async () => {
    const app = newApp();
    const base = await readyOptions(app);
    delete base.settings;
    const findings = await doctor({ ...base, settingsBecause: "noctule.config.json is missing", env: {} });
    expect(byWhat(findings, "models").state).toBe("warning");
    expect(byWhat(findings, "models").found).toContain("not checked, because noctule.config.json is missing");
  });

  it("the model check really asks a local server, and the key is never printed", async () => {
    const server = createServer((request, response) => {
      void request;
      let body = "";
      request.on("data", (chunk: Buffer) => {
        body += String(chunk);
      });
      request.on("end", () => {
        const asked = JSON.parse(body) as { model?: string };
        response.setHeader("content-type", "application/json");
        if (asked.model === "good/model") response.end(TOOL_CALL);
        else {
          response.statusCode = 400;
          response.end("{}");
        }
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const port = (server.address() as { port: number }).port;
      const app = newApp();
      const options = await readyOptions(app);
      delete options.askModel;
      const findings = await doctor({
        ...options,
        env: { NOCTULE_MODEL_KEY: "SECRET-KEY-VALUE-42", GH_TOKEN: "t" },
        settings: {
          ...SETTINGS,
          models: [
            {
              name: "hands",
              model: "good/model",
              baseUrl: `http://127.0.0.1:${port}/v1`,
              keyEnv: "NOCTULE_MODEL_KEY",
            },
            {
              name: "handsStrong",
              model: "bad/model",
              baseUrl: `http://127.0.0.1:${port}/v1`,
              keyEnv: "NOCTULE_MODEL_KEY",
            },
          ],
        },
      });
      const said = findings.filter((finding) => finding.what === "models");
      expect(said.map((finding) => finding.state)).toEqual(["ready", "missing"]);
      expect(said[1]?.found).toContain("is not served at 127.0.0.1");
      expect(said[1]?.found).toContain("(400)");
      expect(JSON.stringify(findings)).not.toContain("SECRET-KEY-VALUE-42");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it("the default run and fetch really go outside, and answer without a pass", async () => {
    const version = await defaultRun("git", ["--version"], 10_000);
    expect(version.code).toBe(0);
    const killed = await defaultRun("node", ["-e", "setTimeout(() => {}, 3000)"], 200);
    expect(killed.timedOut).toBe(true);
    expect(killed.code).toBeNull();
    const gone = await defaultRun("no-such-program-xyz", [], 1_000);
    expect(gone.code).toBeNull();
    expect(await defaultFetch("http://127.0.0.1:9/nothing", 500)).toBeNull();
  });
});
