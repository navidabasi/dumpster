import { type CSSProperties, useMemo } from "react";
import type { Dump } from "@/data/types";
import { isoDay } from "@/lib/dates";
import { cut, dirOf } from "@/lib/text";
import type { Theme, ThemeName } from "@/lib/themes";
import { askDeleteDays } from "@/state/dumps";
import { useWords } from "@/state/lang";
import { go, showDump, showMonth } from "@/state/nav";
import { setState, useApp } from "@/state/store";
import { Heart, Key } from "../buttons";
import { Icon } from "../icon";
import { toggleSelecting } from "../light/calendar";
import { Pic } from "../photos";
import { useSwap } from "./entry";
import { Jelly } from "./write";

/** A whole month at once. The more you wrote on a day, the bigger, brighter or fuller it is. */
export function GlowMonth({ theme }: { theme: Theme }) {
  const dumps = useApp((s) => s.dumps);
  const [year, month] = useApp((s) => s.ym);
  const pickDay = useApp((s) => s.pickDay);
  const selecting = useApp((s) => s.selecting);
  const chosen = useApp((s) => s.chosen);
  const name = useApp((s) => s.theme);
  const hidden = useApp((s) => s.photo !== null || s.gate !== null);
  const swap = useSwap();

  const byDay = useMemo(() => {
    const days = new Map<string, Dump[]>();
    for (const dump of dumps) days.set(dump.date, [...(days.get(dump.date) ?? []), dump]);
    return days;
  }, [dumps]);

  const words = useWords();
  const { num, dates, month: t } = words;
  const first = dates.calendar.first(year, month);
  const blanks = (first.getDay() - dates.weekStart + 7) % 7;
  const dayAt = (k: number): Date => new Date(first.getFullYear(), first.getMonth(), first.getDate() + k);
  const total = [31, 30, 29, 28].find((k) => dates.calendar.split(dayAt(k - 1))[1] === month)!;
  const picked = Object.keys(chosen).filter((day) => chosen[day] && byDay.has(day));
  const said = byDay.get(pickDay)?.[0];
  const monthName = (by: number): string => dates.months[(month + by + 12) % 12];

  return (
    <main className="mo" data-anchor="1">
      <section className="mleft">
        <div className="mhead">
          <h1 className="script mname">{dates.months[month]}</h1>
          <div className="mkeys">
            <span className="keys">
              <Key label={t.backTo(monthName(-1))} icon="left" size={24} onClick={() => showMonth(year, month - 1)} />
              <Key label={t.onTo(monthName(1))} icon="right" size={24} onClick={() => showMonth(year, month + 1)} />
              <Key
                label={selecting ? t.stop : t.selectDays}
                icon={selecting ? "x" : "select"}
                size={24}
                aria-pressed={selecting}
                onClick={toggleSelecting}
              />
            </span>
            {picked.length ? (
              <button
                type="button"
                className="binGo"
                onClick={() => askDeleteDays(picked)}
                aria-label={t.deleteDays(picked.length)}
                title={t.deleteDays(picked.length)}
              >
                <Icon name="trash" size={20} />
                {num(picked.length)}
              </button>
            ) : null}
          </div>
        </div>
        <div
          data-lift="1"
          data-body={hidden ? undefined : theme.wax}
          data-key="main"
          data-main=""
          className="said hold"
        >
          <Jelly />
          <div className={swap}>
            <p className="saidDay">{dates.weekday(pickDay)}</p>
            <p className="words saidBody" dir={dirOf(said?.body ?? "")}>
              {said ? cut(said.body, 130) : t.nothing}
            </p>
            {said ? (
              <span className="keys saidKeys">
                <Heart dump={said} size={22} />
                <Key label={words.dump.open} icon="go" size={22} onClick={() => showDump(said.id)} />
              </span>
            ) : null}
          </div>
        </div>
      </section>
      <section className="mgrid" aria-label={`${dates.months[month]} ${num(year)}`}>
        <div className="week" aria-hidden="true">
          {dates.week.map((weekday) => (
            <span key={weekday}>{weekday}</span>
          ))}
        </div>
        <div className="days" style={{ gap: theme.gap }}>
          {Array.from({ length: blanks }, (_, k) => (
            <span key={`blank-${k}`} />
          ))}
          {Array.from({ length: total }, (_, k) => {
            const key = isoDay(dayAt(k));
            const on = selecting ? chosen[key] === true : pickDay === key;
            return (
              <Day
                key={key}
                id={key}
                label={`${dates.months[month]} ${num(k + 1)}`}
                number={k + 1}
                dumps={byDay.get(key)}
                on={on}
                look={dayLook(name, theme, byDay.get(key), on)}
                onClick={() => {
                  if (!byDay.has(key)) return;
                  if (selecting) setState((s) => ({ chosen: { ...s.chosen, [key]: !on } }));
                  else go({ pickDay: key });
                }}
              />
            );
          })}
        </div>
      </section>
    </main>
  );
}

