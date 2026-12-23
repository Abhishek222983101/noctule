// The Ear's Orca driver: real Orca and Firefox in a container. It starts the
// box (built only when missing, from src/senses/ear/box), speaks the box's
// protocol one JSON line at a time, and turns the answers into what a
// listener hears. Every failure here is a plain sentence, never silence that
// looks like a pass (docs/02-architecture/MODULES.md section 9.6).

import { type ChildProcess, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { isAlive, startTicks } from "../../process.ts";
import type { BoxAnswer, BoxRequest } from "./box/protocol.ts";
import { parseAnswer } from "./box/protocol.ts";
import type { Heard, Listener, OpenOptions } from "./listener.ts";
import { appendHeard, checkKey } from "./listener.ts";

export type OrcaOptions = OpenOptions & {
  // The docker command, or a replacement for it: the tests give a fake.
  docker?: string | string[];
  // The request time limits; the defaults are the ones the night runs with.
  limits?: { open?: number; key?: number; finished?: number };
};

export type OrcaLimits = { open: number; key: number; finished: number };

// The finished limit must outlast finished()'s own longest wait: the box
// waits 60 s for the ready text after the reload and 5 s more for the value
// or screen, so the box can still answer an error. The open limit must
// outlast the box's own arrival: with a fresh start that is the welcome page,
// the steps that leave it, the wait for the app and the card's page, each
// waited up to 60 s itself.
const LIMITS: OrcaLimits = { open: 300_000, key: 15_000, finished: 90_000 };
const LABEL = "noctule=ear";
const BOX_SCRIPT = "/box/src/senses/ear/box/inside.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..", "..");
const BOX_DIR = join(HERE, "box");
const SRC_DIR = join(ROOT, "src");

// The image name the sheet asks for: the first twelve characters of the
// SHA-256 of the Dockerfile and the box's package-lock.json.
export async function boxImage(boxDir: string = BOX_DIR): Promise<string> {
  const digest = createHash("sha256")
    .update(await readFile(join(boxDir, "Dockerfile")))
    .update(await readFile(join(boxDir, "package-lock.json")))
    .digest("hex");
  return `noctule-ear:${digest.slice(0, 12)}`;
}

// Our owner label: the process id and its start time in clock ticks, so a
// recycled process id counts as a gone owner.
export function ownerLabel(): string {
  const start = startTicks(process.pid);
  return `${process.pid}:${start ?? "0"}`;
}

export function boxName(): string {
  return `noctule-ear-${process.pid}`;
}

// The run arguments, exactly as the trial measured them and the sheet asks:
// argument array only, network host, one read-only mount of src, and the
// limits and labels that keep one Ear alone on the machine.
export function runArgs(image: string, name: string, owner: string, srcDir: string = SRC_DIR): string[] {
  return [
    "run",
    "--init",
    "-i",
    "--rm",
    "--network",
    "host",
    "--memory",
    "3g",
    "--pids-limit",
    "512",
    "--cap-drop",
    "ALL",
    "--security-opt",
    "no-new-privileges",
    "--name",
    name,
    "--label",
    LABEL,
    "--label",
    `noctule-owner=${owner}`,
    "--mount",
    `type=bind,source=${srcDir},target=/box/src,readonly`,
    image,
    "xvfb-run",
    "-a",
    "-s",
    "-screen 0 1280x900x24",
    "dbus-run-session",
    "--",
    "node",
    BOX_SCRIPT,
  ];
}

type DockerCommand = { command: string; prefix: string[] };

function dockerCommand(docker: string | string[] | undefined): DockerCommand {
  if (Array.isArray(docker)) {
    return { command: docker[0] ?? "docker", prefix: docker.slice(1) };
  }
  return { command: docker ?? "docker", prefix: [] };
}

type DockerResult = { code: number; out: string; err: string };

// One docker command, its whole stdout and stderr collected. The arguments
// are always an array; a docker command is never built through a shell.
async function runDocker(docker: string | string[] | undefined, args: string[]): Promise<DockerResult> {
  const { command, prefix } = dockerCommand(docker);
  return new Promise((resolve, reject) => {
    const child = spawn(command, [...prefix, ...args], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout?.setEncoding("utf8");
    child.stderr?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      out += chunk;
    });
    child.stderr?.on("data", (chunk: string) => {
      err += chunk;
    });
    child.on("error", reject);
    child.on("close", (code) => {
      resolve({ code: code ?? -1, out, err });
    });
  });
}

function firstLine(text: string): string {
  return text.trim().split("\n")[0] ?? "";
}

