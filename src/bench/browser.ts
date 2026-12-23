// Part 2.1: a browser that starts from the same data every time.
// A saved profile is copied to a fresh folder under os.tmpdir() and the copy,
// never the original, is opened. See docs/02-architecture/SYSTEM-ARCHITECTURE.md §8.

import { randomUUID } from "node:crypto";
import { cpSync, mkdirSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import type { Browser, BrowserContext, Page } from "playwright";
import { chromium } from "playwright";
import { isAlive, startTicks } from "../process.ts";

export type Viewport = { width: number; height: number };

export type BrowserOptions = {
  profile?: string;
  viewport?: Viewport;
  channel?: "chrome";
  headless?: boolean;
};

export type BenchBrowser = {
  page: Page;
  dialogs: string[];
  close(): Promise<void>;
};

export class BenchFault extends Error {
  constructor(message: string, options?: { cause: unknown }) {
    super(message, options);
    this.name = "BenchFault";
  }
}

export class NotReady extends Error {
  constructor(message: string, options?: { cause: unknown }) {
    super(message, options);
    this.name = "NotReady";
  }
}

const DEFAULT_VIEWPORT: Viewport = { width: 1440, height: 900 };
const OPEN_WAIT_MS = 25_000;
const QUIET_WINDOW_MS = 300;
const QUIET_LIMIT_MS = 5_000;
const QUIET_POLL_MS = 50;
const PAGE_TRIES = 3;
const RETRY_DELAYS_MS = [500, 1_500] as const;

// The folder names this module owns in the shared tmp directory. The process
// id and its start ticks follow, so a copy outlives detection of its maker.
export const PROFILE_COPY_PREFIX = "noctule-profile-copy-";

// Field 22 of /proc/<pid>/stat, in clock ticks after boot. It tells a recycled
// process id from the process a copy folder was made for. Null without /proc.
function processStartTime(pid: number): number | null {
  const ticks = startTicks(pid);
  if (ticks === null) return null;
  const number = Number(ticks);
  return Number.isNaN(number) ? null : number;
}

function processIsGone(pid: number, start: number): boolean {
  return !isAlive(pid, String(start));
}

// Removes only folders with our prefix whose process is gone; a folder made
// by a process that is still running, this one included, is left alone, and
// so is a folder whose name carries no process id and start time to read.
export function sweepOldCopies(root: string = tmpdir()): void {
  let entries: string[];
  try {
    entries = readdirSync(root);
  } catch {
    return;
  }
  for (const entry of entries) {
    if (!entry.startsWith(PROFILE_COPY_PREFIX)) continue;
    const [pidText, startText] = entry.slice(PROFILE_COPY_PREFIX.length).split("-");
    const pid = Number(pidText);
    const startTicks = Number(startText);
    if (!Number.isInteger(pid) || pid <= 0 || Number.isNaN(startTicks)) continue;
    if (!processIsGone(pid, startTicks)) continue;
    rmSync(join(root, entry), { recursive: true, force: true });
  }
}

function newCopyName(): string {
  const start = processStartTime(process.pid);
  const ticks = start === null ? "0" : String(start);
  return `${PROFILE_COPY_PREFIX}${process.pid}-${ticks}-${randomUUID().slice(0, 8)}`;
}

function copyProfile(source: string, target: string): void {
  // A saved profile may be reached through a symbolic link: copied as itself,
  // cpSync would try to place the link on the target folder that was just
  // made, which fails with EEXIST. Copy the folder the link names instead.
  const folder = realpathSync(source);
  mkdirSync(target);
  cpSync(folder, target, {
    recursive: true,
    filter: (from) => from === folder || !basename(from).startsWith("Singleton"),
  });
}

export async function openBrowser(options: BrowserOptions = {}): Promise<BenchBrowser> {
  sweepOldCopies();
  const launchOptions = {
    headless: options.headless ?? true,
    ...(options.channel === undefined ? {} : { channel: options.channel }),
  };
  const contextOptions = {
    viewport: options.viewport ?? DEFAULT_VIEWPORT,
    locale: "en-GB",
    timezoneId: "Europe/London",
    deviceScaleFactor: 1,
    colorScheme: "light" as const,
    reducedMotion: "reduce" as const,
  };
  const dialogs: string[] = [];
  const onDialog = (dialog: { message(): string; dismiss(): Promise<void> }) => {
    dialogs.push(dialog.message());
    void dialog.dismiss().catch(() => {});
  };
  let context: BrowserContext;
  let browser: Browser | undefined;
  let copy: string | undefined;
  if (options.profile === undefined) {
    browser = await chromium.launch(launchOptions);
    try {
      context = await browser.newContext(contextOptions);
    } catch (error) {
      await browser.close();
      throw error;
    }
  } else {
    copy = join(tmpdir(), newCopyName());
    try {
      copyProfile(options.profile, copy);
      context = await chromium.launchPersistentContext(copy, { ...launchOptions, ...contextOptions });
    } catch (error) {
      rmSync(copy, { recursive: true, force: true });
      throw error;
    }
  }
  context.on("dialog", onDialog);
  let page: Page;
  try {
    page = context.pages()[0] ?? (await context.newPage());
  } catch (error) {
    // A half opened browser must not be left running, nor a profile copy left
    // behind.
    try {
      if (browser !== undefined) await browser.close();
      else await context.close();
    } finally {
      if (copy !== undefined) rmSync(copy, { recursive: true, force: true });
    }
    throw error;
  }
  let closed = false;
  return {
    page,
    dialogs,
    close: async () => {
      if (closed) return;
      closed = true;
      try {
        if (browser !== undefined) await browser.close();
        else await context.close();
      } finally {
        if (copy !== undefined) rmSync(copy, { recursive: true, force: true });
      }
    },
  };
}

// True for a fault of the bench and not of the app. A ready text that is late
// or never shows may be the app's doing, so it is not on this list; openPage
// retries only these faults.
const BENCH_FAULT_MARKS = [
  "net::ERR_NETWORK_CHANGED",
  "net::ERR_CONNECTION_REFUSED",
  "net::ERR_CONNECTION_RESET",
  "net::ERR_EMPTY_RESPONSE",
  "net::ERR_INTERNET_DISCONNECTED",
  "net::ERR_NETWORK_IO_SUSPENDED",
  "Target page, context or browser has been closed",
  "Browser closed",
  // The dev server reloads the old page by itself when the code under it is
  // swapped, and that can cross our own load.
  "is interrupted by another navigation",
] as const;

export function isBenchFault(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5; depth += 1) {
    if (!(current instanceof Error)) return false;
    const message = current.message;
    if (BENCH_FAULT_MARKS.some((mark) => message.includes(mark))) return true;
    current = current.cause;
  }
  return false;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function openPageOnce(page: Page, url: string, text: string, waitMs: number): Promise<void> {
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: waitMs });
  try {
    await page.getByText(text, { exact: true }).first().waitFor({ state: "visible", timeout: waitMs });
  } catch (error) {
    if (isBenchFault(error)) throw error;
    throw new NotReady(`the ready text "${text}" never showed on ${url}`, { cause: error });
  }
  await waitQuiet(page);
}