type DayLook = {
  box?: CSSProperties;
  /** Diameter of a drop of wax. */
  wax?: number;
  /** How full of soil, and which. */
  fill?: { height: string; background: string };
  ring?: string;
};

function dayLook(name: ThemeName, theme: Theme, dumps: Dump[] | undefined, on: boolean): DayLook {
  const words = dumps?.reduce((sum, dump) => sum + dump.body.length, 0) ?? 0;
  const much = Math.min(1, words / 170);
  const level = words > 90 ? 2 : words > 52 ? 1 : 0;
  if (name === "lights on") {
    return {
      box: {
        borderRadius: 8,
        overflow: "hidden",
        background: dumps ? ["#e7857f", "#ffb678", "#ffe6b4"][level] : "rgba(35,26,38,.9)",
        color: dumps ? "#2a1622" : "#e6d3d4",
        boxShadow: dumps ? "0 0 34px rgba(255,190,130,.45)" : "none",
      },
      ring: on ? "inset 0 0 0 4px #8ceacb, inset 0 0 0 7px #2a2130" : undefined,
    };
  }
  if (name === "landfill") {
    return {
      box: { borderRadius: 6, overflow: "hidden", background: "#b4f1dc", color: "#2a1622" },
      fill: dumps && { height: `${Math.round(28 + much * 62)}%`, background: ["#ec8d84", "#f3a07e", "#ffb678"][level] },
      ring: on ? "inset 0 0 0 5px #2a1622" : undefined,
    };
  }
  return { box: { color: dumps ? theme.ink : theme.outSoft }, wax: dumps && Math.round(56 + much * 50) };
}

function Day(props: {
  id: string;
  label: string;
  number: number;
  dumps: Dump[] | undefined;
  on: boolean;
  look: DayLook;
  onClick: () => void;
}) {
  const { id, label, number, dumps, on, look, onClick } = props;
  const t = useWords();
  const photo = dumps?.find((dump) => dump.photos.length)?.photos[0];
  return (
    <button
      type="button"
      className="day0"
      data-lift="1"
      onClick={onClick}
      aria-label={`${label}, ${dumps ? t.dumps(dumps.length) : t.month.nothingThatDay}`}
      aria-pressed={on}
      style={look.box}
    >
      {look.wax ? (
        <span className="dayWax" data-body="2" data-key={id} style={{ "--dw": `${look.wax}px` } as CSSProperties} />
      ) : null}
      {look.fill ? <span className="dayFill" style={look.fill} /> : null}
      {photo ? <Pic className="dayPic" path={photo.path} alt="" /> : null}
      <span className="dayNum" style={{ borderColor: on ? "currentColor" : "transparent" }}>
        {t.num(number)}
      </span>
      {look.ring ? <span className="markd" aria-hidden="true" style={{ boxShadow: look.ring }} /> : null}
      {dumps?.some((dump) => dump.fav) ? (
        <span className="dayHeart">
          <Icon name="heart" size={16} />
        </span>
      ) : null}
    </button>
  );
}