// A container with our label whose owner process is gone is removed; one
// whose owner lives makes the whole open refuse. A container we cannot read
// an owner label from is somebody else's and is never touched.
export async function sweepOldBoxes(docker: string | string[] | undefined): Promise<void> {
  const listed = await runDocker(docker, ["ps", "--filter", `label=${LABEL}`, "--format", "{{.Names}}"]);
  if (listed.code !== 0) {
    throw new Error(`cannot list the Ear's containers: ${firstLine(listed.err)}`);
  }
  const names = listed.out
    .split("\n")
    .map((name) => name.trim())
    .filter((name) => name !== "");
  for (const name of names) {
    const read = await runDocker(docker, [
      "inspect",
      name,
      "--format",
      `{{index .Config.Labels "noctule-owner"}}`,
    ]);
    if (read.code !== 0) continue; // no owner label of ours to read
    const [pidText, start] = read.out.trim().split(":");
    const pid = Number(pidText);
    if (!Number.isInteger(pid) || pid <= 0) continue;
    if (isAlive(pid, start ?? null)) throw new Error("another Ear is listening");
    const removed = await runDocker(docker, ["rm", "-f", name]);
    if (removed.code !== 0) {
      throw new Error(`cannot remove the Ear container "${name}" of a gone owner: ${firstLine(removed.err)}`);
    }
  }
}

// The image is built only when it is missing.
async function ensureImage(docker: string | string[] | undefined, image: string): Promise<void> {
  const inspect = await runDocker(docker, ["image", "inspect", image]);
  if (inspect.code === 0) return;
  const build = await runDocker(docker, ["build", "--tag", image, BOX_DIR]);
  if (build.code !== 0) {
    throw new Error(`cannot build the Ear's box image: ${firstLine(build.err)}`);
  }
}

type Waiter = {
  id: number;
  settle: (answer: BoxAnswer) => void;
  fail: (error: Error) => void;
  timer: NodeJS.Timeout;
};

type Pipe = { write: (line: string) => void; end: () => void };

