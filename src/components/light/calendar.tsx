import { type TouchEvent, useRef } from "react";
import type { Dump } from "@/data/types";
import { capital, fromIso, monthSpan } from "@/lib/dates";
import { dirOf } from "@/lib/text";
import { askDelete, askDeleteMany } from "@/state/dumps";
import { useWords } from "@/state/lang";
import { leaveCalendar, showDump, showMonth } from "@/state/nav";
import { way } from "@/state/rig";
import { folderName, setState, useApp } from "@/state/store";
import { Heart, Key } from "../buttons";
import { Icon } from "../icon";
import { Pic } from "../photos";

export const toggleSelecting = () => setState((s) => ({ selecting: !s.selecting, chosen: {} }));

export function LightCalendar({ print }: { print: boolean }) {
  const dumps = useApp((s) => s.dumps);
  const [year, month] = useApp((s) => s.ym);
  const pop = useApp((s) => s.pop);
  const selecting = useApp((s) => s.selecting);
  const chosen = useApp((s) => s.chosen);

  const { num, dumps: dumpsOf, dates, month: t } = useWords();

  const [start, until] = monthSpan(dates.calendar, year, month);
  const cards = dumps.filter((dump) => dump.date >= start && dump.date < until);
  const picked = cards.filter((dump) => chosen[dump.id]);
  const all = cards.length > 0 && picked.length === cards.length;
  const earlier = dumps.some((dump) => dump.date < start);
  const later = dumps.some((dump) => dump.date >= until);
  const name = capital(dates.months[month]);
  const swipe = useSwipe(
    () => later && showMonth(year, month + 1),
    () => earlier && showMonth(year, month - 1),
  );

  return (
    <div className="overlay" data-cal="1" {...swipe}>
      <div className="calScroll">
        <div className="wrapper">
          {pop === "month" || pop === "year" ? (
            <div className="pickerBackdrop" onClick={() => setState({ pop: null })} />
          ) : null}
          <div className="topRow">
            {selecting ? (
              <Key
                label={t.deleteSelected}
                icon="trash"
                className="calKey binMany"
                disabled={!picked.length}
                onClick={() => askDeleteMany(picked)}
              >
                <span>{picked.length ? num(picked.length) : ""}</span>
              </Key>
            ) : (
              <Key label={t.toTimeline} icon="left" className="calKey" onClick={leaveCalendar} />
            )}
            <div className="topRowRight">
              {selecting ? (
                <>
                  <Key
                    label={all ? t.deselectAll : t.selectAll}
                    icon="checks"
                    className={all ? "calKey on" : "calKey"}
                    onClick={() =>
                      setState({ chosen: all ? {} : Object.fromEntries(cards.map((dump) => [dump.id, true])) })
                    }
                  />
                  <Key label={t.stop} icon="x" className="calKey" onClick={toggleSelecting} />
                </>
              ) : null}
              {!selecting && cards.length ? (
                <Key label={t.selectDumps} icon="select" className="calKey" onClick={toggleSelecting} />
              ) : null}
            </div>
          </div>
          <div className="header">
            <button
              type="button"
              className="navButton"
              onClick={() => showMonth(year, month - 1)}
              disabled={!earlier}
              aria-label={t.previous}
            >
              <Icon name="left" size={18} />
            </button>
            <div className="headerCenter" data-pop="1">
              <button
                type="button"
                className="monthText"
                aria-expanded={pop === "month"}
                onClick={() => setState({ pop: pop === "month" ? null : "month", pickY: year })}
              >
                {name}
              </button>
              <button
                type="button"
                className="yearText"
                aria-expanded={pop === "year"}
                onClick={() => setState({ pop: pop === "year" ? null : "year" })}
              >
                {num(year)}
              </button>
              {pop === "month" ? <MonthPicker year={year} month={month} /> : null}
              {pop === "year" ? <YearPicker year={year} month={month} dumps={dumps} /> : null}
            </div>
            <button
              type="button"
              className="navButton"
              onClick={() => showMonth(year, month + 1)}
              disabled={!later}
              aria-label={t.next}
            >
              <Icon name="right" size={18} />
            </button>
          </div>
          {cards.length ? (
            <p className="entryCount">
              {dumpsOf(cards.length)}
              {picked.length ? ` · ${t.selected(picked.length)}` : ""}
            </p>
          ) : (
            <p className="calEmpty">{t.empty(name, num(year))}</p>
          )}
          <div className="cardGrid">
            {cards.map((dump) => (
              <Card key={dump.id} dump={dump} print={print} selecting={selecting} on={chosen[dump.id] === true} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const TILTS = [-5, 4, -3];

function Card({ dump, print, selecting, on }: { dump: Dump; print: boolean; selecting: boolean; on: boolean }) {
  const folder = useApp((s) => folderName(s.folders, dump.folderId));
  const cover = print ? dump.photos[0] : undefined;
  const words = useWords();
  const t = words.month;
  const day = words.dates.short(dump.date);
  const open = () => {
    if (selecting) setState((s) => ({ chosen: { ...s.chosen, [dump.id]: !on } }));
    else showDump(dump.id);
  };
  return (
    <div className={`gridCard${on ? " gridCardSelected" : ""}${cover ? " pic" : ""}`} data-calcard="1" onClick={open}>
      {selecting ? (
        <div className={on ? "checkbox checkboxChecked" : "checkbox"} aria-hidden="true">
          <Icon name="check" size={14} />
        </div>
      ) : (
        <button
          type="button"
          className="cardDeleteButton"
          aria-label={t.delete}
          title={t.deleteShort}
          onClick={(event) => {
            event.stopPropagation();
            askDelete(dump);
          }}
        >
          <Icon name="trash" size={18} />
        </button>
      )}
      {cover ? <Pic className="cover" path={cover.path} alt="" /> : null}
      <span className="gridCardDate">{capital(day)}</span>
      <button
        type="button"
        className="gridCardBody"
        dir={dirOf(dump.body)}
        aria-label={(selecting ? (on ? t.deselect : t.select) : t.open)(day)}
        aria-pressed={selecting ? on : undefined}
        onClick={(event) => {
          event.stopPropagation();
          open();
        }}
      >
        {dump.body}
      </button>
      <span className="gridCardMeta">
        <Heart dump={dump} size={20} className="gridHeart" />
        {folder ? (
          <span className="gridCardFolder">
            <Icon name="folder" size={16} />
            <span>{folder}</span>
          </span>
        ) : null}
        <span className="minis" aria-hidden="true">
          {dump.photos.slice(0, 3).map((photo, k) => (
            <Pic key={photo.path} path={photo.path} alt="" style={{ rotate: `${TILTS[k]}deg` }} />
          ))}
        </span>
      </span>
    </div>
  );
}

function MonthPicker({ year, month }: { year: number; month: number }) {
  const shown = useApp((s) => s.pickY);
  const { num, dates, month: t } = useWords();
  return (
    <div className="picker">
      <div className="pickerHeader">
        <button
          type="button"
          className="pickerYearButton"
          onClick={() => setState({ pickY: shown - 1 })}
          aria-label={t.previousYear}
        >
          <Icon name="left" size={14} />
        </button>
        <span className="pickerYearLabel">{num(shown)}</span>
        <button
          type="button"
          className="pickerYearButton"
          onClick={() => setState({ pickY: shown + 1 })}
          aria-label={t.nextYear}
        >
          <Icon name="right" size={14} />
        </button>
      </div>
      <div className="pickerGrid">
        {dates.months.map((name, k) => (
          <button
            key={name}
            type="button"
            className={k === month && shown === year ? "pickerItem pickerItemActive" : "pickerItem"}
            onClick={() => showMonth(shown, k)}
          >
            {dates.monthShort(k)}
          </button>
        ))}
      </div>
    </div>
  );
}

function YearPicker({ year, month, dumps }: { year: number; month: number; dumps: Dump[] }) {
  const { num, dates } = useWords();
  const yearOf = (day: Date) => dates.calendar.split(day)[0];
  const years = new Set([yearOf(new Date()), year, ...dumps.map((dump) => yearOf(fromIso(dump.date)))]);
  return (
    <div className="picker">
      <div className="pickerGrid">
        {[...years]
          .sort((a, b) => b - a)
          .map((option) => (
            <button
              key={option}
              type="button"
              className={option === year ? "pickerItem pickerItemActive" : "pickerItem"}
              onClick={() => showMonth(option, month)}
            >
              {num(option)}
            </button>
          ))}
      </div>
    </div>
  );
}

/** Swiping sideways turns the month like a page, in the direction people read. */
function useSwipe(next: () => void, previous: () => void) {
  const from = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (event: TouchEvent) => {
      const { clientX: x, clientY: y } = event.touches[0];
      from.current = event.touches.length === 1 ? { x, y } : null;
    },
    onTouchEnd: (event: TouchEvent) => {
      const start = from.current;
      from.current = null;
      if (!start) return;
      const dx = event.changedTouches[0].clientX - start.x;
      const dy = event.changedTouches[0].clientY - start.y;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 2) return;
      if (dx * way() < 0) next();
      else previous();
    },
  };
}
