import type { CSSProperties, UIEvent } from "react";
import { penSize } from "@/lib/text";
import { dumpIt } from "@/state/dumps";
import { displayName, useApp } from "@/state/store";
import { COMPOSER_ID, ComposerKeys, useComposer } from "../composer-tools";
import { DraftDeal, DraftReel, Face } from "../photos";

/** Fades the top edge of a text that has been scrolled. */
export function markCut({ currentTarget: box }: UIEvent<HTMLTextAreaElement>) {
  if (box.parentElement) box.parentElement.dataset.cut = box.scrollTop > 3 ? "1" : "0";
}

export const fontSize = (length: number, print: boolean): CSSProperties =>
  ({ "--fs": penSize(length, !print) }) as CSSProperties;

export function PostHead({ date }: { date: string }) {
  const name = useApp((s) => (s.account ? displayName(s) : "you"));
  return (
    <div className="postHead">
      <span className="postFace" aria-hidden="true">
        <Face />
      </span>
      <b>{name}</b>
      <time>{date}</time>
    </div>
  );
}

export function LightComposer({ print }: { print: boolean }) {
  const { text, busy, box } = useComposer();
  const draft = useApp((s) => s.draft);
  const notice = useApp((s) => (s.view === "write" ? s.notice : ""));
  const post = print && draft.length > 0;

  return (
    <section className="snapSection" data-secn="0">
      <div className="sectionInner">
        <div className="titleBlock">
          <h1>dumpster.</h1>
          <p>
            dump your ideas, thoughts, or journal. <br />
            write it, add photos, get it out.
          </p>
        </div>
        <div className="composerWrap">
          <span className="railAt" data-rail="1" aria-hidden="true" />
          <div className="lineDate todayMark">today</div>
          <article className={`pen${busy ? " setting" : ""}${post ? " pics" : ""}`} data-card="1">
            {print ? <PostHead date="today" /> : null}
            {post ? <DraftReel photos={draft} /> : null}
            <label htmlFor={COMPOSER_ID} className="penLabel">
              what&apos;s on your mind?
            </label>
            <div className={text ? "grow" : "grow void"} data-v={text} style={fontSize(text.length, print)}>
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
                {busy ? "dumping..." : "dump it."}
              </button>
            </div>
          </article>
        </div>
        <div className="metaBar">
          <span>Ctrl/Cmd + Enter to dump</span>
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
