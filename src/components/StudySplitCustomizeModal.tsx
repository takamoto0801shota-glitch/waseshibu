"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AfterTaskSubjectSheet } from "@/components/AfterTasksEditor";
import { useLocale, useTranslation } from "@/components/LocaleProvider";
import { useSheetPresence } from "@/hooks/useSheetPresence";
import { isAfterTaskOtherSubjectId } from "@/lib/breakAfterTasks";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import { translateSubject } from "@/lib/i18n/catalog";
import {
  STUDY_SPLIT_DEFAULT_MINUTES,
  STUDY_SPLIT_LONG_PRESS_MS,
  STUDY_SPLIT_MAX_MINUTES,
  STUDY_SPLIT_MAX_ROWS,
  STUDY_SPLIT_MIN_MINUTES,
} from "@/lib/studySplit/constants";
import {
  clampStudySplitMinutes,
  createDefaultStudySplitRow,
  defaultDurationForKind,
  refreshStudySplitRowsForDisplay,
  reorderStudySplitRows,
  resolveStudySplitSubjectLabel,
  sanitizeStudySplitRows,
} from "@/lib/studySplit/model";
import { syncStudySplitLocalNotifications } from "@/lib/studySplit/notifications";
import {
  clearStudySplitState,
  saveStudySplitState,
} from "@/lib/studySplit/storage";
import type { StudySplitKind, StudySplitRow } from "@/lib/studySplit/types";

type SubjectOption = { id: string; name: string };

type DragState = {
  activeIndex: number;
  pointerStartY: number;
  rowStride: number;
};

interface StudySplitCustomizeModalProps {
  open: boolean;
  onClose: () => void;
  userId: string;
  sessionStartedAt: number;
  initialRows: StudySplitRow[];
  subjects: SubjectOption[];
  onSaved: (rows: StudySplitRow[]) => void;
}

