// Tests for the Ear's box protocol and the Orca listener, against a fake
// docker that runs a fake box: no Docker daemon is needed, and nothing of a
// real one is touched. Every test gets its own temporary folder and cleans
// it up.
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseCard } from "../src/jobs/card.ts";
import { startTicks } from "../src/process.ts";
import {
  ANSWER_MARK,
  answerLine,
  parseAnswer,
  parseRequest,
  stripKeyPrefix,
} from "../src/senses/ear/box/protocol.ts";
import { boxImage, openOrca, ownerLabel, runArgs } from "../src/senses/ear/orca.ts";

const CARD = parseCard(
  {
    id: "ear-orca-test",
    goal: "hear what the box says",
    start: "/",
    ready: { text: "READY" },
    mouse: [{ click: "text(READY)" }],
    target: "text(READY)",
    mustHear: ["banner"],
    finished: { there: "text(READY)", after: "reload" },
  },
  "test",
);

const DOCKER = [process.execPath, join(import.meta.dirname, "fixtures", "ear-docker.ts")];
const BOX = join(import.meta.dirname, "fixtures", "ear-box.ts");
const URL = "http://127.0.0.1:9/page";
const READY = "READY";

type Fake = { record: string; folder: string; log: string };

function startFake(env: Record<string, string>): Fake {
  const folder = mkdtempSync(join(tmpdir(), "noctule-ear-orca-"));
  process.env.EAR_FAKE_LOG = join(folder, "docker.log");
  process.env.EAR_FAKE_BOX = BOX;
  for (const [key, value] of Object.entries(env)) process.env[key] = value;
  return { record: join(folder, "record.jsonl"), folder, log: process.env.EAR_FAKE_LOG };
}

function stopFake(fake: Fake): void {
  for (const key of Object.keys(process.env)) {
    if (key.startsWith("EAR_FAKE_")) delete process.env[key];
  }
  rmSync(fake.folder, { recursive: true, force: true });
}

function dockerLog(fake: Fake): string[][] {
  return readFileSync(fake.log, "utf8")
    .trim()
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as string[]);
}

