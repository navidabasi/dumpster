import type { CSSProperties } from "react";
import { shortDate, today } from "@/lib/dates";
import { blobSize, cut } from "@/lib/text";
import type { Theme } from "@/lib/themes";
import { dumpIt } from "@/state/dumps";
import { go } from "@/state/nav";
import { useApp } from "@/state/store";
import { COMPOSER_ID, ComposerKeys, useComposer } from "../composer-tools";
import { DraftDeal } from "../photos";

/** The words sink into the wax, or into the ground. */
const SUNK: CSSProperties = {
  opacity: 0,
  transform: "translateY(140px)",
  transition: "opacity .4s ease-in, transform .6s cubic-bezier(.6,0,.9,.4)",
};
const AFLOAT: CSSProperties = { opacity: 1, transform: "none", transition: "opacity .3s" };

export const NOTHING_YET = "nothing here yet. write your first dump.";

/** The landfill's box is not wax but paper, with an edge that wobbles. */
export function Jelly() {
  return (
    <svg className="jel" aria-hidden="true">
      <path data-jelly="1" fill="#ffe6b4" />
    </svg>
  );
}

export function GlowWrite({ theme, land }: { theme: Theme; land: boolean }) {
  const { text, busy, box } = useComposer();
  const draft = useApp((s) => s.draft);
  const phase = useApp((s) => s.phase);
  const hidden = useApp((s) => s.photo !== null || s.gate !== null);
  const size = blobSize(text.length, land && text.length < 60);
  const tall = (text.length < 135 ? 412 : text.length < 260 ? 436 : 474) - (land ? 14 : 0);

  return (
    <>
      <main className="stage w" style={{ padding: theme.stagePad, justifyContent: "center" }}>
        <section
          data-glow="1"
          data-lift="1"
          data-anchor="1"
          data-body={hidden ? undefined : theme.wax}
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
            what&apos;s on your mind?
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
              {phase === "melting" ? "dumping..." : phase === "done" ? "dumped." : "dump it."}
            </button>
          </div>
        </section>
      </main>
      {theme.poolOn ? <Pool /> : null}
    </>
  );
}

/** Your last dump, resting at the bottom. */
function Pool() {
  const last = useApp((s) => s.dumps[0]);
  return (
    <button type="button" className="pool hold" onClick={() => go({ view: "timeline", sift: null, i: 0 })}>
      <span className="script">{shortDate(last?.date ?? today())}</span>
      <span className="words">{last ? cut(last.body, 82) : NOTHING_YET}</span>
    </button>
  );
}
