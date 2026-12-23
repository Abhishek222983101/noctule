// Part 3.1: a copy of an app in its own repository, so the bench can switch
// versions without ever touching the code that runs the bench itself. The
// copy carries no node_modules and no history: one commit, by a fixed neutral
// author.
import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { basename } from "node:path";
import { commitAll, git } from "./git.ts";

// Left out at every depth: the app's own and every subfolder's.
const SKIPPED = new Set(["node_modules", ".git"]);

function skipCopied(source: string): boolean {
  return !SKIPPED.has(basename(source));
}

export async function copyApp(from: string, to: string): Promise<string> {
  if (!existsSync(from) || !statSync(from).isDirectory()) {
    throw new Error(`copyApp: ${from} is not a folder`);
  }
  if (existsSync(to)) {
    if (readdirSync(to).length > 0) {
      throw new Error(`copyApp: ${to} is not empty, so the copy would mix with what is there`);
    }
  } else {
    mkdirSync(to, { recursive: true });
  }
  cpSync(from, to, { recursive: true, filter: skipCopied });
  await git(to, ["init", "-b", "main"]);
  await git(to, ["config", "user.name", "Noctule"]);
  await git(to, ["config", "user.email", "noctule@localhost"]);
  await commitAll(to, "A copy of the app for the bench");
  return to;
}