// One pending answer at a time: the listener is used one request after
// another, and every answer carries the id of its request.
function makePipe(child: ChildProcess): Pipe {
  child.stdin?.on("error", () => {}); // a gone box must not crash the write
  return {
    write: (line) => child.stdin?.write(`${line}\n`),
    end: () => child.stdin?.end(),
  };
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function openOrca(options: OrcaOptions): Promise<Listener> {
  const docker = options.docker;
  const limits: OrcaLimits = {
    open: options.limits?.open ?? LIMITS.open,
    key: options.limits?.key ?? LIMITS.key,
    finished: options.limits?.finished ?? LIMITS.finished,
  };
  await sweepOldBoxes(docker);
  const image = await boxImage();
  await ensureImage(docker, image);
  const child = spawn(dockerCommand(docker).command, [
    ...dockerCommand(docker).prefix,
    ...runArgs(image, boxName(), ownerLabel()),
  ]);
  // The container's stderr, the last 4,000 characters of it, for the error
  // when the box stops early.
  let stderrTail = "";
  child.stderr?.setEncoding("utf8");
  child.stderr?.on("data", (chunk: string) => {
    stderrTail = `${stderrTail}${chunk}`.slice(-4_000);
  });

  // What we say when the box is gone; the container's last stderr line says
  // why, when it said anything at all.
  function boxGone(): Error {
    const last = stderrTail.trim().split("\n").pop() ?? "";
    return new Error(`the Ear's box stopped before answering${last === "" ? "" : `: ${last}`}`);
  }
  const pipe = makePipe(child);
  let nextId = 1;
  let waiter: Waiter | undefined;
  const faults: Error[] = [];

  child.on("error", (error) => {
    const fault = new Error(`the Ear's box could not be started: ${error.message}`);
    faults.push(fault);
    failWaiter(fault);
  });
  child.on("close", () => {
    failWaiter(boxGone());
    faults.push(boxGone());
  });

  function failWaiter(error: Error): void {
    const current = waiter;
    if (current === undefined) return;
    waiter = undefined;
    clearTimeout(current.timer);
    current.fail(error);
  }

  // A line of the box's stdout: the answer for the request we wait for,
  // something that is not an answer, or an answer of a request we gave up
  // waiting for and now ignore. Chunks are buffered until their line is whole.
  const lines = child.stdout;
  lines?.setEncoding("utf8");
  let pendingLine = "";
  lines?.on("data", (chunk: string) => {
    const parts = (pendingLine + chunk).split("\n");
    pendingLine = parts.pop() ?? "";
    for (const line of parts) {
      if (line.trim() === "") continue;
      const parsed = parseAnswer(line);
      if (parsed !== undefined && "noise" in parsed) {
        // Another program in the container: skipped, but kept with the
        // stderr tail, so an error can say what the box last printed.
        stderrTail = `${stderrTail}${line.trim()}\n`.slice(-4_000);
        continue;
      }
      const answer = parsed?.answer;
      const current = waiter;
      if (current === undefined) {
        if (answer === undefined) {
          faults.push(new Error(`the Ear's box said something that is not an answer: "${line.trim()}"`));
        }
        continue;
      }
      if (answer === undefined) {
        failWaiter(new Error(`the Ear's box said something that is not an answer: "${line.trim()}"`));
        continue;
      }
      if (answer.id !== current.id) continue; // an answer we waited out
      waiter = undefined;
      clearTimeout(current.timer);
      current.settle(answer);
    }
  });

  function ask(
    name: BoxRequest["name"],
    extra: Record<string, unknown>,
    limitMs: number,
  ): Promise<BoxAnswer> {
    const fault = faults.shift();
    if (fault !== undefined) return Promise.reject(fault);
    return new Promise((settle, fail) => {
      const id = nextId;
      nextId += 1;
      const timer = setTimeout(() => {
        waiter = undefined;
        fail(new Error(`the Ear's box did not answer ${name} within ${Math.round(limitMs / 1000)} s`));
      }, limitMs);
      waiter = { id, settle, fail, timer };
      pipe.write(JSON.stringify({ id, name, ...extra }));
    });
  }

  async function saidOf(answer: BoxAnswer, what: string): Promise<string> {
    if (!answer.ok) throw new Error(answer.error);
    const said = (answer as { said?: unknown }).said;
    if (typeof said !== "string") throw new Error(`the Ear's box answered ${what} without a phrase`);
    return said;
  }

  async function atOf(answer: BoxAnswer): Promise<boolean> {
    if (!answer.ok) throw new Error(answer.error);
    return (answer as { at?: unknown }).at === true;
  }

  // The box must have its page listening before anything is pressed; when
  // it does not get there, the container is cleaned up here.
  try {
    await ask(
      "open",
      {
        url: options.url,
        ready: options.ready,
        prepare: options.prepare,
        card: options.card,
        ...(options.fresh === undefined ? {} : { fresh: options.fresh }),
      },
      limits.open,
    );
  } catch (error) {
    await shutdown();
    throw error;
  }

  // The finished check may reload the page, so it is the last thing a
  // listener does: no key may be pressed after it.
  let ended = false;
  let closed = false;

  async function shutdown(): Promise<void> {
    const { command, prefix } = dockerCommand(docker);
    const name = boxName();
    const stopped = child.exitCode !== null || child.signalCode !== null;
    await runDocker(docker, ["kill", name]).catch(() => undefined);
    if (!stopped) {
      if (!child.killed) child.kill();
      const gone = await Promise.race([
        new Promise<boolean>((done) => child.once("close", () => done(true))),
        sleep(5_000).then(() => false),
      ]);
      if (!gone) child.kill("SIGKILL");
    }
    await runDocker([command, ...prefix], ["rm", "-f", name]).catch(() => undefined);
    pipe.end();
  }

  return {
    driver: "orca",
    press: async (key: string): Promise<Heard> => {
      if (ended) throw new Error("no key may be pressed after finished() ran");
      checkKey(key);
      const started = Date.now();
      const answer = await ask("press", { key }, limits.key);
      const said = await saidOf(answer, key);
      return appendHeard(options.record, {
        key,
        said,
        ms: Date.now() - started,
        driver: "orca",
        ...("outside" in answer && answer.outside === true ? { outside: true } : {}),
      });
    },
    type: async (text: string): Promise<Heard> => {
      if (ended) throw new Error("no key may be pressed after finished() ran");
      const started = Date.now();
      const answer = await ask("type", { text }, limits.key);
      const said = await saidOf(answer, text);
      return appendHeard(options.record, { key: text, said, ms: Date.now() - started, driver: "orca" });
    },
    atStart: async (): Promise<boolean> => atOf(await ask("atStart", {}, limits.key)),
    finished: async (): Promise<{ ok: boolean; found: string }> => {
      ended = true;
      const answer = await ask("finished", {}, limits.finished);
      if (!answer.ok) throw new Error(answer.error);
      if (typeof answer.found !== "string") {
        throw new Error("the Ear's box answered the finished check without what it found");
      }
      return { ok: answer.done === true, found: answer.found };
    },
    close: async (): Promise<void> => {
      if (closed) return;
      closed = true;
      try {
        await ask("close", {}, limits.key);
      } catch {
        // The box may already be gone; what matters is that nothing of it
        // stays behind.
      }
      await shutdown();
    },
  };
}
