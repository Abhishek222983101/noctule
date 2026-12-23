// A part that wakes up in the browser. It is written out on its own, because the browser also reads it on its own:
// ids and text then match to the letter.
import { type ComponentType, createElement } from "react";
import { renderToString } from "react-dom/server";

export function ServerIsland<P extends object>({ of, name, props, className }: { of: ComponentType<P>; name: string; props: P; className?: string }) {
  return (
    <div
      data-island={name}
      data-props={JSON.stringify(props)}
      className={className}
      // Our own markup, from our own data.
      dangerouslySetInnerHTML={{ __html: renderToString(createElement(of, props)) }}
    />
  );
}
