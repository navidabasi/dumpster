import { type HTMLAttributes, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { rig } from "@/state/rig";
import { useApp } from "@/state/store";

/** The first few are there from the start; the rest are filled in as they come near. */
const FIRST = 4;
const heights = new Map<string, number>();

type Props = HTMLAttributes<HTMLElement> & {
  id: string;
  k: number;
  children: ReactNode;
};

/** One dump's place on the page. Far from the light it is only an empty space of the right height. */
export function Section({ id, k, children, style, ...rest }: Props) {
  const ref = useRef<HTMLElement>(null);
  const [near, setNear] = useState(k < FIRST);
  const key = `${useApp((s) => s.theme)} ${id}`;

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const watch = new IntersectionObserver(
      (entries) => {
        const is = entries[entries.length - 1].isIntersecting;
        if (!is) heights.set(key, node.offsetHeight);
        setNear(is);
      },
      { root: node.closest("[data-scroll]"), rootMargin: "250% 0px" },
    );
    watch.observe(node);
    return () => watch.disconnect();
  }, [key]);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !near) return;
    rig.stage?.touch();
    return () => {
      delete node.dataset.on;
    };
  }, [near]);

  return (
    <section ref={ref} data-secn={k + 1} style={near ? style : { ...style, height: heights.get(key) }} {...rest}>
      {near ? children : null}
    </section>
  );
}
