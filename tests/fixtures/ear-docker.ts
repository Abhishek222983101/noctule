// A fake docker for the Ear's tests. It logs every invocation as one JSON
// array per line into EAR_FAKE_LOG, answers the queries from environment
// variables, and for `run` starts the box fixture in the container's place.
// No Docker daemon is needed, and nothing of a real one is touched.
import { spawn } from "node:child_process";
import { appendFileSync } from "node:fs";

const args = process.argv.slice(2);
const log = process.env.EAR_FAKE_LOG;
if (log !== undefined && log !== "") appendFileSync(log, `${JSON.stringify(args)}\n`);

const [command = ""] = args;
const rest = args.slice(1);

// Commands named in EAR_FAKE_FAIL fail, for the tests of our own failures.
const failing = new Set((process.env.EAR_FAKE_FAIL ?? "").split(",").filter((name) => name !== ""));
if (failing.has(command)) process.exit(1);

if (command === "run") {
  // A container without -i has no stdin, and the box ends at once: refuse.
  if (!args.includes("-i")) process.exit(64);
  // Other programs in a real container print before the box starts.
  process.stdout.write("SpiRegistry daemon is running with well-known name - org.a11y.atspi.Registry\n");
  const box = process.env.EAR_FAKE_BOX ?? "";
  const child = spawn(process.execPath, [box], { stdio: "inherit" });
  child.on("exit", (code) => {
    process.exit(code ?? 1);
  });
} else if (command === "image" && rest[0] === "inspect") {
  process.exit(Number(process.env.EAR_FAKE_IMAGE ?? "1"));
} else if (command === "build") {
  process.exit(0);
} else if (command === "ps") {
  process.stdout.write(`${process.env.EAR_FAKE_PS ?? ""}\n`, () => process.exit(0));
} else if (command === "inspect") {
  const owners = JSON.parse(process.env.EAR_FAKE_OWNERS ?? "{}") as Record<string, string>;
  const owner = owners[rest[0] ?? ""];
  if (owner === undefined) process.exit(1); // no label of ours to read
  process.stdout.write(`${owner}\n`, () => process.exit(0));
} else if (command === "rm" || command === "kill") {
  process.exit(0);
} else {
  process.exit(64);
}