// Opens a page, waits for its ready text, then waits until the page is quiet.
// Bench faults are retried; anything else may be the app and is thrown at once.
export async function openPage(
  page: Page,
  url: string,
  ready: { text: string },
  waitMs: number = OPEN_WAIT_MS,
): Promise<void> {
  let lastError: unknown;
  // A dev server that has just seen a change may leave one load half done. The
  // page is loaded once more; a page that is late twice is the app's own.
  let late = false;
  for (let attempt = 0; attempt < PAGE_TRIES; attempt += 1) {
    const delay = attempt === 0 ? 0 : RETRY_DELAYS_MS[attempt - 1];
    if (delay !== undefined && delay > 0) await sleep(delay);
    try {
      await openPageOnce(page, url, ready.text, waitMs);
      return;
    } catch (error) {
      if (error instanceof NotReady && !late) late = true;
      else if (!isBenchFault(error)) throw error;
      lastError = error;
    }
  }
  throw new BenchFault(`opening ${url} still failed after ${PAGE_TRIES} tries`, { cause: lastError });
}

// The page is quiet when no DOM change has happened for QUIET_WINDOW_MS. A
// page that never goes quiet is waited out at QUIET_LIMIT_MS and we go on.
// The app may navigate meanwhile, which destroys the execution context: then
// the observer is installed again in the new page, within the same limit. The
// page cannot see this module's constants, so the scripts take source strings.
async function waitQuiet(page: Page): Promise<void> {
  const deadline = Date.now() + QUIET_LIMIT_MS;
  try {
    while (Date.now() < deadline) {
      if (await installQuietWatch(page)) {
        for (;;) {
          const quiet = await quietState(page);
          if (quiet === true) return;
          if (quiet === false && Date.now() < deadline) {
            await sleep(QUIET_POLL_MS);
            continue;
          }
          break;
        }
      }
      await sleep(QUIET_POLL_MS); // wait out a navigation in progress
    }
  } finally {
    await removeQuietWatch(page);
  }
}

function contextDestroyed(error: unknown): boolean {
  return error instanceof Error && error.message.includes("Execution context was destroyed");
}

// Returns false when the context went away, so the caller can install the
// observer again on the page the app navigated to.
async function installQuietWatch(page: Page): Promise<boolean> {
  try {
    await page.evaluate(`(() => {
      window.__noctuleQuietObserver?.disconnect();
      const state = { lastChange: performance.now() };
      window.__noctuleQuiet = state;
      window.__noctuleQuietObserver = new MutationObserver(() => {
        state.lastChange = performance.now();
      });
      window.__noctuleQuietObserver.observe(document.documentElement, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
      });
    })()`);
    return true;
  } catch (error) {
    if (contextDestroyed(error)) return false;
    throw error;
  }
}

// True when the page has been quiet for the window, false when it has not,
// null when the observer is not there, because the document changed.
async function quietState(page: Page): Promise<boolean | null> {
  try {
    const quiet = await page.evaluate(`(() => {
      const state = window.__noctuleQuiet;
      if (state === undefined) return null;
      return performance.now() - state.lastChange >= ${QUIET_WINDOW_MS};
    })()`);
    if (quiet === null) return null;
    return quiet === true;
  } catch (error) {
    if (contextDestroyed(error)) return null;
    throw error;
  }
}

// Disconnects the observer and removes the window properties, also when the
// limit ran out. The page may be navigating or already gone; a cleanup that
// cannot run is not worth failing the open over.
async function removeQuietWatch(page: Page): Promise<void> {
  try {
    await page.evaluate(`(() => {
      window.__noctuleQuietObserver?.disconnect();
      delete window.__noctuleQuiet;
      delete window.__noctuleQuietObserver;
    })()`);
  } catch {
    return;
  }
}
