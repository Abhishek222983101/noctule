// The frame around printed output. After "Terminal" by aadixc0de (21st.dev 45482), without its toolbar.
import type { ReactNode } from "react";

export function TerminalWindow({ title, state, word, children }: { title: string; state?: "good" | "bad" | "busy"; word?: string; children: ReactNode }) {
  return (
    <div className="terminal">
      <div className="terminal-top">
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 4.5 6.5 8 3 11.5M8.5 11.5H13" />
        </svg>
        <span>{title}</span>
        {word !== undefined && (
          <b data-state={state} role="status">
            {word}
          </b>
        )}
      </div>
      <div className="terminal-body">{children}</div>
    </div>
  );
}
