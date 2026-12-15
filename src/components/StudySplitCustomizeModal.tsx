"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AfterTaskSubjectSheet } from "@/components/AfterTasksEditor";
import { useLocale, useTranslation } from "@/components/LocaleProvider";
import { useSheetPresence } from "@/hooks/useSheetPresence";
import { isAfterTaskOtherSubjectId } from "@/lib/breakAfterTasks";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import { translateSubject } from "@/lib/i18n/catalog";
import {
  STUDY_SPLIT_DEFAULT_MINUTES,
  STUDY_SPLIT_MAX_MINUTES,
  STUDY_SPLIT_MAX_ROWS,
  STUDY_SPLIT_MIN_MINUTES,
} from "@/lib/studySplit/constants";
import {
  clampStudySplitMinutes,
  createDefaultStudySplitRow,
  createStudySplitId,
  fireAtFromMinutes,
  refreshStudySplitRowsForDisplay,
  resolveStudySplitSubjectLabel,
  sanitizeStudySplitRows,
} from "@/lib/studySplit/model";
import { syncStudySplitLocalNotifications } from "@/lib/studySplit/notifications";
import {
  clearStudySplitState,
  saveStudySplitState,
} from "@/lib/studySplit/storage";
import type { StudySplitRow } from "@/lib/studySplit/types";

type SubjectOption = { id: string; name: string };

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

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const now = Date.now();
    const next =
      initialRows.length > 0
        ? refreshStudySplitRowsForDisplay(initialRows, now)
        : [createDefaultStudySplitRow(STUDY_SPLIT_DEFAULT_MINUTES, now)];
    setRows(
      next.length > 0
        ? next
        : [createDefaultStudySplitRow(STUDY_SPLIT_DEFAULT_MINUTES, now)]
    );
    setPickerForId(null);
  }, [open, initialRows]);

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

  const addRow = () => {
    if (rows.length >= STUDY_SPLIT_MAX_ROWS) return;
    emitTapFeedback("light");
    const last = rows[rows.length - 1];
    const nextMinutes = clampStudySplitMinutes(
      (last?.minutesFromNow ?? STUDY_SPLIT_DEFAULT_MINUTES) + 20
    );
    const now = Date.now();
    setRows((prev) => [
      ...prev,
      {
        id: createStudySplitId(),
        minutesFromNow: nextMinutes,
        fireAtMs: fireAtFromMinutes(nextMinutes, now),
        subjectId: null,
        customSubject: "",
      },
    ]);
  };

  const removeRow = (id: string) => {
    emitTapFeedback("light");
    setRows((prev) => {
      if (prev.length <= 1) {
        return [createDefaultStudySplitRow(STUDY_SPLIT_DEFAULT_MINUTES)];
      }
      return prev.filter((row) => row.id !== id);
    });
    if (pickerForId === id) setPickerForId(null);
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    emitTapFeedback("study");
    try {
      const cleaned = sanitizeStudySplitRows(rows);
      saveStudySplitState({
        userId,
        sessionStartedAt,
        rows: cleaned,
        updatedAt: Date.now(),
      });
      await syncStudySplitLocalNotifications({
        rows: cleaned,
        resolveSubject: (row) => labelFor(row, ""),
        copy: {
          title: t("studySplit.notifyTitle"),
          bodyForSubject: (subject) =>
            t("studySplit.notifyBodySubject", { subject }),
          bodyGeneric: t("studySplit.notifyBodyGeneric"),
          untitledSubject: t("studySplit.subjectPlaceholder"),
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
        onClick={exiting || pickerForId ? undefined : onClose}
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
            <p className="study-split-modal__hint">{t("studySplit.hint")}</p>
          </header>

          <div
            className="study-split-modal__timeline"
            style={{
              ["--split-count" as string]: String(Math.max(1, rows.length)),
            }}
          >
            <ul className="study-split-modal__rows">
              {rows.map((row, index) => {
                const subjectLabel = labelFor(
                  row,
                  t("studySplit.pickSubject")
                );
                const hasSubject = Boolean(
                  row.subjectId || row.customSubject.trim()
                );
                return (
                  <li key={row.id} className="study-split-modal__row">
                    <span className="study-split-modal__node" aria-hidden />
                    <div className="study-split-modal__row-body">
                      <div className="study-split-modal__row-main">
                        <label className="study-split-modal__minutes">
                          <span className="study-split-modal__minutes-prefix">
                            {t("studySplit.afterPrefix")}
                          </span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={STUDY_SPLIT_MIN_MINUTES}
                            max={STUDY_SPLIT_MAX_MINUTES}
                            value={row.minutesFromNow}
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
                                minutesFromNow: minutes,
                                fireAtMs: fireAtFromMinutes(minutes),
                              });
                            }}
                          />
                          <span className="study-split-modal__minutes-suffix">
                            {t("studySplit.afterSuffix")}
                          </span>
                        </label>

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
                          onClick={() => {
                            emitTapFeedback("study");
                            setPickerForId(row.id);
                          }}
                        >
                          <span className="study-split-modal__subject-label">
                            {subjectLabel}
                          </span>
                        </button>

                        <button
                          type="button"
                          className="study-split-modal__remove"
                          aria-label={t("studySplit.removeRow")}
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
            <button
              type="button"
              className="study-split-modal__add"
              disabled={rows.length >= STUDY_SPLIT_MAX_ROWS}
              onClick={addRow}
            >
              {t("studySplit.addRow")}
            </button>
            <div className="study-split-modal__actions">
              <button
                type="button"
                className="study-split-modal__clear"
                onClick={() => void handleClear()}
              >
                {t("studySplit.clear")}
              </button>
              <button
                type="button"
                className="study-split-modal__save v4-btn-tap"
                disabled={saving}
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
