// A keyboard that goes down with yours. After "Keyboard UI" by satoriui (21st.dev 28262); it now follows real key presses.
import { useEffect, useState } from "react";

const ROWS: [string, string, number][][] = [
  [["Tab", "tab", 1.6], ..."qwertyuiop".split("").map((key): [string, string, number] => [key, key, 1])],
  [["CapsLock", "caps", 1.9], ..."asdfghjkl".split("").map((key): [string, string, number] => [key, key, 1]), ["Enter", "enter", 1.9]],
  [["Shift", "shift", 2.4], ..."zxcvbnm".split("").map((key): [string, string, number] => [key, key, 1]), ["Shift", "shift", 2.4]],
];
const NUMBERS: [string, string, number][] = [..."1234567890".split("").map((key): [string, string, number] => [key, key, 1]), ["Backspace", "del", 1.6]];

export function Keyboard() {
  const [down, setDown] = useState<ReadonlySet<string>>(new Set());
  const [presses, setPresses] = useState(0);
  useEffect(() => {
    const press = (event: KeyboardEvent): void => {
      setDown((old) => new Set(old).add(event.key.length === 1 ? event.key.toLowerCase() : event.key));
      if (event.key === "Tab" && !event.repeat) setPresses((old) => old + 1);
    };
    const lift = (event: KeyboardEvent): void => {
      setDown((old) => {
        const next = new Set(old);
        next.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key);
        return next;
      });
    };
    const clear = (): void => setDown(new Set());
    addEventListener("keydown", press);
    addEventListener("keyup", lift);
    addEventListener("blur", clear);
    return () => {
      removeEventListener("keydown", press);
      removeEventListener("keyup", lift);
      removeEventListener("blur", clear);
    };
  }, []);
  return (
    <div className="keys" aria-hidden="true" data-used={presses > 0}>
      {[NUMBERS, ...ROWS].map((row, at) => (
        <div key={at}>
          {row.map(([key, label, wide], n) => (
            <kbd key={`${key}-${n}`} data-down={down.has(key)} data-tab={key === "Tab"} style={{ flexGrow: wide }}>
              {label}
            </kbd>
          ))}
        </div>
      ))}
    </div>
  );
}
