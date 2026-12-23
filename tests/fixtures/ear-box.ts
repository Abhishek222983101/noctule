// A fake of the Ear's box: it speaks the protocol without Orca or Firefox.
// The environment picks the behaviour: EAR_FAKE_SILENCE (names never
// answered), EAR_FAKE_GARBAGE (a name answered with a line that is not
// JSON), EAR_FAKE_EXIT_AFTER (a name answered and then the process ends),
// EAR_FAKE_PRESS_WITHOUT_SAID (press answered without a phrase).
import { createInterface } from "node:readline";
import { answerLine, parseRequest, stripKeyPrefix } from "../../src/senses/ear/box/protocol.ts";

const silence = new Set((process.env.EAR_FAKE_SILENCE ?? "").split(",").filter((name) => name !== ""));
const garbage = process.env.EAR_FAKE_GARBAGE ?? "";
const exitAfter = process.env.EAR_FAKE_EXIT_AFTER ?? "";
const pressWithoutSaid = process.env.EAR_FAKE_PRESS_WITHOUT_SAID === "1";

function write(text: string): void {
  process.stdout.write(`${text}\n`);
}

function writeAndExit(text: string): void {
  process.stdout.write(`${text}\n`, () => process.exit(0));
}

const lines = createInterface({ input: process.stdin });
lines.on("line", (line) => {
  const parsed = parseRequest(line);
  if (!("request" in parsed)) {
    write(answerLine({ id: parsed.id ?? -1, ok: false, error: parsed.error }));
    return;
  }
  const request = parsed.request;
  if (garbage !== "" && request.name === garbage) {
    write("this line is not JSON at all");
    return;
  }
  if (silence.has(request.name)) return;
  switch (request.name) {
    case "open":
      write(answerLine({ id: request.id, ok: true }));
      break;
    case "press":
      write(
        answerLine(
          pressWithoutSaid
            ? { id: request.id, ok: true }
            : { id: request.id, ok: true, said: stripKeyPrefix(request.key, "tab. Rename budget. button") },
        ),
      );
      break;
    case "type":
      write(answerLine({ id: request.id, ok: true, said: "75.007" }));
      break;
    case "atStart":
      write(answerLine({ id: request.id, ok: true, at: true }));
      break;
    case "finished":
      write(answerLine({ id: request.id, ok: true, done: true, found: "the value" }));
      break;
    case "close":
      writeAndExit(answerLine({ id: request.id, ok: true }));
      return;
  }
  if (request.name === exitAfter) writeAndExit(answerLine({ id: request.id, ok: true }));
});
