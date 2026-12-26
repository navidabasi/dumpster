import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Dump } from "@/data/types";
import { longDate, shortDate } from "@/lib/dates";
import { startEdit } from "@/state/dumps";
import { openPhoto } from "@/state/nav";
import { rig } from "@/state/rig";
import { setState, useApp } from "@/state/store";
import { DateBox, EditRow, ReadRow, useEditBox } from "../edit-tools";
import { Deal, Reel } from "../photos";
import { fontSize, markCut, PostHead } from "./composer";

/** The first few are there from the start; the rest are filled in as they come near. */
const FIRST = 4;
const heights = new Map<string, number>();

/** One dump on the default theme's page. Far from the light it is only an empty space of the right height. */
export const Entry = memo(function Entry({ dump, k, print }: { dump: Dump; k: number; print: boolean }) {
  const ref = useRef<HTMLElement>(null);
  const [near, setNear] = useState(k < FIRST);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const { id } = dump;
    const watch = new IntersectionObserver(
      (entries) => {
        const is = entries[entries.length - 1].isIntersecting;
        if (!is) heights.set(id, node.offsetHeight);
        setNear(is);
      },
      { root: node.closest("[data-scroll]"), rootMargin: "250% 0px" },
    );
    watch.observe(node);
    return () => watch.disconnect();
  }, [dump]);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !near) return;
    rig.stage?.touch();
    return () => {
      delete node.dataset.on;
    };
  }, [near]);

  return (
    <section
      ref={ref}
      className="snapSection"
      data-secn={k + 1}
      style={near ? undefined : { height: heights.get(dump.id) }}
    >
      {near ? (
        <div className="timelineWrap">
          <div className="lineDate">{longDate(dump.date)}</div>
          <Card dump={dump} k={k} print={print} />
        </div>
      ) : null}
    </section>
  );
});

function Card({ dump, k, print }: { dump: Dump; k: number; print: boolean }) {
  const editing = useApp((s) => s.edit === dump.id);
  const pictures = dump.photos.length > 0;
  const open = (photo: number, from: Element) => {
    setState({ i: k });
    openPhoto(photo, from);
  };
  return (
    <article
      className={`card timelineCard${print && pictures ? " pics" : ""}`}
      data-card="1"
      style={fontSize(dump.body.length, print)}
      onClick={(event) => {
        // a click on the words starts editing; selecting them or pressing a button does not
        if ((event.target as Element).closest("button, input, label") || window.getSelection()?.toString()) return;
        startEdit(dump);
      }}
    >
      {print ? <PostHead date={shortDate(dump.date)} /> : null}
      {print && pictures ? <Reel dump={dump} open={open} /> : null}
      {editing ? <EditBox /> : <p className="entryBody">{dump.body}</p>}
      {!print && pictures ? <Deal dump={dump} open={open} /> : null}
      <div className="timelineActions">
        {editing ? (
          <EditRow dump={dump} size={20} save="dumpIt" date={<DateBox className="dateInput" />} />
        ) : (
          <ReadRow dump={dump} heart={22} size={20} />
        )}
      </div>
    </article>
  );
}

function EditBox() {
  const box = useEditBox();
  return (
    <div className="grow entryGrow" data-v={box.value}>
      <textarea {...box} onScroll={markCut} />
    </div>
  );
}
