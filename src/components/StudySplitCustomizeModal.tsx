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
  STUDY_SPLIT_GAP_PX_PER_MINUTE,
  STUDY_SPLIT_LONG_PRESS_MOVE_PX,
  STUDY_SPLIT_LONG_PRESS_MS,
  STUDY_SPLIT_MAX_MINUTES,
  STUDY_SPLIT_MAX_ROWS,
  STUDY_SPLIT_MIN_MINUTES,
} from "@/lib/studySplit/constants";
import {
  applyStudySplitEndToRows,
  clampStudySplitMinutes,
  createDefaultStudySplitRow,
  defaultDurationForKind,
  refreshStudySplitRowsForDisplay,
  reorderStudySplitRows,
  resolveStudySplitSubjectLabel,
  sanitizeStudySplitRows,
  shiftStudySplitGap,
  studySplitDerivedEndMs,
  studySplitGapDeltaFromDragPx,
  studySplitGapOf,
  studySplitTotalDurationMinutes,
} from "@/lib/studySplit/model";
import {
  formatStudySplitTimeInput,
  parseStudySplitTimeInput,
} from "@/lib/studySplit/clockLabel";
import { syncStudySplitLocalNotifications } from "@/lib/studySplit/notifications";
import { buildStudySplitNotifyCopy } from "@/lib/studySplit/notifyCopy";
import {
  clearStudySplitState,
  saveStudySplitState,
} from "@/lib/studySplit/storage";
import type { StudySplitKind, StudySplitRow } from "@/lib/studySplit/types";

type SubjectOption = { id: string; name: string };

type DragState = {
  activeIndex: number;
  /** pointer Y when drag began (viewport) */
  pointerStartY: number;
  /** row offsetTop within list when drag began / after last swap */
  homeOffsetTop: number;
  rowHeight: number;
  listHeight: number;
};

interface StudySplitCustomizeModalProps {
  open: boolean;
  onClose: () => void;
  userId: string;
  /**
   * 勉強セッション開始時刻。ホームなど未開始時は null
   * （プラン保存のみ・ローカル通知は張らない）。
   */
  sessionStartedAt: number | null;
  /**
   * 予約画面で先頭バーの開始時刻表示に使う基準（予約時刻など, ms）。
   * 勉強中は sessionStartedAt、どちらも無ければ画面を開いた時刻を使う。
   */
  startClockAtMs?: number | null;
  initialRows: StudySplitRow[];
  subjects: SubjectOption[];
  onSaved: (rows: StudySplitRow[]) => void;
  /**
   * 予約フロー用: 空の予定表では保存確定できない（クリアは別ボタン）。
   * 勉強中カスタマイズでは未指定のまま（空保存＝クリア相当を許容）。
   */
  requireNonEmptySave?: boolean;
}