describe("the Ear's box protocol", () => {
  it("reads the six requests and refuses everything else", () => {
    expect(parseRequest(JSON.stringify({ id: 7, name: "press", key: "Tab" }))).toEqual({
      request: { id: 7, name: "press", key: "Tab" },
    });
    expect(parseRequest(JSON.stringify({ id: 3, name: "atStart" }))).toEqual({
      request: { id: 3, name: "atStart" },
    });
    const bad = parseRequest("not json");
    expect("request" in bad).toBe(false);
    if (!("request" in bad)) expect(bad.error).toContain("not JSON");
    const unknown = parseRequest(JSON.stringify({ id: 5, name: "explore" }));
    if (!("request" in unknown)) expect(unknown.error).toContain("one of");
    const refused = parseRequest(JSON.stringify({ id: 5, name: "press", key: "F1" }));
    if (!("request" in refused)) expect(refused.error).toContain("not a key the Ear may press");
  });

  it("reads answers, skips noise, and refuses marked lines that are not answers", () => {
    expect(parseAnswer(answerLine({ id: 2, ok: true, said: "" }))).toEqual({
      answer: { id: 2, ok: true, said: "" },
    });
    expect(parseAnswer(answerLine({ id: 2, ok: true, at: true }))).toEqual({
      answer: { id: 2, ok: true, at: true },
    });
    expect(parseAnswer(answerLine({ id: 2, ok: false, error: "no speech" }))).toEqual({
      answer: { id: 2, ok: false, error: "no speech" },
    });
    // A line without the mark is noise, however it looks.
    expect(parseAnswer("no")).toEqual({ noise: true });
    expect(parseAnswer('{"id":2,"ok":true,"surprise":1}')).toEqual({ noise: true });
    // With the mark but no valid answer in it: an error for the caller.
    expect(parseAnswer(`${ANSWER_MARK}not json`)).toBeUndefined();
    expect(parseAnswer(`${ANSWER_MARK}{"id":2,"ok":true,"surprise":1}`)).toBeUndefined();
    expect(parseAnswer(`${ANSWER_MARK}{"id":2,"ok":false}`)).toBeUndefined();
    expect(parseAnswer(`${ANSWER_MARK}{"id":2,"ok":true,"said":5}`)).toBeUndefined();
  });

  it("strips the spoken key prefix, as often as it is repeated", () => {
    expect(stripKeyPrefix("Tab", "tab. Rename budget. button")).toBe("Rename budget. button");
    expect(stripKeyPrefix("Tab", "tab. tab. Rename budget. button")).toBe("Rename budget. button");
    expect(stripKeyPrefix("Enter", "return. Done.")).toBe("Done.");
    expect(stripKeyPrefix("Space", "space. 75.00. entry")).toBe("75.00. entry");
    expect(stripKeyPrefix("Tab", "Rename budget. button")).toBe("Rename budget. button");
    expect(stripKeyPrefix("Tab", "")).toBe("");
    expect(stripKeyPrefix("a", "a. budget entry")).toBe("budget entry");
  });

  it("reads the open, type, finished and close requests", () => {
    expect(
      parseRequest(
        JSON.stringify({
          id: 1,
          name: "open",
          url: "http://x/",
          ready: "READY",
          prepare: [],
          card: { id: "x" },
          fresh: { start: "/welcome.html", ready: { text: "Welcome" }, prepare: [{ click: "text(Start)" }] },
        }),
      ),
    ).toEqual({
      request: {
        id: 1,
        name: "open",
        url: "http://x/",
        ready: "READY",
        prepare: [],
        card: { id: "x" },
        fresh: { start: "/welcome.html", ready: { text: "Welcome" }, prepare: [{ click: "text(Start)" }] },
      },
    });
    expect(parseRequest(JSON.stringify({ id: 2, name: "type", text: "75" }))).toEqual({
      request: { id: 2, name: "type", text: "75" },
    });
    expect(parseRequest(JSON.stringify({ id: 3, name: "finished" }))).toEqual({
      request: { id: 3, name: "finished" },
    });
    expect(parseRequest(JSON.stringify({ id: 4, name: "close" }))).toEqual({
      request: { id: 4, name: "close" },
    });
    const noUrl = parseRequest(JSON.stringify({ id: 1, name: "open", ready: "READY", prepare: [] }));
    const noCard = parseRequest(
      JSON.stringify({ id: 1, name: "open", url: "http://x/", ready: "READY", prepare: [] }),
    );
    if (!("request" in noCard)) expect(noCard.error).toContain("card");
    if (!("request" in noUrl)) expect(noUrl.error).toContain("url");
    const badFresh = parseRequest(
      JSON.stringify({
        id: 1,
        name: "open",
        url: "http://x/",
        ready: "READY",
        prepare: [],
        card: { id: "x" },
        fresh: "welcome",
      }),
    );
    if (!("request" in badFresh)) expect(badFresh.error).toContain("fresh start");
    const freshWithoutStart = parseRequest(
      JSON.stringify({
        id: 1,
        name: "open",
        url: "http://x/",
        ready: "READY",
        prepare: [],
        card: { id: "x" },
        fresh: { ready: { text: "Welcome" }, prepare: [] },
      }),
    );
    if (!("request" in freshWithoutStart)) expect(freshWithoutStart.error).toContain("fresh start");
    const noText = parseRequest(JSON.stringify({ id: 1, name: "type" }));
    if (!("request" in noText)) expect(noText.error).toContain("text");
    const noRule = parseRequest(JSON.stringify({ id: 1, name: "finished" }));
    if (!("request" in noRule)) expect(noRule.error).toContain("rule");
    const noId = parseRequest(JSON.stringify({ name: "close" }));
    if (!("request" in noId)) expect(noId.error).toContain("integer id");
  });

  it("reads the answers with done and found", () => {
    expect(parseAnswer(answerLine({ id: 9, ok: true, done: true, found: "the value" }))).toEqual({
      answer: { id: 9, ok: true, done: true, found: "the value" },
    });
  });
});

