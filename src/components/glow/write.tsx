import type { CSSProperties } from "react";
import { blobSize } from "@/lib/text";
import type { Theme } from "@/lib/themes";
import { dumpIt } from "@/state/dumps";
import { useWords } from "@/state/lang";
import { useApp } from "@/state/store";
import { COMPOSER_ID, ComposerKeys, useComposer } from "../composer-tools";
import { DraftDeal } from "../photos";
import { Sky } from "./sky";

/** The words sink into the wax, or into the ground. */
const SUNK: CSSProperties = {
  opacity: 0,
  transform: "translateY(140px)",
  transition: "opacity .4s ease-in, transform .6s cubic-bezier(.6,0,.9,.4)",
};
const AFLOAT: CSSProperties = { opacity: 1, transform: "none", transition: "opacity .3s" };

/** The landfill's box is not wax but paper, with an edge that wobbles. */
export function Jelly() {
  return (
    <svg className="jel" aria-hidden="true">
      <path data-jelly="1" fill="#ffe6b4" />
    </svg>
  );
}

/** What a dump hangs from: a thin line, or wax that melts into the one above. */
export function Cord({ theme, wax, id }: { theme: Theme; wax?: string; id: string }) {
  return (
    <span
      className="cd"
      data-body={wax && theme.cordWax}
      data-key={`cord-${id}`}
      data-flat="-1"
      data-amp="0.6"
      aria-hidden="true"
    />
  );
}

/** The top of the page. Your dumps follow right below it. */
export function GlowWrite({ theme, wax, land }: { theme: Theme; wax?: string; land: boolean }) {
  const { text, busy, box } = useComposer();
  const draft = useApp((s) => s.draft);
  const phase = useApp((s) => s.phase);
  const t = useWords().write;
  const size = blobSize(text.length, land && text.length < 60);
  const tall = (text.length < 135 ? 412 : text.length < 260 ? 436 : 474) - (land ? 14 : 0);

  return (
    <section className="gsec w" data-secn="0">
      {land ? <Sky /> : null}
      <h1 className="script logo big" dir="ltr">
        dumpster.
      </h1>
      <div
        data-card="1"
        data-lift="1"
        data-body={wax}
        data-key="main"
        data-main=""
        className="blob write hold"
        style={
          {
            "--fs": size,
            minHeight: draft.length ? `clamp(${tall}px, calc(var(--H) - 340px), ${tall + 118}px)` : tall,
          } as CSSProperties
        }
      >
        <Jelly />
        <label htmlFor={COMPOSER_ID} className="writeLabel">
          {t.mind}
        </label>
        <div className="tw">
          <textarea {...box} style={{ caretColor: theme.caret, ...(busy ? SUNK : AFLOAT) }} />
        </div>
        {draft.length ? (
          <DraftDeal photos={draft} style={{ opacity: busy ? 0 : 1, transition: "opacity .3s" }} />
        ) : null}
        <div className="writeRow">
          <ComposerKeys heart={24} size={22} className="writeKeys" />
          <button type="button" className="pill dumpb" onClick={() => void dumpIt()} aria-disabled={busy}>
            {phase === "melting" ? t.dumping : phase === "done" ? t.dumped : t.dump}
          </button>
        </div>
      </div>
    </section>
  );
}
