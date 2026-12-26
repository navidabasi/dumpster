import { type ReactNode, useLayoutEffect, useRef } from "react";

/** Grows downward to fit what is in it, and never moves what is above. */
export function Unfold({ children }: { children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = inner.current;
    if (node?.parentElement) node.parentElement.style.height = `${node.offsetHeight}px`;
  });
  return (
    <div className="unfold">
      <div ref={inner}>{children}</div>
    </div>
  );
}
