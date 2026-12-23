// The one job of this page: set Gift to 100 with no mouse. Your own keyboard works, and so do the keys on the screen.
// The keyboard is after "Keyboard UI" by satoriui (21st.dev 28262).
import { type KeyboardEvent as KeyEvent, type PointerEvent as PointEvent, useCallback, useEffect, useRef, useState } from "react";
import { sound } from "../story/sound.ts";
import { askSound, HearIt, useSound } from "./HearIt.tsx";

type Row = { name: string; amount: string; balance: string };
export type TryProps = { rows: Row[]; presses: number; repairedKeys: number };
type Version = "today" | "repaired";
type Cap = [key: string, label: string, wide: number];

const plain = (keys: string): Cap[] => [...keys].map((key) => [key, key, 1]);
const KEYS: Cap[][] = [
  [...plain("1234567890"), ["Backspace", "del", 1.7]],
  [["Tab", "tab", 1.7], ...plain("qwertyuiop")],
  [["CapsLock", "caps", 1.9], ...plain("asdfghjkl"), ["Enter", "enter", 2.1]],
  [["Shift", "shift", 2.4], ...plain("zxcvbnm"), [".", ".", 1], ["Shift", "shift", 1.5]],
];
const nameOf = (key: string): string => (key.length === 1 ? key.toLowerCase() : key);
const STEPS = [
  { id: "stuck", title: "Try it as it is today", hint: "Press Tab until you reach Gift’s 75.00." },
  { id: "repair", title: "Repair it", hint: "The amount becomes a real button." },
  { id: "through", title: "Do the job", hint: "Reach Gift, open it, type 100, save." },
] as const;
const GOAL = "100";
/** What to press now, with the amount open: the next digit, or del when it went wrong, or Enter. */
const nextDigit = (typed: string, before: string): string => {
  if (typed === GOAL) return "Enter";
  if (typed === before) return GOAL.charAt(0);
  return GOAL.startsWith(typed) ? GOAL.charAt(typed.length) : "Backspace";
};

