import { type CSSProperties, memo } from "react";
import type { Dump } from "@/data/types";
import { blobSize, dirOf } from "@/lib/text";
import { SOIL, type Theme } from "@/lib/themes";
import { useWords } from "@/state/lang";
import { useApp } from "@/state/store";
import { clickToEdit, useDay } from "../edit-tools";
import { Writer } from "../photos";
import { Section } from "../section";
import { DumpExtras, EditForm } from "./entry";

/** Under the last layer, and behind the tabs. */
export const ROCK = "#30182e";

/** Digging goes from light soil to dark, and back again. */
const soil = (k: number) => SOIL[[0, 1, 2, 3, 4, 3, 2, 1][k % 8]];

const wordSize = (text: string): CSSProperties => ({
  fontSize: blobSize(text.length, true),
});

export function Edge({ seed, fill }: { seed: number; fill: string }) {
  return (
    <svg className="edge" aria-hidden="true" preserveAspectRatio="none">
      <path data-edge={(seed % 7) + 1} fill={fill} />
    </svg>
  );
}

type Props = {
  dump: Dump;
  k: number;
  seed: number;
  theme: Theme;
  fresh: boolean;
};

/** The landfill: every dump is a layer of soil. */
export const Layer = memo(function Layer({ dump, k, seed, theme, fresh }: Props) {
  const editing = useApp((s) => s.edit === dump.id);
  const day = useDay(dump);
  const { dates } = useWords();
  const [bg, ink] = soil(k);
  return (
    <Section
      id={dump.id}
      k={k}
      className={fresh ? "gsec lay drop" : "gsec lay"}
      data-card="1"
      style={{ background: bg, color: ink }}
    >
      <Edge seed={seed} fill={bg} />
      <article className="dug" onClick={clickToEdit(dump)}>
        <h2>{dates.short(day)}</h2>
        <Writer dump={dump} />
        {editing ? (
          <EditForm dump={dump} theme={theme} className="dugBody" style={wordSize(dump.body)} />
        ) : (
          <>
            <p className="dugBody" dir={dirOf(dump.body)} style={wordSize(dump.body)}>
              {dump.body}
            </p>
            <DumpExtras dump={dump} k={k} />
          </>
        )}
      </article>
    </Section>
  );
});

export function LayerNote({ words }: { words: string }) {
  const [bg, ink] = soil(0);
  return (
    <section className="gsec lay" data-secn="1" data-card="1" style={{ background: bg, color: ink }}>
      <Edge seed={3} fill={bg} />
      <div className="dug">
        <p className="dugBody" style={wordSize(words)}>
          {words}
        </p>
      </div>
    </section>
  );
}
