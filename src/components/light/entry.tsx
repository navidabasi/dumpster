import { memo } from "react";
import type { Dump } from "@/data/types";
import { longDate, shortDate } from "@/lib/dates";
import { openPhoto } from "@/state/nav";
import { useApp } from "@/state/store";
import { clickToEdit, EditPhotos, EditRow, ReadRow, useDay, useEditBox } from "../edit-tools";
import { Deal, Reel } from "../photos";
import { Section } from "../section";
import { fontSize, markCut, PostHead } from "./composer";

/** One dump on the theatre's page. */
export const Entry = memo(function Entry({ dump, k, print }: { dump: Dump; k: number; print: boolean }) {
  const day = useDay(dump);
  return (
    <Section id={dump.id} k={k} className="snapSection">
      <div className="timelineWrap">
        <div className="lineDate">{longDate(day)}</div>
        <Card dump={dump} k={k} print={print} />
      </div>
    </Section>
  );
});

function Card({ dump, k, print }: { dump: Dump; k: number; print: boolean }) {
  const editing = useApp((s) => s.edit === dump.id);
  const pictures = dump.photos.length > 0;
  const day = useDay(dump);
  const open = (photo: number, from: Element) => openPhoto(k, photo, from);
  return (
    <article
      className={`card timelineCard${print && pictures ? " pics" : ""}${editing ? " editing" : ""}`}
      data-card="1"
      style={fontSize(dump.body.length, print)}
      onClick={clickToEdit(dump)}
    >
      {print ? <PostHead date={shortDate(day)} /> : null}
      {print && pictures ? <Reel dump={dump} open={open} /> : null}
      {print && editing ? <EditPhotos dump={dump} /> : null}
      {editing ? <EditBox /> : <p className="entryBody">{dump.body}</p>}
      {print ? null : editing ? <EditPhotos dump={dump} /> : pictures ? <Deal dump={dump} open={open} /> : null}
      <div className="timelineActions">
        {editing ? <EditRow dump={dump} size={20} save="dumpIt" /> : <ReadRow dump={dump} heart={22} size={20} />}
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