export function TryIt({ rows, presses: real, repairedKeys }: TryProps) {
  const [version, setVersion] = useState<Version>("today");
  const [amounts, setAmounts] = useState<Record<string, string>>(() => Object.fromEntries(rows.map((row) => [row.name, row.amount])));
  const [editing, setEditing] = useState<string | null>(null);
  const [heard, setHeard] = useState<ReadonlySet<string>>(new Set());
  const [tabs, setTabs] = useState(0);
  const [say, setSay] = useState<{ quote?: string; text: string }>({ text: `Press Tab, on your keyboard or on this page. The real screen reader pressed it ${real} times.` });
  const [down, setDown] = useState<ReadonlySet<string>>(new Set());
  const [stuck, setStuck] = useState(false);
  const [done, setDone] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [roving, setRoving] = useState("Tab");
  const [here, setHere] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const loud = useSound();
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const last = useRef<string | null>(null);
  const byTab = useRef(false);
  const timers = useRef<number[]>([]);
  const toRepair = useRef(false);

  const step = done ? 3 : version === "repaired" ? 2 : stuck ? 1 : 0;
  const stops = (): HTMLElement[] => [...(box.current?.querySelectorAll<HTMLElement>("[data-stop]") ?? [])];
  const stop = useCallback((): void => {
    for (const timer of timers.current) clearTimeout(timer);
    timers.current = [];
    setPlaying(false);
  }, []);

  const goto = (next: Version): void => {
    setVersion(next);
    setHere(null);
    setEditing(null);
    setHeard(new Set());
    setTabs(0);
    setDone(false);
    last.current = null;
    if (next === "today") {
      setStuck(false);
      setAmounts(Object.fromEntries(rows.map((row) => [row.name, row.amount])));
      setSay({ text: "As it is today. Press Tab and look for Gift’s amount." });
    } else {
      sound.up();
      setSay({ text: "Repaired: the amount is a real button now, and it has a name. Tab to it, press Enter, type 100, press Enter." });
    }
  };
  /** A stop was reached: say it, and light its window. */
  const arrive = (id: string, words: string, count: number): void => {
    last.current = id;
    setHeard((old) => new Set(old).add(id));
    setSay({ quote: words, text: `Tab ${count}` });
    sound.key();
    sound.say(words);
  };
  const lap = (count: number): void => {
    setStuck(true);
    setSay({ text: `${count} presses, all the way round. Gift’s amount was never offered. It is on the screen, and it only answers a mouse.` });
  };
  const open = (name: string): void => {
    if (name !== "Gift") {
      setSay({ text: `That is ${name}. The job is Gift, the marked row.` });
      return;
    }
    if (version === "today") {
      setSay({ text: "With a mouse it opens at once. Now try it without one: press Tab." });
    } else setSay({ quote: `${name}, entry, ${amounts[name]}, selected`, text: "It is open. Type 100." });
    setTyped(amounts[name] ?? "");
    setEditing(name);
  };
  const close = (keep: boolean): void => {
    const name = editing;
    const input = field.current;
    if (name === null || input === null) return;
    const value = Number(input.value.replaceAll(",", ""));
    const fits = keep && input.value.trim() !== "" && Number.isFinite(value);
    const now = fits ? value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : (amounts[name] ?? "");
    setAmounts((old) => ({ ...old, [name]: now }));
    setEditing(null);
    if (version === "repaired") requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`[data-stop="${name}/amount"]`)?.focus({ preventScroll: true }));
    if (version === "repaired" && name === "Gift" && now === "100.00") {
      setDone(true);
      sound.ping();
      setSay({ text: `Done, with no mouse. On the real app it took the screen reader ${repairedKeys} keys, and 100 was still there after a reload.` });
    } else if (version === "repaired" && name === "Gift") setSay({ text: `Gift is ${now}. The job says 100: press Enter to open it again.` });
  };

  const tab = (count: number): void => {
    const all = stops();
    if (all.length === 0) return;
    const at = all.findIndex((one) => one === document.activeElement);
    const from = at >= 0 ? at : all.findIndex((one) => one.dataset.stop === last.current);
    const next = from + 1;
    if (next >= all.length) {
      (document.activeElement as HTMLElement | null)?.blur();
      last.current = null;
      if (version === "today") lap(count - 1);
      else setSay({ text: "All the way round. Press Tab to start again." });
      return;
    }
    byTab.current = true;
    all[next]?.focus({ preventScroll: true });
  };
  /** One key, from the keys on the screen or from "Show me". */
  const press = (key: string): void => {
    setDown((old) => new Set(old).add(key));
    window.setTimeout(() => setDown((old) => { const next = new Set(old); next.delete(key); return next; }), 130);
    const input = field.current;
    if (key === "Tab") {
      if (editing !== null) close(true);
      setTabs((old) => old + 1);
      tab(tabs + 1);
      return;
    }
    sound.key();
    if (key === "Enter") {
      if (editing !== null) close(true);
      else if (document.activeElement instanceof HTMLElement && document.activeElement.dataset.stop?.endsWith("/amount") && box.current?.contains(document.activeElement)) document.activeElement.click();
      else setSay({ text: last.current === null ? "Nothing is chosen yet. Press Tab first." : version === "today" ? "That opens something else, not Gift’s amount." : "That isn’t Gift’s amount yet. Press Tab again." });
    } else if (input !== null && (/^[\d.]$/.test(key) || key === "Backspace")) {
      const a = input.selectionStart ?? input.value.length;
      const b = input.selectionEnd ?? a;
      const cut = key === "Backspace" ? (a === b ? Math.max(0, a - 1) : a) : a;
      input.setRangeText(key === "Backspace" ? "" : key, cut, b, "end");
      setTyped(input.value);
    } else if (/^\d$/.test(key)) setSay({ text: "Nothing is open to type into. That is the whole problem." });
  };
  const live = useRef(press);
  live.current = press;
  const phase = useRef(goto);
  phase.current = goto;

  useEffect(() => {
    setReady(true);
    const node = box.current;
    if (node === null) return;
    const key = (event: KeyboardEvent): void => {
      const name = nameOf(event.key);
      setDown((old) => new Set(old).add(name));
      if (event.isTrusted) stop();
      if (name !== "Tab" || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
      byTab.current = true;
      const inside = node.contains(document.activeElement);
      const view = node.getBoundingClientRect();
      // Nobody has chosen a place yet and this is what they look at: start here, not at the top of the page.
      if (!inside && (document.activeElement === document.body || document.activeElement === null) && view.top < innerHeight * 0.6 && view.bottom > innerHeight * 0.5) {
        event.preventDefault();
        setTabs((old) => old + 1);
        node.querySelector<HTMLElement>("[data-stop]")?.focus({ preventScroll: true });
      } else if (inside && (document.activeElement as HTMLElement).dataset.stop !== undefined) setTabs((old) => old + 1);
    };
    const lift = (event: KeyboardEvent): void => {
      setDown((old) => { const next = new Set(old); next.delete(nameOf(event.key)); return next; });
      window.setTimeout(() => { byTab.current = false; }, 0);
    };
    const clear = (): void => setDown(new Set());
    addEventListener("keydown", key, true);
    addEventListener("keyup", lift);
    addEventListener("blur", clear);
    return () => {
      removeEventListener("keydown", key, true);
      removeEventListener("keyup", lift);
      removeEventListener("blur", clear);
      for (const timer of timers.current) clearTimeout(timer);
    };
  }, [stop]);
  useEffect(() => {
    field.current?.focus({ preventScroll: true });
    field.current?.select();
  }, [editing]);

  // Who came round by keyboard lands on the way out, not beside it.
  useEffect(() => {
    if (!stuck || !toRepair.current) return;
    toRepair.current = false;
    box.current?.querySelector<HTMLElement>(".window-acts .go")?.focus({ preventScroll: true });
  }, [stuck]);

  /** Plays all three steps by itself. */
  const show = (): void => {
    stop();
    goto("today");
    setPlaying(true);
    let at = 500;
    const then = (wait: number, act: () => void): void => {
      timers.current.push(window.setTimeout(act, at));
      at += wait;
    };
    for (let n = 0; n < rows.length * 2 + 1; n += 1) then(520, () => live.current("Tab"));
    then(2600, () => undefined);
    then(1500, () => phase.current("repaired"));
    for (let n = 0; n < 5; n += 1) then(850, () => live.current("Tab"));
    then(1500, () => live.current("Enter"));
    for (const digit of ["1", "0", "0"]) then(650, () => live.current(digit));
    then(900, () => undefined);
    then(100, () => live.current("Enter"));
    then(0, () => setPlaying(false));
  };

  const stopProps = (id: string, words: string) => ({
    "data-stop": id,
    onFocus: () => {
      setHere(id);
      if (!byTab.current) return;
      byTab.current = false;
      setTabs((count) => {
        queueMicrotask(() => arrive(id, words, count));
        return count;
      });
    },
  });
  const leave = (event: React.FocusEvent): void => {
    const next = event.relatedTarget;
    const from = event.target as HTMLElement;
    if (!(next instanceof HTMLElement) || next.dataset.stop === undefined) setHere(null);
    if (version === "today" && from.dataset.stop === `${rows.at(-1)?.name}/balance` && next instanceof HTMLElement && next.dataset.stop === undefined) {
      lap(tabs - 1);
      toRepair.current = true;
    }
  };
  const keyMove = (event: KeyEvent<HTMLDivElement>): void => {
    const way = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 11, ArrowUp: -11 }[event.key];
    if (way === undefined) return;
    event.preventDefault();
    const all = [...event.currentTarget.querySelectorAll<HTMLElement>("button")];
    const next = all[Math.min(all.length - 1, Math.max(0, all.indexOf(document.activeElement as HTMLElement) + way))];
    setRoving(next?.dataset.cap ?? "Tab");
    next?.focus();
  };
  const hold = (event: PointEvent): void => event.preventDefault();

  const lights = rows.flatMap((row) => [`${row.name}/notes`, `${row.name}/amount`, `${row.name}/balance`]);
  // One thing to do at a time: the key that comes next, and the sentence that goes with it.
  const digit = editing === "Gift" && version === "repaired" ? nextDigit(typed, amounts.Gift ?? "") : null;
  const nextKey = step === 1 || done ? null : (digit ?? (step === 2 && here === "Gift/amount" ? "Enter" : "Tab"));
  const left = lights.indexOf("Gift/amount") - (here === null ? -1 : lights.indexOf(here));
  const hint = (): string => {
    if (step === 0) return tabs === 0 ? "Press Tab. Try to reach Gift’s 75.00." : "Keep pressing Tab. Does it ever stop on 75.00?";
    if (step === 1) return "Press “Let Tirion repair it”, under the table.";
    if (digit === "Enter") return "Press Enter to save it.";
    if (digit === "Backspace") return "Press del until it is empty, then type 100.";
    if (digit !== null) return typed === "1" || typed === "10" ? `Now ${digit}.` : "It is open. Type 1, 0, 0.";
    if (here === "Gift/amount") return "You are on it. Press Enter to open it.";
    if (left < 0) return "You went past it. Shift and Tab goes back, or click 75.00.";
    return `Press Tab ${left} more ${left === 1 ? "time" : "times"} to reach Gift’s 75.00.`;
  };
  return (
    <div className="try" data-version={version} data-step={step}>
      <div className="try-left">
        <ol className="try-steps">
          {STEPS.map((one, n) => (
            <li key={one.id} data-state={n < step ? "past" : n === step ? "now" : "next"}>
              <i aria-hidden="true">{n < step ? <svg viewBox="0 0 12 12"><path d="M2.5 6.4 4.7 8.6 9.5 3.5" /></svg> : n + 1}</i>
              <span>
                <b>{one.title}</b>
                <small>{n === step ? hint() : one.hint}</small>
              </span>
            </li>
          ))}
        </ol>
        <div className="keys" role="toolbar" aria-label="Keys to press with a mouse or a finger. Arrow keys move between them." onKeyDown={keyMove} data-ready={ready}>
          {KEYS.map((row, at) => (
            <div key={at}>
              {row.map(([key, label, wide], n) => (
                <button key={`${key}-${n}`} type="button" data-cap={`${key}${n > 5 && key === "Shift" ? "2" : ""}`} tabIndex={roving === key && key !== "Shift" ? 0 : -1} data-down={down.has(key)} data-next={key === nextKey} style={{ flexGrow: wide }} onPointerDown={hold} onClick={() => { stop(); press(key); }}>
                  {label}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>

      <div className="window" ref={box} onBlur={leave} data-done={done}>
        <div className="window-top">
          <span>
            Budget <small>a small model. <a href="/proof/#real">Try the real app</a></small>
          </span>
          <div className="switch" role="group" aria-label="Which version">
            {(["today", "repaired"] as const).map((one) => (
              <button key={one} type="button" aria-pressed={version === one} onClick={() => { stop(); goto(one); }}>
                <span>{one === "today" ? "As it is today" : "Repaired"}</span>
              </button>
            ))}
          </div>
        </div>
        <table>
          <caption className="unseen">A small copy of the budget table</caption>
          <thead>
            <tr>
              <th scope="col">Category</th>
              <th scope="col">Budgeted</th>
              <th scope="col">Balance</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const amount = amounts[row.name] ?? row.amount;
              return (
                <tr key={row.name} data-row={row.name}>
                  <th scope="row">
                    {row.name}
                    {row.name === "Gift" && <em className="aim">{done ? "Done" : "Make this 100"}</em>}
                    <button type="button" className="note-button" aria-label={`View notes of ${row.name}`} {...stopProps(`${row.name}/notes`, "View notes. button")}>
                      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 2.5h9v11h-9zM6 6h4M6 9h4" /></svg>
                    </button>
                  </th>
                  <td data-amount>
                    {editing === row.name ? (
                      <input ref={field} defaultValue={amount} onInput={(event) => setTyped(event.currentTarget.value)} inputMode="decimal" aria-label={`Budgeted amount for ${row.name}`} onBlur={() => close(true)}
                        onKeyDown={(event) => {
                          if (event.key !== "Enter" && event.key !== "Escape") return;
                          event.preventDefault();
                          close(event.key === "Enter");
                        }}
                      />
                    ) : version === "repaired" ? (
                      <button type="button" aria-label={`Edit budgeted amount for ${row.name} ${amount}`} onClick={() => open(row.name)} {...stopProps(`${row.name}/amount`, `Edit budgeted amount for ${row.name} ${amount}. button`)}>
                        {amount}
                      </button>
                    ) : (
                      // The fault of the real app, left in on purpose: it listens to a mouse and to nothing else.
                      <span className="mouse-only" onClick={() => open(row.name)}>
                        {amount}
                      </span>
                    )}
                  </td>
                  <td data-minus={row.balance.startsWith("-")}>
                    <button type="button" aria-label={`Balance ${row.balance}`} {...stopProps(`${row.name}/balance`, `${row.balance}. button`)}>
                      {row.balance}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="window-foot">
          <img src="/crew/ear.webp" alt="" width="64" height="64" />
          <p className="said" role="status" key={`${tabs}-${say.text}`}>
            {say.quote !== undefined && <q>{say.quote.replace(/\. /g, ", ").replace(/\.$/, "")}</q>}
            <span>{say.text}</span>
          </p>
          {ready && !loud && <HearIt label="Hear it" onClick={() => askSound(true)} />}
          <div className="lights" aria-hidden="true">
            {lights.map((id) => (
              <i key={id} data-lit={heard.has(id)} data-dead={version === "today" && id.endsWith("/amount") && (stuck || tabs > 0)} data-goal={id === "Gift/amount"} />
            ))}
            <small>{heard.size} of 12 lit</small>
          </div>
        </div>
        <div className="window-acts">
          {step === 1 && (
            <button type="button" className="go" onClick={() => { stop(); goto("repaired"); }}>
              Let Tirion repair it
            </button>
          )}
          {step === 3 && (
            <button type="button" className="go" onClick={() => { stop(); goto("today"); }}>
              Break it again
            </button>
          )}
          <button type="button" className={step === 0 || step === 2 ? "go" : "plain"} onClick={playing ? stop : show}>
            {playing ? "Stop" : "Show me how"}
          </button>
          <code className="patch" data-on={version === "repaired"}>
            <b>
              From <a href="https://github.com/Abhishek222983101/actual/pull/1">the real pull request</a>
            </b>
            <ins>{"+ role={onExpose ? 'button' : undefined}"}</ins>
            <ins>{"+ tabIndex={onExpose ? 0 : undefined}"}</ins>
            <ins>{"+ exposeLabel={budgetedAmountExposeLabel(category.name)}"}</ins>
          </code>
        </div>
      </div>
    </div>
  );
}
