import type { CSSProperties } from "react";
import type { Dump } from "@/data/types";
import { shortDate } from "@/lib/dates";
import { blobSize, cut } from "@/lib/text";
import type { Theme } from "@/lib/themes";
import { move, openPhoto } from "@/state/nav";
import { useApp } from "@/state/store";
import { DateBox, EditRow, ReadRow, useEditBox } from "../edit-tools";
import { Deal } from "../photos";
import { NOTHING_YET } from "./write";

export function emptyLine(sift: string | null, loading: boolean): string {
  if (loading) return "loading your timeline...";
  if (sift === "fav") return "no favorites yet. tap the heart on any dump.";
  return sift ? "nothing in this folder yet." : NOTHING_YET;
}

/** The class that plays the "next one comes in" animation again on every move. */
export const useSwap = (): string => useApp((s) => (s.flip % 2 ? "sa" : "sb"));

export const useIsEditing = (dump: Dump | undefined): boolean =>
  useApp((s) => dump !== undefined && s.edit === dump.id);

const dateAndWords = (dump: Dump): string => `${shortDate(dump.date)}, ${cut(dump.body, 62)}`;

/** The row under a dump, with its photos above it. */
export function DumpExtras({ dump }: { dump: Dump }) {
  return (
    <>
      {dump.photos.length ? <Deal dump={dump} open={openPhoto} /> : null}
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

/** One dump in the light, the ones around it above and below. */
export function GlowTimeline({ theme, list }: { theme: Theme; list: Dump[] }) {
  const at = useApp((s) => Math.max(0, Math.min(s.i, list.length - 1)));
  const sift = useApp((s) => s.sift);
  const loading = useApp((s) => s.account !== null && !s.loaded);
  const hidden = useApp((s) => s.photo !== null || s.gate !== null);
  const swap = useSwap();
  const dump: Dump | undefined = list[at];
  const editing = useIsEditing(dump);
  const before: Dump | undefined = list[at - 1];
  const next: Dump | undefined = list[at + 1];
  const later: Dump | undefined = list[at + 2];

  const wax = hidden ? undefined : theme.wax;
  const nextWax = next && !hidden ? theme.nextWax : undefined;
  const body = dump?.body ?? emptyLine(sift, loading);
  const tall = body.length < 60 ? 300 : body.length < 135 ? 340 : 390;
  const seen = (thing: Dump | undefined): CSSProperties => ({ visibility: thing ? "visible" : "hidden" });

  return (
    <main className="stage">
      <div className="tl">
        <button type="button" className="wide pv" onClick={() => move(-1)}>
          <span className="words">{before ? dateAndWords(before) : "write something new"}</span>
        </button>
        <span className="wide rail" aria-hidden="true" style={{ opacity: theme.cord }} />
        <article
          data-glow="1"
          data-lift="1"
          data-anchor="1"
          data-body={wax}
          data-key="main"
          data-main=""
          className="blob hold"
          style={{ "--fs": blobSize(body.length, false), minHeight: tall } as CSSProperties}
        >
          {editing && dump ? (
            <EditForm dump={dump} theme={theme} className="words" />
          ) : (
            <div className={swap}>
              {dump ? <time className="script curDate">{shortDate(dump.date)}</time> : null}
              <p className="words curBody">{body}</p>
              {dump ? <DumpExtras dump={dump} /> : null}
            </div>
          )}
        </article>
        <span
          className="cd"
          data-body={nextWax}
          data-key="cord"
          data-flat="-1"
          data-amp="0.6"
          aria-hidden="true"
          style={{
            width: theme.cordW,
            height: theme.cordH,
            margin: theme.cordM,
            background: theme.cordBg,
            opacity: theme.cord2,
            ...seen(next),
          }}
        />
        <button
          type="button"
          className="nx"
          data-lift="1"
          data-body={nextWax}
          data-key="next"
          data-amp="0.6"
          onClick={() => move(1)}
          style={{
            width: theme.nextW,
            minHeight: theme.nextH,
            padding: theme.nextPad,
            color: theme.nextInk,
            ...seen(next),
          }}
        >
          <span className={swap}>
            <span className="script">{next ? shortDate(next.date) : ""}</span>
            <span className="cut words">{next ? cut(next.body, 82) : ""}</span>
          </span>
        </button>
        <span className="wide rail low" aria-hidden="true" style={{ opacity: theme.cord, ...seen(later) }} />
        <button type="button" className="wide later" onClick={() => move(2)} style={seen(later)}>
          {later ? dateAndWords(later) : ""}
        </button>
      </div>
    </main>
  );
}
