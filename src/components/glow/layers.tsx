import type { CSSProperties } from "react";
import type { Dump } from "@/data/types";
import { shortDate } from "@/lib/dates";
import { blobSize } from "@/lib/text";
import { SOIL, type Theme } from "@/lib/themes";
import { go } from "@/state/nav";
import { useApp } from "@/state/store";
import { Pic } from "../photos";
import { DumpExtras, EditForm, emptyLine, useIsEditing, useSwap } from "./timeline";

const SHOWN = 5;

function Edge({ seed, fill }: { seed: number; fill: string }) {
  return (
    <svg className="edge" aria-hidden="true" preserveAspectRatio="none">
      <path data-edge={seed} fill={fill} />
    </svg>
  );
}

/** The landfill: every dump is a layer of soil, and the timeline digs down through them. */
export function Layers({ theme, list, dig }: { theme: Theme; list: Dump[]; dig: boolean }) {
  const at = useApp((s) => Math.max(0, Math.min(s.i, list.length - 1)));
  const fresh = useApp((s) => s.fresh);
  const top = dig ? Math.max(0, Math.min(at - 1, list.length - SHOWN)) : 0;
  const layers = list.slice(top, top + (dig ? SHOWN : 3));
  const rock = dig ? "#30182e" : SOIL[Math.min(layers.length, 5)][0];

  return (
    <div className={dig ? "layers dig" : "layers"}>
      {dig && !layers.length ? <Empty /> : null}
      {layers.map((dump, k) => {
        const index = top + k;
        const [bg, ink] = SOIL[Math.min(k, 5)];
        const open = dig && index === at;
        const cls = `lay${dump.id === fresh && !dig ? " drop" : ""}${!dig && k > 1 ? " k3" : ""}`;
        return (
          <section key={dump.id} className={cls} data-lid={dump.id} style={{ background: bg, color: ink }}>
            <Edge seed={((list.length - index) % 7) + 1} fill={bg} />
            {open ? (
              <Dug dump={dump} theme={theme} />
            ) : (
              <Shut
                dump={dump}
                k={k}
                onClick={() => go({ view: "timeline", i: index, ...(dig ? {} : { sift: null }) })}
              />
            )}
          </section>
        );
      })}
      <section className="lay rock" data-lid="rock" style={{ background: rock }}>
        <Edge seed={5} fill={rock} />
      </section>
    </div>
  );
}

function Shut({ dump, k, onClick }: { dump: Dump; k: number; onClick: () => void }) {
  const photo = dump.photos[0];
  const { length } = dump.body;
  const odd = k % 2 === 1;
  return (
    <>
      {photo ? (
        <Pic
          className="wide layPhoto"
          path={photo.path}
          alt=""
          style={{ right: odd ? 210 : 360, transform: `rotate(${odd ? -8 : 7}deg)` }}
        />
      ) : null}
      <button
        type="button"
        className="lrow"
        onClick={onClick}
        style={{
          height: length < 52 ? 96 : length < 100 ? 106 : 124,
          padding: `0 ${photo ? 560 : 48}px 30px 48px`,
        }}
      >
        <span>{shortDate(dump.date)}</span>
        <span>{dump.body.replace(/\s+/g, " ")}</span>
      </button>
    </>
  );
}

const dugSize = (text: string): CSSProperties => ({ fontSize: blobSize(text.length, true) });

function Dug({ dump, theme }: { dump: Dump; theme: Theme }) {
  const editing = useIsEditing(dump);
  const swap = useSwap();
  return (
    <article className={`dug ${swap}`}>
      <div className="dugIn">
        {editing ? (
          <EditForm dump={dump} theme={theme} />
        ) : (
          <>
            <h2>{shortDate(dump.date)}</h2>
            <p className="dugBody" style={dugSize(dump.body)}>
              {dump.body}
            </p>
            <DumpExtras dump={dump} />
          </>
        )}
      </div>
    </article>
  );
}

function Empty() {
  const sift = useApp((s) => s.sift);
  const loading = useApp((s) => s.account !== null && !s.loaded);
  const [bg, ink] = SOIL[0];
  const words = emptyLine(sift, loading);
  return (
    <section className="lay" data-lid="none" style={{ background: bg, color: ink }}>
      <Edge seed={3} fill={bg} />
      <div className="dug">
        <p className="dugBody" style={dugSize(words)}>
          {words}
        </p>
      </div>
    </section>
  );
}