describe("the Orca listener", () => {
  it("does a normal round trip and starts docker with the exact argument array", async () => {
    const fake = startFake({});
    try {
      const listener = await openOrca({
        url: URL,
        ready: READY,
        prepare: [],
        record: fake.record,
        card: CARD,
        docker: DOCKER,
      });
      const heard = await listener.press("Tab");
      expect(heard.said).toBe("banner. Reset demo data. button");
      expect(heard.outside).toBeUndefined();
      expect(heard.key).toBe("Tab");
      expect(heard.driver).toBe("orca");
      expect(heard.i).toBe(0);
      expect((await listener.type("7")).said).toBe("75.007");
      expect(await listener.atStart()).toBe(true);
      await expect(listener.press("F1")).rejects.toThrow("not a key the Ear may press");
      expect(await listener.finished()).toEqual({ ok: true, found: "the value" });
      await expect(listener.press("Tab")).rejects.toThrow("after finished()");
      await listener.close();
      await listener.close(); // twice is fine

      const log = dockerLog(fake);
      const run = log.find((argv) => argv[0] === "run");
      expect(run).toEqual(runArgs(await boxImage(), `noctule-ear-${process.pid}`, ownerLabel()));
      // No capability and no new privileges for a container that opens web
      // pages, and the one mount stays read-only.
      expect(run).toContain("--cap-drop");
      expect(run).toContain("ALL");
      expect(run).toContain("--security-opt");
      expect(run).toContain("no-new-privileges");
      const mount = run === undefined ? "" : (run[run.indexOf("--mount") + 1] ?? "");
      expect(mount).toContain("target=/box/src,readonly");
      expect(log.some((argv) => argv[0] === "image" && argv[1] === "inspect")).toBe(true);
      expect(log.some((argv) => argv[0] === "build")).toBe(true); // built when missing
      expect(log.some((argv) => argv[0] === "ps")).toBe(true); // swept before the start
      expect(log.some((argv) => argv[0] === "kill" || argv[0] === "rm")).toBe(true);
    } finally {
      stopFake(fake);
    }
  });

  it("refuses to start when another Ear is listening", async () => {
    const fake = startFake({
      EAR_FAKE_PS: "noctule-ear-live\n",
      EAR_FAKE_OWNERS: JSON.stringify({
        "noctule-ear-live": `${process.pid}:${startTicks(process.pid) ?? "0"}`,
      }),
    });
    try {
      await expect(
        openOrca({ url: URL, ready: READY, prepare: [], card: CARD, record: fake.record, docker: DOCKER }),
      ).rejects.toThrow("another Ear is listening");
      const log = dockerLog(fake);
      expect(log.some((argv) => argv[0] === "run")).toBe(false);
      expect(log.some((argv) => argv[0] === "rm")).toBe(false);
    } finally {
      stopFake(fake);
    }
  });

  it("removes our container of a gone owner and never touches a foreign one", async () => {
    const fake = startFake({
      EAR_FAKE_PS: "noctule-ear-old\nforeign-box\n",
      EAR_FAKE_OWNERS: JSON.stringify({ "noctule-ear-old": "99999:100" }),
    });
    try {
      const listener = await openOrca({
        url: URL,
        ready: READY,
        prepare: [],
        record: fake.record,
        card: CARD,
        docker: DOCKER,
      });
      await listener.close();
      const log = dockerLog(fake);
      expect(log.some((argv) => argv[0] === "rm" && argv[1] === "-f" && argv[2] === "noctule-ear-old")).toBe(
        true,
      );
      expect(log.some((argv) => argv[0] === "rm" && argv[2] === "foreign-box")).toBe(false);
    } finally {
      stopFake(fake);
    }
  });

  it("throws when the containers cannot be listed", async () => {
    const fake = startFake({ EAR_FAKE_FAIL: "ps" });
    try {
      await expect(
        openOrca({ url: URL, ready: READY, prepare: [], card: CARD, record: fake.record, docker: DOCKER }),
      ).rejects.toThrow("cannot list the Ear's containers");
    } finally {
      stopFake(fake);
    }
  });

  it("throws when the container of a gone owner cannot be removed", async () => {
    const fake = startFake({
      EAR_FAKE_PS: "noctule-ear-old\n",
      EAR_FAKE_OWNERS: JSON.stringify({ "noctule-ear-old": "99999:100" }),
      EAR_FAKE_FAIL: "rm",
    });
    try {
      await expect(
        openOrca({ url: URL, ready: READY, prepare: [], card: CARD, record: fake.record, docker: DOCKER }),
      ).rejects.toThrow('cannot remove the Ear container "noctule-ear-old"');
    } finally {
      stopFake(fake);
    }
  });

  it("throws when docker itself cannot be started", async () => {
    const fake = startFake({});
    try {
      await expect(
        openOrca({
          url: URL,
          ready: READY,
          prepare: [],
          card: CARD,
          record: fake.record,
          docker: [join(fake.folder, "no-such-docker")],
        }),
      ).rejects.toThrow(/ENOENT/);
    } finally {
      stopFake(fake);
    }
  });

  it("says outside when the page itself has no focus after a key", async () => {
    const fake = startFake({ EAR_FAKE_OUTSIDE_AFTER: "3" });
    try {
      const listener = await openOrca({
        url: URL,
        ready: READY,
        prepare: [],
        record: fake.record,
        card: CARD,
        docker: DOCKER,
      });
      expect((await listener.press("Tab")).outside).toBeUndefined();
      expect((await listener.press("Tab")).outside).toBeUndefined();
      const outside = await listener.press("Tab");
      expect(outside.outside).toBe(true);
      // The record keeps the phrase beside it.
      const lines = readFileSync(fake.record, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as Record<string, unknown>);
      expect(lines[2]).toMatchObject({ key: "Tab", outside: true });
      expect(typeof lines[2]?.said).toBe("string");
      await listener.close();
    } finally {
      stopFake(fake);
    }
  });

  it("throws a plain sentence when the box never answers a key in time", async () => {
    const fake = startFake({ EAR_FAKE_SILENCE: "press" });
    try {
      const listener = await openOrca({
        url: URL,
        ready: READY,
        prepare: [],
        record: fake.record,
        card: CARD,
        docker: DOCKER,
        limits: { key: 200 },
      });
      await expect(listener.press("Tab")).rejects.toThrow("did not answer press");
    } finally {
      stopFake(fake);
    }
  });

  it("throws a plain sentence when the box never answers the open in time", async () => {
    const fake = startFake({ EAR_FAKE_SILENCE: "open" });
    try {
      await expect(
        openOrca({
          url: URL,
          ready: READY,
          prepare: [],
          record: fake.record,
          card: CARD,
          docker: DOCKER,
          limits: { open: 200 },
        }),
      ).rejects.toThrow("did not answer open");
    } finally {
      stopFake(fake);
    }
  });

  it("throws when the box says something that is not an answer", async () => {
    const fake = startFake({ EAR_FAKE_GARBAGE: "press" });
    try {
      const listener = await openOrca({
        url: URL,
        ready: READY,
        prepare: [],
        record: fake.record,
        card: CARD,
        docker: DOCKER,
      });
      await expect(listener.press("Tab")).rejects.toThrow("not an answer");
    } finally {
      stopFake(fake);
    }
  });

  it("throws when the box stops in the middle", async () => {
    const fake = startFake({ EAR_FAKE_EXIT_AFTER: "open" });
    try {
      const listener = await openOrca({
        url: URL,
        ready: READY,
        prepare: [],
        record: fake.record,
        card: CARD,
        docker: DOCKER,
      });
      await expect(listener.press("Tab")).rejects.toThrow("stopped before answering");
      await expect(listener.press("Tab")).rejects.toThrow("stopped before answering");
      await listener.close();
    } finally {
      stopFake(fake);
    }
  });

  it("throws when the box answers a press without a phrase", async () => {
    const fake = startFake({ EAR_FAKE_PRESS_WITHOUT_SAID: "1" });
    try {
      const listener = await openOrca({
        url: URL,
        ready: READY,
        prepare: [],
        record: fake.record,
        card: CARD,
        docker: DOCKER,
      });
      await expect(listener.press("Tab")).rejects.toThrow("without a phrase");
    } finally {
      stopFake(fake);
    }
  });
});