export function StudySplitCustomizeModal({
  open,
  onClose,
  userId,
  sessionStartedAt,
  initialRows,
  subjects,
  onSaved,
}: StudySplitCustomizeModalProps) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const [mounted, setMounted] = useState(false);
  const { present, exiting } = useSheetPresence(open);
  const [rows, setRows] = useState<StudySplitRow[]>(initialRows);
  const [pickerForId, setPickerForId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [translateY, setTranslateY] = useState(0);

  const listRef = useRef<HTMLUListElement>(null);
  const rowsRef = useRef(rows);
  const dragRef = useRef<DragState | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressOriginRef = useRef<{
    index: number;
    clientY: number;
    pointerId: number;
    target: HTMLElement;
  } | null>(null);

  rowsRef.current = rows;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const next =
      initialRows.length > 0
        ? refreshStudySplitRowsForDisplay(initialRows, sessionStartedAt)
        : [
            createDefaultStudySplitRow(
              STUDY_SPLIT_DEFAULT_MINUTES,
              "study",
              sessionStartedAt
            ),
          ];
    setRows(
      next.length > 0
        ? next
        : [
            createDefaultStudySplitRow(
              STUDY_SPLIT_DEFAULT_MINUTES,
              "study",
              sessionStartedAt
            ),
          ]
    );
    setPickerForId(null);
    setDrag(null);
    setTranslateY(0);
  }, [open, initialRows, sessionStartedAt]);

  useEffect(() => {
    if (!drag) return;

    const finishDrag = () => {
      dragRef.current = null;
      setDrag(null);
      setTranslateY(0);
    };

    const handleMove = (event: PointerEvent) => {
      const current = dragRef.current;
      const listEl = listRef.current;
      if (!current || !listEl) return;

      const deltaY = event.clientY - current.pointerStartY;
      setTranslateY(deltaY);

      const rowEls = Array.from(
        listEl.querySelectorAll<HTMLElement>("[data-split-row]")
      );
      if (rowEls.length === 0) return;

      let targetIndex = current.activeIndex;
      for (let i = 0; i < rowEls.length; i += 1) {
        const rect = rowEls[i]!.getBoundingClientRect();
        const mid = rect.top + rect.height / 2;
        if (event.clientY < mid) {
          targetIndex = i;
          break;
        }
        targetIndex = i;
      }

      if (targetIndex === current.activeIndex) return;

      const shift = targetIndex - current.activeIndex;
      const nextRows = reorderStudySplitRows(
        rowsRef.current,
        current.activeIndex,
        targetIndex
      );
      rowsRef.current = nextRows;
      setRows(nextRows);

      const nextDrag: DragState = {
        activeIndex: targetIndex,
        pointerStartY: current.pointerStartY + shift * current.rowStride,
        rowStride: current.rowStride,
      };
      dragRef.current = nextDrag;
      setDrag(nextDrag);
    };

    const handleUp = () => finishDrag();

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);

    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
  }, [drag]);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current != null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  if (!present || !mounted) return null;

  const backdropAnim = exiting
    ? "v4-sheet-backdrop v4-sheet-backdrop--out"
    : "v4-sheet-backdrop";
  const panelAnim = exiting
    ? "study-split-modal__panel--out"
    : "study-split-modal__panel--in";

  const otherLabel = t("break.afterTasksOther");
  const labelFor = (row: StudySplitRow, fallback: string) =>
    resolveStudySplitSubjectLabel(
      row,
      subjects,
      (name) => translateSubject(name, locale),
      fallback,
      otherLabel
    );

  const updateRow = (id: string, patch: Partial<StudySplitRow>) => {
    setRows((prev) =>
      prev.map((row) => (row.id === id ? { ...row, ...patch } : row))
    );
  };

  const addRow = (kind: StudySplitKind) => {
    if (rows.length >= STUDY_SPLIT_MAX_ROWS) return;
    emitTapFeedback("light");
    setRows((prev) => [
      ...prev,
      createDefaultStudySplitRow(
        defaultDurationForKind(kind),
        kind,
        sessionStartedAt
      ),
    ]);
  };

  const removeRow = (id: string) => {
    emitTapFeedback("light");
    setRows((prev) => {
      if (prev.length <= 1) {
        return [
          createDefaultStudySplitRow(
            STUDY_SPLIT_DEFAULT_MINUTES,
            "study",
            sessionStartedAt
          ),
        ];
      }
      return prev.filter((row) => row.id !== id);
    });
    if (pickerForId === id) setPickerForId(null);
  };

  const clearLongPress = () => {
    if (longPressTimerRef.current != null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  };

  const beginDrag = (
    index: number,
    clientY: number,
    target: HTMLElement,
    pointerId: number
  ) => {
    const row = target.closest<HTMLElement>("[data-split-row]");
    if (!row || !listRef.current) return;

    emitTapFeedback("light");
    const rowRect = row.getBoundingClientRect();
    const nextRow = row.nextElementSibling as HTMLElement | null;
    const rowStride = nextRow
      ? nextRow.getBoundingClientRect().top - rowRect.top
      : rowRect.height + 8;

    const nextDrag: DragState = {
      activeIndex: index,
      pointerStartY: clientY,
      rowStride,
    };
    dragRef.current = nextDrag;
    setDrag(nextDrag);
    setTranslateY(0);

    try {
      target.setPointerCapture(pointerId);
    } catch {
      /* noop */
    }
  };

  const onReorderPointerDown = (
    index: number,
    event: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (drag || pickerForId) return;
    event.preventDefault();
    event.stopPropagation();

    clearLongPress();
    const target = event.currentTarget;
    longPressOriginRef.current = {
      index,
      clientY: event.clientY,
      pointerId: event.pointerId,
      target,
    };

    longPressTimerRef.current = window.setTimeout(() => {
      const origin = longPressOriginRef.current;
      if (!origin) return;
      beginDrag(
        origin.index,
        origin.clientY,
        origin.target,
        origin.pointerId
      );
      longPressTimerRef.current = null;
    }, STUDY_SPLIT_LONG_PRESS_MS);
  };

  const onReorderPointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const origin = longPressOriginRef.current;
    if (!origin || drag) return;
    if (Math.abs(event.clientY - origin.clientY) > 10) {
      clearLongPress();
    }
  };

  const onReorderPointerUp = () => {
    if (!drag) clearLongPress();
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    emitTapFeedback("study");
    try {
      const cleaned = sanitizeStudySplitRows(rows, sessionStartedAt);
      saveStudySplitState({
        userId,
        sessionStartedAt,
        rows: cleaned,
        updatedAt: Date.now(),
      });
      await syncStudySplitLocalNotifications({
        rows: cleaned,
        sessionStartedAt,
        resolveSubject: (row) => labelFor(row, ""),
        copy: {
          title: t("studySplit.notifyTitle"),
          bodyForSubject: (subject) =>
            t("studySplit.notifyBodySubject", { subject }),
          bodyGeneric: t("studySplit.notifyBodyGeneric"),
          untitledSubject: t("studySplit.subjectPlaceholder"),
          titleBreak: t("studySplit.notifyTitleBreak"),
          bodyBreak: t("studySplit.notifyBodyBreak"),
        },
      });
      onSaved(cleaned);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    emitTapFeedback("light");
    clearStudySplitState();
    const { cancelStudySplitLocalNotifications } = await import(
      "@/lib/studySplit/notifications"
    );
    await cancelStudySplitLocalNotifications();
    onSaved([]);
    onClose();
  };

  const pickingRow = pickerForId
    ? rows.find((row) => row.id === pickerForId) ?? null
    : null;

  const modal = (
    <>
      <div
        className={`fixed inset-0 z-[80] bg-black/55 ${backdropAnim}`}
        onClick={exiting || pickerForId || drag ? undefined : onClose}
      />
      <div
        className={`study-split-modal ${panelAnim}`}
        role="dialog"
        aria-modal="true"
        aria-label={t("studySplit.title")}
      >
        <div
          className="study-split-modal__glow study-split-modal__glow--left"
          aria-hidden
        />
        <div
          className="study-split-modal__glow study-split-modal__glow--right"
          aria-hidden
        />
        <div className="study-split-modal__panel">
          <button
            type="button"
            className="study-split-modal__close"
            aria-label={t("common.cancel")}
            onClick={() => {
              emitTapFeedback("light");
              setPickerForId(null);
              onClose();
            }}
          >
            ×
          </button>

          <header className="study-split-modal__header">
            <p className="study-split-modal__eyebrow">
              {t("studySplit.eyebrow")}
            </p>
            <h2 className="study-split-modal__title">{t("studySplit.title")}</h2>
          </header>

          <div
            className="study-split-modal__timeline"
            style={{
              ["--split-count" as string]: String(Math.max(1, rows.length)),
            }}
          >
            <ul
              ref={listRef}
              className={`study-split-modal__rows${
                drag ? " study-split-modal__rows--dragging" : ""
              }`}
            >
              {rows.map((row, index) => {
                const isBreak = row.kind === "break";
                const subjectLabel = isBreak
                  ? t("studySplit.breakLabel")
                  : labelFor(row, t("studySplit.pickSubject"));
                const hasSubject = Boolean(
                  row.subjectId || row.customSubject.trim()
                );
                const isDragging = drag?.activeIndex === index;
                return (
                  <li
                    key={row.id}
                    data-split-row
                    data-split-index={index}
                    className={`study-split-modal__row${
                      isBreak ? " study-split-modal__row--break" : ""
                    }${isDragging ? " study-split-modal__row--dragging" : ""}`}
                    style={
                      isDragging
                        ? {
                            transform: `translateY(${translateY}px)`,
                            zIndex: 20,
                          }
                        : undefined
                    }
                  >
                    <button
                      type="button"
                      className={`study-split-modal__handle${
                        isDragging ? " study-split-modal__handle--active" : ""
                      }`}
                      aria-label={t("studySplit.reorderAria", {
                        n: index + 1,
                      })}
                      onPointerDown={(e) => onReorderPointerDown(index, e)}
                      onPointerMove={onReorderPointerMove}
                      onPointerUp={onReorderPointerUp}
                      onPointerCancel={onReorderPointerUp}
                    >
                      <span
                        className={`study-split-modal__node${
                          isBreak ? " study-split-modal__node--break" : ""
                        }`}
                        aria-hidden
                      />
                    </button>
                    <div className="study-split-modal__row-body">
                      <div className="study-split-modal__row-main">
                        <label className="study-split-modal__minutes">
                          <input
                            type="number"
                            inputMode="numeric"
                            min={STUDY_SPLIT_MIN_MINUTES}
                            max={STUDY_SPLIT_MAX_MINUTES}
                            value={row.durationMinutes}
                            disabled={Boolean(drag)}
                            aria-label={t("studySplit.minutesAria", {
                              n: index + 1,
                            })}
                            onChange={(e) => {
                              const next = Number(e.target.value);
                              const minutes = clampStudySplitMinutes(
                                Number.isFinite(next)
                                  ? next
                                  : STUDY_SPLIT_DEFAULT_MINUTES
                              );
                              updateRow(row.id, {
                                durationMinutes: minutes,
                              });
                            }}
                          />
                          <span className="study-split-modal__minutes-suffix">
                            {t("studySplit.durationSuffix")}
                          </span>
                        </label>

                        {isBreak ? (
                          <span
                            className="study-split-modal__break-badge"
                            aria-label={t("studySplit.breakBadgeAria", {
                              n: index + 1,
                            })}
                          >
                            {subjectLabel}
                          </span>
                        ) : (
                          <button
                            type="button"
                            className={`study-split-modal__subject-btn${
                              hasSubject
                                ? " study-split-modal__subject-btn--selected"
                                : ""
                            }`}
                            aria-expanded={pickerForId === row.id}
                            aria-label={t("studySplit.subjectAria", {
                              n: index + 1,
                            })}
                            disabled={Boolean(drag)}
                            onClick={() => {
                              emitTapFeedback("study");
                              setPickerForId(row.id);
                            }}
                          >
                            <span className="study-split-modal__subject-label">
                              {subjectLabel}
                            </span>
                          </button>
                        )}

                        <button
                          type="button"
                          className="study-split-modal__remove"
                          aria-label={t("studySplit.removeRow")}
                          disabled={Boolean(drag)}
                          onClick={() => removeRow(row.id)}
                        >
                          −
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="study-split-modal__footer">
            <div className="study-split-modal__add-row">
              <button
                type="button"
                className="study-split-modal__add"
                disabled={rows.length >= STUDY_SPLIT_MAX_ROWS || Boolean(drag)}
                onClick={() => addRow("study")}
              >
                {t("studySplit.addStudy")}
              </button>
              <button
                type="button"
                className="study-split-modal__add study-split-modal__add--break"
                disabled={rows.length >= STUDY_SPLIT_MAX_ROWS || Boolean(drag)}
                onClick={() => addRow("break")}
              >
                {t("studySplit.addBreak")}
              </button>
            </div>
            <div className="study-split-modal__actions">
              <button
                type="button"
                className="study-split-modal__clear"
                disabled={Boolean(drag)}
                onClick={() => void handleClear()}
              >
                {t("studySplit.clear")}
              </button>
              <button
                type="button"
                className="study-split-modal__save v4-btn-tap"
                disabled={saving || Boolean(drag)}
                onClick={() => void handleSave()}
              >
                {t("studySplit.save")}
              </button>
            </div>
          </div>
        </div>
      </div>

      <AfterTaskSubjectSheet
        open={pickerForId != null}
        elevated
        subjects={subjects}
        selectedId={
          pickingRow?.subjectId &&
          (subjects.some((s) => s.id === pickingRow.subjectId) ||
            isAfterTaskOtherSubjectId(pickingRow.subjectId))
            ? pickingRow.subjectId
            : null
        }
        onSelect={(id) => {
          if (!pickerForId) return;
          updateRow(pickerForId, {
            subjectId: id,
            customSubject: "",
          });
        }}
        onClear={() => {
          if (!pickerForId) return;
          updateRow(pickerForId, {
            subjectId: null,
            customSubject: "",
          });
        }}
        onClose={() => setPickerForId(null)}
      />
    </>
  );

  return createPortal(modal, document.body);
}
