import { type CSSProperties, memo } from "react";
import type { Dump } from "@/data/types";
import { shortDate } from "@/lib/dates";
import { blobSize } from "@/lib/text";
import type { Theme } from "@/lib/themes";
import { openPhoto } from "@/state/nav";
import { useApp } from "@/state/store";
import { DateBox, EditRow, ReadRow, useEditBox } from "../edit-tools";
import { Deal } from "../photos";
import { Section } from "../section";
import { Cord } from "./write";

/** The class that plays the "next one comes in" animation again on every move. */
export const useSwap = (): string => useApp((s) => (s.flip % 2 ? "sa" : "sb"));

/** The row under a dump, with its photos above it. */
export function DumpExtras({ dump, k }: { dump: Dump; k: number }) {
  return (
    <>
      {dump.photos.length ? <Deal dump={dump} open={(photo, from) => openPhoto(k, photo, from)} /> : null}
      <div className="acts">
        <ReadRow dump={dump} heart={24} size={22} />
      </div>
    </>
  );
}

export function EditForm({ dump, theme, className }: { dump: Dump; theme: Theme; className?: string }) {
  const box = useEditBox();
  return (
    <div className="editForm">
      <textarea {...box} className={className} style={{ caretColor: theme.caret }} />
      <div className="editRow">
        <EditRow dump={dump} size={22} save="pill dumpb" date={<DateBox className="dateB" scheme={theme.scheme} />} />
      </div>
    </div>
  );
}

type Props = { dump: Dump; k: number; theme: Theme; wax?: string };

/** One dump in its own blob, hanging from the one above it. */
export const GlowEntry = memo(function GlowEntry({ dump, k, theme, wax }: Props) {
  const editing = useApp((s) => s.edit === dump.id);
  return (
    <Section id={dump.id} k={k} className="gsec">
      <Cord theme={theme} wax={wax} id={dump.id} />
      <article
        className="blob hold"
        data-card="1"
        data-lift="1"
        data-body={wax}
        data-key={dump.id}
        style={{ "--fs": blobSize(dump.body.length, false) } as CSSProperties}
      >
        {editing ? (
          <EditForm dump={dump} theme={theme} className="words" />
        ) : (
          <>
            <time className="script curDate">{shortDate(dump.date)}</time>
            <p className="words curBody">{dump.body}</p>
            <DumpExtras dump={dump} k={k} />
          </>
        )}
      </article>
    </Section>
  );
});
