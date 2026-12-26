import { memo } from "react";
import type { Dump } from "@/data/types";
import { longDate, shortDate } from "@/lib/dates";
import { startEdit } from "@/state/dumps";
import { openPhoto } from "@/state/nav";
import { useApp } from "@/state/store";
import { DateBox, EditRow, ReadRow, useEditBox } from "../edit-tools";
import { Deal, Reel } from "../photos";
import { Section } from "../section";
import { fontSize, markCut, PostHead } from "./composer";

/** One dump on the theatre's page. */
export const Entry = memo(function Entry({ dump, k, print }: { dump: Dump; k: number; print: boolean }) {
  return (
    <Section id={dump.id} k={k} className="snapSection">
      <div className="timelineWrap">
        <div className="lineDate">{longDate(dump.date)}</div>
        <Card dump={dump} k={k} print={print} />
      </div>
    </Section>
  );
});

function Card({ dump, k, print }: { dump: Dump; k: number; print: boolean }) {
  const editing = useApp((s) => s.edit === dump.id);
  const pictures = dump.photos.length > 0;
  const open = (photo: number, from: Element) => openPhoto(k, photo, from);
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