export function StudySplitCustomizeModal({
  open,
  onClose,
  userId,
  sessionStartedAt,
  startClockAtMs = null,
  initialRows,
  subjects,
  onSaved,
  requireNonEmptySave = false,
}: StudySplitCustomizeModalProps) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const [mounted, setMounted] = useState(false);
  const { present, exiting } = useSheetPresence(open);
  const [rows, setRows] = useState<StudySplitRow[]>(initialRows);
  const [emptySaveBlocked, setEmptySaveBlocked] = useState(false);
  /** 分数入力の下書き（空欄を許す。blur / 保存で確定） */
  const [minutesDraftById, setMinutesDraftById] = useState<
    Record<string, string>
  >({});
  const [pickerForId, setPickerForId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [translateY, setTranslateY] = useState(0);
  const [holdingIndex, setHoldingIndex] = useState<number | null>(null);
  /**
   * 予定表の表示・保存アンカー開始。open 時に props から初期化。
   * 開始を動かすと分数・空きはそのまま全体がスライドする。
   */
  const [scheduleStartMs, setScheduleStartMs] = useState(() =>
    sessionStartedAt ?? startClockAtMs ?? Date.now()
  );
  /** 0本のとき手動終わり時刻用（分）。バーがあるときは derived に従う。 */
  const [emptySpanMinutes, setEmptySpanMinutes] = useState(0);
  const [startDraft, setStartDraft] = useState("");
  const [endDraft, setEndDraft] = useState("");

  const listRef = useRef<HTMLUListElement>(null);
  const rowsRef = useRef(rows);
  const dragRef = useRef<DragState | null>(null);
  const translateYRef = useRef(0);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressOriginRef = useRef<{
    index: number;
    clientX: number;
    clientY: number;
    pointerId: number;
    target: HTMLElement;
  } | null>(null);
  const moveRafRef = useRef<number | null>(null);
  const pendingMoveYRef = useRef<number | null>(null);
  /** 並べ替え後の pointerup→click で教科シートが誤開かないようにする */
  const suppressSubjectClickRef = useRef(false);

  rowsRef.current = rows;

  useEffect(() => {
    setMounted(true);
  }, []);

  /** 保存時の累積 fireAt 基準。開始時刻を手動変更したら scheduleStartMs を優先。 */
  const anchorStartedAt = scheduleStartMs;

  useEffect(() => {
    if (!open) return;
    const clockBase =
      sessionStartedAt ?? startClockAtMs ?? Date.now();
    setScheduleStartMs(clockBase);
    setEmptySpanMinutes(0);
    setStartDraft("");
    setEndDraft("");
    setRows(
      initialRows.length > 0
        ? refreshStudySplitRowsForDisplay(initialRows, clockBase)
        : []
    );
    setMinutesDraftById({});
    setPickerForId(null);
    setDrag(null);
    setTranslateY(0);
    setHoldingIndex(null);
    setEmptySaveBlocked(false);
  }, [open, initialRows, sessionStartedAt, startClockAtMs]);

  const dragging = drag != null;

  useEffect(() => {
    if (!dragging) return;

    const finishDrag = () => {
      if (moveRafRef.current != null) {
        window.cancelAnimationFrame(moveRafRef.current);
        moveRafRef.current = null;
      }
      pendingMoveYRef.current = null;
      // 入れ替え後の残りのずれ＝時間軸上の微調整（前の空きを増減。後続は累積で連動）
      const finished = dragRef.current;
      if (finished) {
        const delta = studySplitGapDeltaFromDragPx(translateYRef.current);
        if (delta !== 0) {
          const shifted = shiftStudySplitGap(
            rowsRef.current,
            finished.activeIndex,
            delta
          );
          if (shifted !== rowsRef.current) {
            rowsRef.current = shifted;
            setRows(shifted);
          }
        }
      }
      dragRef.current = null;
      translateYRef.current = 0;
      suppressSubjectClickRef.current = true;
      setDrag(null);
      setTranslateY(0);
      setHoldingIndex(null);
      emitTapFeedback("light");
    };

    const applyMove = (clientY: number) => {
      const current = dragRef.current;
      const listEl = listRef.current;
      if (!current || !listEl) return;

      const rowEls = Array.from(
        listEl.querySelectorAll<HTMLElement>("[data-split-row]")
      );
      if (rowEls.length === 0) return;

      const activeEl = rowEls[current.activeIndex];
      if (!activeEl) return;

      // Measure layout homes without the active transform (rail coordinates).
      const prevTransform = activeEl.style.transform;
      activeEl.style.transform = "none";
      const listTop = listEl.getBoundingClientRect().top;
      const homes = rowEls.map(
        (el) => el.getBoundingClientRect().top - listTop
      );
      const heights = rowEls.map((el) => el.getBoundingClientRect().height);
      const listH = Math.max(
        listEl.scrollHeight,
        listEl.getBoundingClientRect().height
      );
      activeEl.style.transform = prevTransform;

      let index = current.activeIndex;
      const home = homes[index] ?? current.homeOffsetTop;
      const h = heights[index] ?? current.rowHeight;

      // 指に 1:1 で追従（隣行との非重複クランプはしない＝引っかかり防止）
      let desiredTop = home + (clientY - current.pointerStartY);
      desiredTop = Math.max(0, Math.min(Math.max(0, listH - h), desiredTop));

      const prevHome = index > 0 ? homes[index - 1]! : null;
      const prevH = index > 0 ? heights[index - 1]! : null;
      const nextHome = index < homes.length - 1 ? homes[index + 1]! : null;
      const nextH = index < heights.length - 1 ? heights[index + 1]! : null;

      const center = desiredTop + h / 2;
      let pointerStartY = current.pointerStartY;
      let swapped = false;

      if (prevHome != null && prevH != null && center < prevHome + prevH / 2) {
        const nextRows = reorderStudySplitRows(rowsRef.current, index, index - 1);
        rowsRef.current = nextRows;
        setRows(nextRows);
        const newHome = prevHome;
        const newDelta = desiredTop - newHome;
        pointerStartY = clientY - newDelta;
        index -= 1;
        translateYRef.current = newDelta;
        setTranslateY(newDelta);
        swapped = true;
      } else if (
        nextHome != null &&
        nextH != null &&
        center > nextHome + nextH / 2
      ) {
        const nextRows = reorderStudySplitRows(rowsRef.current, index, index + 1);
        rowsRef.current = nextRows;
        setRows(nextRows);
        const newHome = nextHome + nextH - h;
        const newDelta = desiredTop - newHome;
        pointerStartY = clientY - newDelta;
        index += 1;
        translateYRef.current = newDelta;
        setTranslateY(newDelta);
        swapped = true;
      } else {
        const nextTranslate = desiredTop - home;
        translateYRef.current = nextTranslate;
        setTranslateY(nextTranslate);
      }

      const nextDrag: DragState = {
        activeIndex: index,
        pointerStartY,
        homeOffsetTop: swapped ? desiredTop - translateYRef.current : home,
        rowHeight: h,
        listHeight: listH,
      };
      dragRef.current = nextDrag;
      if (swapped || pointerStartY !== current.pointerStartY) {
        setDrag(nextDrag);
        setHoldingIndex(index);
      }
    };

    const handleMove = (event: PointerEvent) => {
      pendingMoveYRef.current = event.clientY;
      if (moveRafRef.current != null) return;
      moveRafRef.current = window.requestAnimationFrame(() => {
        moveRafRef.current = null;
        const y = pendingMoveYRef.current;
        if (y == null) return;
        applyMove(y);
      });
    };

    const handleUp = () => finishDrag();

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);

    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
      if (moveRafRef.current != null) {
        window.cancelAnimationFrame(moveRafRef.current);
        moveRafRef.current = null;
      }
    };
  }, [dragging]);

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current != null) {
        window.clearTimeout(longPressTimerRef.current);
      }
      if (moveRafRef.current != null) {
        window.cancelAnimationFrame(moveRafRef.current);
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

  const derivedEndMs =
    rows.length === 0
      ? scheduleStartMs + emptySpanMinutes * 60_000
      : studySplitDerivedEndMs(rows, scheduleStartMs);
  const startInputValue =
    startDraft !== ""
      ? startDraft
      : formatStudySplitTimeInput(scheduleStartMs);
  const endInputValue =
    endDraft !== "" ? endDraft : formatStudySplitTimeInput(derivedEndMs);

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

  const commitScheduleStart = (raw: string) => {
    const parsed = parseStudySplitTimeInput(raw, scheduleStartMs);
    setStartDraft("");
    if (parsed == null) return;
    // 開始を動かしても分数・空きはそのまま。全体の絶対時刻だけスライド。
    setScheduleStartMs(parsed);
  };

  const commitScheduleEnd = (raw: string) => {
    let parsed = parseStudySplitTimeInput(raw, scheduleStartMs);
    setEndDraft("");
    if (parsed == null) return;
    // 同じ暦日で終了 < 開始なら翌日扱い（深夜またぎ）。それでもダメなら開始にクランプ。
    if (parsed < scheduleStartMs) {
      parsed += 24 * 60 * 60_000;
    }
    if (parsed < scheduleStartMs) {
      parsed = scheduleStartMs;
    }
    if (rows.length === 0) {
      const span = Math.max(
        0,
        Math.round((parsed - scheduleStartMs) / 60_000)
      );
      setEmptySpanMinutes(span);
      return;
    }
    setRows((prev) => applyStudySplitEndToRows(prev, scheduleStartMs, parsed));
  };

  const minutesInputValue = (row: StudySplitRow) =>
    Object.prototype.hasOwnProperty.call(minutesDraftById, row.id)
      ? minutesDraftById[row.id]!
      : String(row.durationMinutes);

  const commitMinutesDraft = (row: StudySplitRow) => {
    if (!Object.prototype.hasOwnProperty.call(minutesDraftById, row.id)) {
      return row.durationMinutes;
    }
    const raw = minutesDraftById[row.id] ?? "";
    const next = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(next)) {
      return row.durationMinutes;
    }
    return clampStudySplitMinutes(next);
  };

  const flushMinutesDrafts = (source: StudySplitRow[]): StudySplitRow[] =>
    source.map((row) => {
      if (!Object.prototype.hasOwnProperty.call(minutesDraftById, row.id)) {
        return row;
      }
      return { ...row, durationMinutes: commitMinutesDraft(row) };
    });

  const addRow = (kind: StudySplitKind) => {
    if (rows.length >= STUDY_SPLIT_MAX_ROWS) return;
    emitTapFeedback("light");
    setEmptySaveBlocked(false);
    const seedMinutes =
      rows.length === 0 && emptySpanMinutes > 0
        ? emptySpanMinutes
        : defaultDurationForKind(kind);
    setEmptySpanMinutes(0);
    setRows((prev) => [
      ...prev,
      createDefaultStudySplitRow(seedMinutes, kind, anchorStartedAt),
    ]);
  };

  const removeRow = (id: string) => {
    emitTapFeedback("light");
    setRows((prev) => {
      const next = prev.filter((row) => row.id !== id);
      if (next.length === 0 && prev.length > 0) {
        setEmptySpanMinutes(studySplitTotalDurationMinutes(prev));
      }
      return next;
    });
    setMinutesDraftById((prev) => {
      if (!Object.prototype.hasOwnProperty.call(prev, id)) return prev;
      const { [id]: _removed, ...rest } = prev;
      return rest;
    });
    if (pickerForId === id) setPickerForId(null);
  };

  const clearLongPress = () => {
    if (longPressTimerRef.current != null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
    if (!dragRef.current) setHoldingIndex(null);
  };

  const beginDrag = (
    index: number,
    clientY: number,
    target: HTMLElement,
    pointerId: number
  ) => {
    const row = target.closest<HTMLElement>("[data-split-row]");
    if (!row || !listRef.current) return;

    suppressSubjectClickRef.current = true;
    emitTapFeedback("study");
    const listEl = listRef.current;
    const nextDrag: DragState = {
      activeIndex: index,
      pointerStartY: clientY,
      homeOffsetTop: row.offsetTop,
      rowHeight: row.offsetHeight,
      listHeight: Math.max(listEl.scrollHeight, listEl.clientHeight),
    };
    dragRef.current = nextDrag;
    translateYRef.current = 0;
    setDrag(nextDrag);
    setTranslateY(0);
    setHoldingIndex(index);

    try {
      target.setPointerCapture(pointerId);
    } catch {
      /* noop */
    }
  };

  /**
   * 分数入力・削除だけドラッグ開始しない。
   * 教科ボタンは休憩バッジ同様バー本体としてドラッグ可能（短タップで教科選択）。
   */
  const isBarControlTarget = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return false;
    return Boolean(
      target.closest("input, textarea, select, .study-split-modal__remove")
    );
  };

  const onBarPointerDown = (
    index: number,
    event: React.PointerEvent<HTMLDivElement>
  ) => {
    if (drag || pickerForId) return;
    if (isBarControlTarget(event.target)) return;
    if (event.button != null && event.button !== 0) return;

    event.preventDefault();
    suppressSubjectClickRef.current = false;
    clearLongPress();
    const target = event.currentTarget;
    setHoldingIndex(index);
    longPressOriginRef.current = {
      index,
      clientX: event.clientX,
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

  const onBarPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const origin = longPressOriginRef.current;
    if (!origin || drag) return;
    const dx = Math.abs(event.clientX - origin.clientX);
    const dy = Math.abs(event.clientY - origin.clientY);
    // 横ブレだけ即解除。上下の小さな動きは武装を維持してすぐ追従へ
    if (dx > STUDY_SPLIT_LONG_PRESS_MOVE_PX) {
      clearLongPress();
      return;
    }
    if (dy > 10) {
      // 上下に少し動いたら待ちを切り上げてすぐ追従（スムーズ優先）
      if (longPressTimerRef.current != null) {
        window.clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
      beginDrag(origin.index, event.clientY, origin.target, origin.pointerId);
      longPressOriginRef.current = null;
    }
  };

  const onBarPointerUp = () => {
    if (!drag) clearLongPress();
  };

  const handleSave = async () => {
    if (saving) return;
    const committed = flushMinutesDrafts(rows);
    setRows(committed);
    setMinutesDraftById({});
    const cleaned = sanitizeStudySplitRows(committed, anchorStartedAt);
    if (cleaned.length === 0) {
      if (requireNonEmptySave) {
        emitTapFeedback("light");
        setEmptySaveBlocked(true);
        return;
      }
      setSaving(true);
      emitTapFeedback("study");
      try {
        clearStudySplitState();
        const { cancelStudySplitLocalNotifications } = await import(
          "@/lib/studySplit/notifications"
        );
        await cancelStudySplitLocalNotifications();
        onSaved([]);
        onClose();
      } finally {
        setSaving(false);
      }
      return;
    }
    setEmptySaveBlocked(false);
    setSaving(true);
    emitTapFeedback("study");
    try {
      saveStudySplitState({
        userId,
        sessionStartedAt,
        rows: cleaned,
        updatedAt: Date.now(),
      });
      // 勉強中のみローカル通知。ホームからのプラン保存では張らない
      if (sessionStartedAt != null) {
        await syncStudySplitLocalNotifications({
          rows: cleaned,
          sessionStartedAt,
          resolveSubject: (row) => labelFor(row, ""),
          copy: buildStudySplitNotifyCopy(t),
        });
      } else {
        const { cancelStudySplitLocalNotifications } = await import(
          "@/lib/studySplit/notifications"
        );
        await cancelStudySplitLocalNotifications();
      }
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
        className={`study-split-modal-backdrop ${backdropAnim}`}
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
            <p className="study-split-modal__subtitle">
              {t("studySplit.subtitle")}
            </p>
          </header>

          <div
            className="study-split-modal__timeline"
            style={{
              ["--split-count" as string]: String(Math.max(1, rows.length)),
            }}
          >
            <div className="study-split-modal__rail" aria-hidden />
            <label className="study-split-modal__rail-clock study-split-modal__rail-clock--start">
              <span className="study-split-modal__rail-clock-label">
                {t("studySplit.startTimeLabel")}
              </span>
              <input
                type="time"
                className="study-split-modal__rail-clock-input tabular-nums"
                value={startInputValue}
                disabled={Boolean(drag)}
                aria-label={t("studySplit.startTimeAria")}
                onChange={(e) => setStartDraft(e.target.value)}
                onBlur={(e) => commitScheduleStart(e.target.value)}
              />
            </label>

            {rows.length === 0 ? (
              <p className="study-split-modal__empty">
                {emptySaveBlocked
                  ? t("studySplit.emptyRequired")
                  : t("studySplit.emptyHint")}
              </p>
            ) : (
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
                  const isHolding =
                    holdingIndex === index && !isDragging;
                  const gapMinutes = studySplitGapOf(row);
                  const gapPx = gapMinutes * STUDY_SPLIT_GAP_PX_PER_MINUTE;
                  const shiftPreview = isDragging
                    ? (() => {
                        const raw = studySplitGapDeltaFromDragPx(translateY);
                        const applied = shiftStudySplitGap(rows, index, raw);
                        return studySplitGapOf(applied[index]!) - gapMinutes;
                      })()
                    : 0;
                  return (
                    <li
                      key={row.id}
                      data-split-row
                      data-split-index={index}
                      className={`study-split-modal__row${
                        isBreak ? " study-split-modal__row--break" : ""
                      }${isHolding ? " study-split-modal__row--holding" : ""}${
                        isDragging ? " study-split-modal__row--dragging" : ""
                      }${
                        drag && !isDragging
                          ? " study-split-modal__row--dimmed"
                          : ""
                      }`}
                      style={{
                        ...(gapPx > 0 ? { marginTop: `${gapPx}px` } : null),
                        ...(isDragging
                          ? {
                              transform: `translateY(${translateY}px)`,
                              zIndex: 20,
                            }
                          : null),
                      }}
                    >
                      {gapMinutes > 0 ? (
                        <span
                          className="study-split-modal__gap-mark"
                          style={{ height: `${gapPx}px` }}
                          aria-hidden
                        >
                          <span className="study-split-modal__gap-label">
                            {t("studySplit.gapLabel", { n: gapMinutes })}
                          </span>
                        </span>
                      ) : null}
                      {shiftPreview !== 0 ? (
                        <span className="study-split-modal__shift-chip" aria-hidden>
                          {shiftPreview > 0
                            ? t("studySplit.gapShiftLater", { n: shiftPreview })
                            : t("studySplit.gapShiftEarlier", {
                                n: -shiftPreview,
                              })}
                        </span>
                      ) : null}
                      <div className="study-split-modal__row-body">
                        <div
                          className={`study-split-modal__bar${
                            isHolding || isDragging
                              ? " study-split-modal__bar--grabbing"
                              : ""
                          }`}
                          aria-label={t("studySplit.reorderAria", {
                            n: index + 1,
                          })}
                          onPointerDown={(e) => onBarPointerDown(index, e)}
                          onPointerMove={onBarPointerMove}
                          onPointerUp={onBarPointerUp}
                          onPointerCancel={onBarPointerUp}
                        >
                          <label className="study-split-modal__minutes">
                            <input
                              type="number"
                              inputMode="numeric"
                              min={STUDY_SPLIT_MIN_MINUTES}
                              max={STUDY_SPLIT_MAX_MINUTES}
                              value={minutesInputValue(row)}
                              disabled={Boolean(drag)}
                              aria-label={t("studySplit.minutesAria", {
                                n: index + 1,
                              })}
                              onChange={(e) => {
                                const raw = e.target.value;
                                setMinutesDraftById((prev) => ({
                                  ...prev,
                                  [row.id]: raw,
                                }));
                              }}
                              onBlur={() => {
                                if (
                                  !Object.prototype.hasOwnProperty.call(
                                    minutesDraftById,
                                    row.id
                                  )
                                ) {
                                  return;
                                }
                                const minutes = commitMinutesDraft(row);
                                updateRow(row.id, {
                                  durationMinutes: minutes,
                                });
                                setMinutesDraftById((prev) => {
                                  const { [row.id]: _removed, ...rest } = prev;
                                  return rest;
                                });
                              }}
                            />
                            <span className="study-split-modal__minutes-suffix">
                              {t("studySplit.durationSuffix")}
                            </span>
                          </label>

                          <span
                            className="study-split-modal__bar-divider"
                            aria-hidden
                          />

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
                              className={`study-split-modal__subject-btn touch-effect-none${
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
                                if (suppressSubjectClickRef.current) {
                                  suppressSubjectClickRef.current = false;
                                  return;
                                }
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
            )}

            <label className="study-split-modal__rail-clock study-split-modal__rail-clock--end">
              <span className="study-split-modal__rail-clock-label">
                {t("studySplit.endTimeLabel")}
              </span>
              <input
                type="time"
                className="study-split-modal__rail-clock-input tabular-nums"
                value={endInputValue}
                disabled={Boolean(drag)}
                aria-label={t("studySplit.endTimeAria")}
                onChange={(e) => setEndDraft(e.target.value)}
                onBlur={(e) => commitScheduleEnd(e.target.value)}
              />
            </label>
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
                disabled={
                  saving ||
                  Boolean(drag) ||
                  (requireNonEmptySave && rows.length === 0)
                }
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
