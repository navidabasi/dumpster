import { type CSSProperties, memo } from "react";
import type { Dump } from "@/data/types";
import { blobSize, dirOf } from "@/lib/text";
import type { Theme } from "@/lib/themes";
import { useWords } from "@/state/lang";
import { openPhoto } from "@/state/nav";
import { useApp } from "@/state/store";
import { clickToEdit, EditPhotos, EditRow, ReadRow, useDay, useEditBox } from "../edit-tools";
import { Deal, Writer } from "../photos";
import { Held } from "../held";
import { Section } from "../section";
import { Cord } from "./write";

/** The class that plays the "next one comes in" animation again on every move. */
export const useSwap = (): string => useApp((s) => (s.flip % 2 ? "sa" : "sb"));

/** The row under a dump, with its photos above it. */
export function DumpExtras({ dump, k }: { dump: Dump; k: number }) {
  return (
    <>
      {dump.photos.length ? <Deal dump={dump} open={(photo, from) => openPhoto(k, photo, from)} /> : null}
      <Held id={dump.id} />
      <div className="acts">
        <ReadRow dump={dump} heart={24} size={22} />
      </div>
    </>
  );
}

type Form = { dump: Dump; theme: Theme; className: string; style?: CSSProperties };

export function EditForm({ dump, theme, className, style }: Form) {
  const box = useEditBox();
  return (
    <div className="editForm">
      <div className={`editWords ${className}`} style={style} dir={box.dir} data-v={box.value}>
        <textarea {...box} style={{ caretColor: theme.caret }} />
      </div>
      <EditPhotos dump={dump} />
      <div className="editRow">
        <EditRow dump={dump} size={22} save="pill dumpb" />
      </div>
    </div>
  );
}

type Props = { dump: Dump; k: number; theme: Theme; wax?: string };

/** One dump in its own blob, hanging from the one above it. */
export const GlowEntry = memo(function GlowEntry({ dump, k, theme, wax }: Props) {
  const editing = useApp((s) => s.edit === dump.id);
  const day = useDay(dump);
  const { dates } = useWords();
  return (
    <Section id={dump.id} k={k} className="gsec">
      <Cord theme={theme} wax={wax} id={dump.id} />
      <article
        className="blob hold"
        data-card="1"
        data-lift="1"
        data-body={wax}
        data-key={dump.id}
        onClick={clickToEdit(dump)}
        style={{ "--fs": blobSize(dump.body.length, false) } as CSSProperties}
      >
        <time className="script curDate">{dates.short(day)}</time>
        <Writer dump={dump} />
        {editing ? (
          <EditForm dump={dump} theme={theme} className="words curBody" />
        ) : (
          <>
            <p className="words curBody" dir={dirOf(dump.body)}>
              {dump.body}
            </p>
            <DumpExtras dump={dump} k={k} />
          </>
        )}
      </article>
    </Section>
  );
});
