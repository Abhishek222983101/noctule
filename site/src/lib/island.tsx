// The pages are finished HTML. Only the parts a reader can work with wake up in the browser, each one on its own.
import { type ComponentType, createElement, type ReactNode } from "react";
import { hydrateRoot } from "react-dom/client";

export function Island<P extends object>({ of, name, props, className }: { of: ComponentType<P>; name: string; props: P; className?: string }): ReactNode {
  return (
    <div data-island={name} data-props={JSON.stringify(props)} className={className}>
      {createElement(of, props)}
    </div>
  );
}

export function wake(parts: Record<string, ComponentType<never>>): void {
  for (const box of document.querySelectorAll<HTMLElement>("[data-island]")) {
    const part = parts[box.dataset.island ?? ""] as ComponentType<object> | undefined;
    if (part !== undefined) hydrateRoot(box, createElement(part, JSON.parse(box.dataset.props ?? "{}") as object));
  }
}
