"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import type { CalendarMonthData, EntryWithPhotos, FolderRecord } from "@/lib/types";
import styles from "./calendar-view.module.css";

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const MONTH_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

const shortDateFmt = typeof Intl !== "undefined"
  ? new Intl.DateTimeFormat("en", { month: "short", day: "numeric" })
  : null;

function formatCardDate(value: string): string {
  if (shortDateFmt) return shortDateFmt.format(new Date(value));
  return new Date(value).toLocaleDateString("en");
}

type CalendarViewProps = {
  folders: FolderRecord[];
  loadMonthData: (year: number, month: number) => Promise<CalendarMonthData>;
  refreshToken: number;
  onClose: () => void;
  onSelectEntry: (entryId: string) => void;
  onDeleteEntry: (entry: EntryWithPhotos) => void;
  onDeleteEntries: (entries: EntryWithPhotos[]) => void;
};

export function CalendarView({
  folders,
  loadMonthData,
  refreshToken,
  onClose,
  onSelectEntry,
  onDeleteEntry,
  onDeleteEntries,
}: CalendarViewProps) {
  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const currentMonth = useMemo(() => new Date().getMonth(), []);
  const [year, setYear] = useState(currentYear);
  const [month, setMonth] = useState(currentMonth);
  const [pickerType, setPickerType] = useState<"month" | "year" | null>(null);
  const [pickerYear, setPickerYear] = useState(year);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isSelecting, setIsSelecting] = useState(false);

  const [monthEntries, setMonthEntries] = useState<EntryWithPhotos[]>([]);
  const [hasPrev, setHasPrev] = useState(false);
  const [hasNext, setHasNext] = useState(false);
  const [yearOptions, setYearOptions] = useState<number[]>([currentYear]);
  const [isLoadingMonth, setIsLoadingMonth] = useState(true);
  const [monthNotice, setMonthNotice] = useState<string | null>(null);

  const overlayRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const touchStartX = useRef<number>(0);
  const loadRequestIdRef = useRef(0);

  const setCardRef = useCallback((id: string) => (node: HTMLDivElement | null) => {
    if (node) cardRefs.current.set(id, node);
    else cardRefs.current.delete(id);
  }, []);

  useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay) return;
    const onMouseMove = (e: MouseEvent) => {
      overlay.style.setProperty("--cal-mx", `${e.clientX}px`);
      overlay.style.setProperty("--cal-my", `${e.clientY}px`);
      cardRefs.current.forEach((card) => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty("--cal-lx", `${e.clientX - rect.left}px`);
        card.style.setProperty("--cal-ly", `${e.clientY - rect.top}px`);
      });
    };
    overlay.addEventListener("mousemove", onMouseMove);
    return () => overlay.removeEventListener("mousemove", onMouseMove);
  }, []);

  useEffect(() => {
    const requestId = ++loadRequestIdRef.current;

    void loadMonthData(year, month)
      .then((data) => {
        if (requestId !== loadRequestIdRef.current) return;
        setMonthEntries(data.entries);
        setHasPrev(data.hasPrev);
        setHasNext(data.hasNext);
        setYearOptions(data.yearOptions.length > 0 ? data.yearOptions : [currentYear]);
        setMonthNotice(null);
      })
      .catch((error: unknown) => {
        if (requestId !== loadRequestIdRef.current) return;
        setMonthEntries([]);
        setHasPrev(false);
        setHasNext(false);
        setMonthNotice(error instanceof Error ? error.message : "Could not load calendar data.");
      })
      .finally(() => {
        if (requestId === loadRequestIdRef.current) {
          setIsLoadingMonth(false);
          setSelectedIds(new Set());
          setIsSelecting(false);
        }
      });
  }, [currentYear, loadMonthData, month, refreshToken, year]);

  const folderMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const f of folders) map[f.id] = f.name;
    return map;
  }, [folders]);

  const goToPrevMonth = () => {
    setIsLoadingMonth(true);
    setMonthNotice(null);
    if (month === 0) {
      setYear(year - 1);
      setMonth(11);
    } else {
      setMonth(month - 1);
    }
    setSelectedIds(new Set());
  };

  const goToNextMonth = () => {
    setIsLoadingMonth(true);
    setMonthNotice(null);
    if (month === 11) {
      setYear(year + 1);
      setMonth(0);
    } else {
      setMonth(month + 1);
    }
    setSelectedIds(new Set());
  };

  const selectMonth = (m: number) => {
    setIsLoadingMonth(true);
    setMonthNotice(null);
    setYear(pickerYear);
    setMonth(m);
    setPickerType(null);
    setSelectedIds(new Set());
  };

  const selectYear = (y: number) => {
    setIsLoadingMonth(true);
    setMonthNotice(null);
    setYear(y);
    setPickerYear(y);
    setPickerType(null);
    setSelectedIds(new Set());
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === monthEntries.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(monthEntries.map((e) => e.id)));
    }
  };

  const enterSelectMode = () => {
    setIsSelecting(true);
    setSelectedIds(new Set());
  };

  const exitSelectMode = () => {
    setIsSelecting(false);
    setSelectedIds(new Set());
  };

  const handleBulkDelete = () => {
    const toDelete = monthEntries.filter((e) => selectedIds.has(e.id));
    if (toDelete.length === 0) return;
    onDeleteEntries(toDelete);
  };

  const allSelected = monthEntries.length > 0 && selectedIds.size === monthEntries.length;

  return (
    <div
      ref={overlayRef}
      className={styles.overlay}
      onTouchStart={(e) => {
        touchStartX.current = e.touches[0].clientX;
      }}
      onTouchEnd={(e) => {
        const delta = touchStartX.current - e.changedTouches[0].clientX;
        if (Math.abs(delta) < 50) return;
        if (delta > 0 && hasNext) goToNextMonth();
        if (delta < 0 && hasPrev) goToPrevMonth();
      }}
    >
      <div className={styles.wrapper}>
        <div className={styles.topRow}>
          <button type="button" className={styles.backButton} onClick={onClose}>
            &larr; Timeline
          </button>
          <div className={styles.topRowRight}>
            {isSelecting ? (
              <>
                <button type="button" className={styles.selectAllButton} onClick={toggleSelectAll}>
                  {allSelected ? "Deselect all" : "Select all"}
                </button>
                {selectedIds.size > 0 && (
                  <button type="button" className={styles.bulkDeleteButton} onClick={handleBulkDelete}>
                    Delete {selectedIds.size}
                  </button>
                )}
                <button type="button" className={styles.cancelSelectButton} onClick={exitSelectMode}>
                  Cancel
                </button>
              </>
            ) : (
              !isLoadingMonth && monthEntries.length > 0 && (
                <button type="button" className={styles.selectButton} onClick={enterSelectMode}>
                  Select
                </button>
              )
            )}
          </div>
        </div>

        <div className={styles.header}>
          <button type="button" className={styles.navButton} onClick={goToPrevMonth} disabled={!hasPrev || isLoadingMonth} aria-label="Previous month">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
          </button>

          <div className={styles.headerCenter}>
            <button type="button" className={styles.monthText} onClick={() => { setPickerYear(year); setPickerType(pickerType === "month" ? null : "month"); }}>
              {MONTH_NAMES[month]}
            </button>
            <button type="button" className={styles.yearText} onClick={() => { setPickerYear(year); setPickerType(pickerType === "year" ? null : "year"); }}>
              {year}
            </button>

            {pickerType === "month" && (
              <>
                <div className={styles.pickerBackdrop} onClick={() => setPickerType(null)} />
                <div className={styles.picker}>
                  <div className={styles.pickerHeader}>
                    <button type="button" className={styles.pickerYearButton} onClick={() => setPickerYear(pickerYear - 1)}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
                    </button>
                    <span className={styles.pickerYearLabel}>{pickerYear}</span>
                    <button type="button" className={styles.pickerYearButton} onClick={() => setPickerYear(pickerYear + 1)}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6" /></svg>
                    </button>
                  </div>
                  <div className={styles.pickerGrid}>
                    {MONTH_SHORT.map((name, i) => (
                      <button key={name} type="button" className={clsx(styles.pickerItem, i === month && pickerYear === year && styles.pickerItemActive)} onClick={() => selectMonth(i)}>
                        {name}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}

            {pickerType === "year" && (
              <>
                <div className={styles.pickerBackdrop} onClick={() => setPickerType(null)} />
                <div className={styles.picker}>
                  <div className={styles.pickerGrid}>
                    {yearOptions.map((y) => (
                      <button key={y} type="button" className={clsx(styles.pickerItem, y === year && styles.pickerItemActive)} onClick={() => selectYear(y)}>
                        {y}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>

          <button type="button" className={styles.navButton} onClick={goToNextMonth} disabled={!hasNext || isLoadingMonth} aria-label="Next month">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M9 18l6-6-6-6" /></svg>
          </button>
        </div>

        {!isLoadingMonth && monthEntries.length > 0 && (
          <p className={styles.entryCount}>
            {monthEntries.length} dump{monthEntries.length !== 1 ? "s" : ""}
            {selectedIds.size > 0 && ` · ${selectedIds.size} selected`}
          </p>
        )}

        {isLoadingMonth ? (
          <p className={styles.emptyState}>Loading {MONTH_NAMES[month]} {year}...</p>
        ) : monthNotice ? (
          <p className={styles.emptyState}>{monthNotice}</p>
        ) : monthEntries.length > 0 ? (
          <div className={styles.cardGrid}>
            {monthEntries.map((entry) => {
              const photoCount = entry.entry_photos.length;
              const isSelected = selectedIds.has(entry.id);

              return (
                <div
                  key={entry.id}
                  ref={setCardRef(entry.id)}
                  className={clsx(styles.gridCard, isSelected && styles.gridCardSelected, isSelecting && styles.gridCardSelecting)}
                  onClick={() => {
                    if (isSelecting) {
                      toggleSelect(entry.id);
                      return;
                    }
                    onSelectEntry(entry.id);
                  }}
                >
                  {isSelecting && (
                    <div className={clsx(styles.checkbox, isSelected && styles.checkboxChecked)} aria-hidden="true">
                      {isSelected && (
                        <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M2 6l3 3 5-5" />
                        </svg>
                      )}
                    </div>
                  )}

                  {!isSelecting && (
                    <button
                      type="button"
                      className={styles.cardDeleteButton}
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteEntry(entry);
                      }}
                      aria-label="Delete dump"
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="3 6 5 6 21 6" />
                        <path d="M19 6l-1 14H6L5 6" />
                        <path d="M10 11v6M14 11v6" />
                        <path d="M9 6V4h6v2" />
                      </svg>
                    </button>
                  )}

                  <span className={styles.gridCardDate}>{formatCardDate(entry.created_at)}</span>
                  <span className={styles.gridCardBody}>{entry.body}</span>
                  <span className={styles.gridCardMeta}>
                    <span className={styles.gridCardFolder}>{folderMap[entry.folder_id] ?? "landfill"}</span>
                    {photoCount > 0 && (
                      <span className={styles.gridCardPhotos}>{photoCount} photo{photoCount !== 1 ? "s" : ""}</span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <p className={styles.emptyState}>No dumps in {MONTH_NAMES[month]} {year}.</p>
        )}
      </div>
    </div>
  );
}
