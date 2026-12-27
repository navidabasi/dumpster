import type { CSSProperties, UIEvent } from "react";
import type { Dump } from "@/data/types";
import { dirOf, penSize } from "@/lib/text";
import { dumpIt } from "@/state/dumps";
import { useWords } from "@/state/lang";
import { displayName, useApp, writerOf } from "@/state/store";
import { COMPOSER_ID, ComposerKeys, useComposer } from "../composer-tools";
import { DraftDeal, DraftReel, Face, PersonKey } from "../photos";

/** Fades the top edge of a text that has been scrolled. */
export function markCut({ currentTarget: box }: UIEvent<HTMLTextAreaElement>) {
  if (box.parentElement) box.parentElement.dataset.cut = box.scrollTop > 3 ? "1" : "0";
}

export const fontSize = (length: number, print: boolean): CSSProperties =>
  ({ "--fs": penSize(length, !print) }) as CSSProperties;

/** Who and when, on top of a print. */
export function PostHead({ date, dump }: { date: string; dump?: Dump }) {
  const own = useApp(displayName);
  const person = useApp((s) => dump && writerOf(s, dump));
  // a link doesn't tell who wrote it
  if (dump?.by && !person)
    return (
      <div className="postHead">
        <time>{date}</time>
      </div>
    );
  return (
    <div className="postHead">
      {person ? (
        <PersonKey person={person} folder={dump!.folderId} />
      ) : (
        <>
          <span className="postFace" aria-hidden="true">
            <Face />
          </span>
          <b>{own}</b>
        </>
      )}
      <time>{date}</time>
    </div>
  );
}

export function LightComposer({ print }: { print: boolean }) {
  const { text, busy, box } = useComposer();
  const draft = useApp((s) => s.draft);
  const notice = useApp((s) => (s.view === "write" ? s.notice : ""));
  const post = print && draft.length > 0;
  const words = useWords();
  const t = words.write;

  return (
    <section className="snapSection" data-secn="0">
      <div className="sectionInner">
        <div className="titleBlock">
          <h1 dir="ltr">dumpster.</h1>
          <p>
            {t.about[0]} <br />
            {t.about[1]}
          </p>
        </div>
        <div className="composerWrap">
          <span className="railAt" data-rail="1" aria-hidden="true" />
          <div className="lineDate todayMark">{words.dates.today}</div>
          <article className={`pen${busy ? " setting" : ""}${post ? " pics" : ""}`} data-card="1">
            {print ? <PostHead date={words.dates.today} /> : null}
            {post ? <DraftReel photos={draft} /> : null}
            <label htmlFor={COMPOSER_ID} className="penLabel">
              {t.mind}
            </label>
            <div
              className={text ? "grow" : "grow void"}
              dir={dirOf(text)}
              data-v={text}
              style={fontSize(text.length, print)}
            >
              <textarea {...box} onScroll={markCut} />
            </div>
            {!print && draft.length ? <DraftDeal photos={draft} /> : null}
            <div className="penRow">
              <ComposerKeys heart={22} size={20} />
              <button
                type="button"
                className="dumpIt"
                onClick={() => void dumpIt()}
                disabled={busy || (!text.trim() && !draft.length)}
              >
                {busy ? t.dumping : t.dump}
              </button>
            </div>
          </article>
        </div>
        <div className="metaBar">
          <span>{t.keys}</span>
        </div>
        {notice ? (
          <p className="notice" role="status">
            {notice}
          </p>
        ) : null}
      </div>
    </section>
  );
}
