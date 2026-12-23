"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale, useTranslation } from "@/components/LocaleProvider";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import { useSheetPresence } from "@/hooks/useSheetPresence";
import {
  AFTER_TASK_OTHER_SUBJECT_ID,
  BREAK_AFTER_TASKS_TEXT_MAX,
  isAfterTaskOtherSubjectId,
  type AfterTaskRow,
} from "@/lib/breakAfterTasks";
import { translateSubject } from "@/lib/i18n/catalog";
import { useAppStore } from "@/store/useAppStore";

export interface AfterTaskSubjectSheetProps {
  open: boolean;
  subjects: { id: string; name: string }[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onClear: () => void;
  onClose: () => void;
  /**
   * 勉強区切りモーダルなど、通常シートより前面に重ねるとき true。
   * z-index のみ変え、見た目・カタログは同一。
   */
  elevated?: boolean;
}

/** 勉強内容／休憩予定と共通の教科選択シート */
export function AfterTaskSubjectSheet({
  open,
  subjects,
  selectedId,
  onSelect,
  onClear,
  onClose,
  elevated = false,
}: AfterTaskSubjectSheetProps) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const [mounted, setMounted] = useState(false);
  const { present, exiting } = useSheetPresence(open);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!present || !mounted) return null;

  const otherActive = isAfterTaskOtherSubjectId(selectedId);
  const panelAnim = exiting ? "v4-sheet-panel--out" : "v4-sheet-panel--in";
  const backdropAnim = exiting
    ? "v4-sheet-backdrop v4-sheet-backdrop--out"
    : "v4-sheet-backdrop";
  const backdropZ = elevated ? "z-[100]" : "z-[60]";
  const panelZ = elevated ? "z-[110]" : "z-[70]";

  const sheet = (
    <>
      <div
        className={`fixed inset-0 ${backdropZ} bg-black/30 ${backdropAnim}`}
        onClick={exiting ? undefined : onClose}
      />
      <div
        className={`fixed inset-x-0 bottom-0 ${panelZ} mx-auto flex max-h-[min(88dvh,100%)] w-full max-w-md flex-col rounded-t-3xl bg-card/[0.98] backdrop-blur-md shadow-[0_-8px_40px_rgba(255,140,60,0.15)] border-t-2 border-reward/20 ${panelAnim}`}
        role="dialog"
        aria-modal="true"
        aria-label={t("break.afterTasksPickTitle")}
      >
        <div className="overflow-y-auto px-5 pt-5 pb-3">
          <div className="relative mb-1 pr-16">
            <h2 className="text-lg font-bold">
              <span className="v4-title-gradient">
                {t("break.afterTasksPickTitle")}
              </span>
            </h2>
            <button
              type="button"
              onClick={() => {
                emitTapFeedback("reward");
                onClear();
                onClose();
              }}
              className="absolute right-0 top-0 text-sm font-medium text-muted hover:text-main transition-colors"
            >
              {t("break.afterTasksClear")}
            </button>
          </div>
          <p className="text-xs text-muted mb-4">
            {subjects.length === 0
              ? t("break.afterTasksPickDescOtherOnly")
              : t("break.afterTasksPickDesc")}
          </p>

          <div className="flex flex-wrap gap-2 mb-2">
            {subjects.map((s) => {
              const active = selectedId === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    emitTapFeedback("reward");
                    onSelect(s.id);
                    onClose();
                  }}
                  aria-pressed={active}
                  className={`v4-btn-tap v4-subject-chip ${
                    active ? "v4-subject-chip-active" : ""
                  }`}
                >
                  {translateSubject(s.name, locale)}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => {
                emitTapFeedback("reward");
                onSelect(AFTER_TASK_OTHER_SUBJECT_ID);
                onClose();
              }}
              aria-pressed={otherActive}
              className={`v4-btn-tap v4-subject-chip ${
                otherActive ? "v4-subject-chip-active" : ""
              }`}
            >
              {t("break.afterTasksOther")}
            </button>
          </div>
        </div>

        <div className="shrink-0 border-t border-border px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onClose}
            className="sketch-btn w-full py-3"
          >
            {t("common.done")}
          </button>
        </div>
      </div>
    </>
  );

  return createPortal(sheet, document.body);
}

interface AfterTasksEditorProps {
  rows: AfterTaskRow[];
  onRowsChange: (rows: AfterTaskRow[]) => void;
  titleKey?: "break.afterTasksTitle" | "studyPickup.tasksTitle";
  className?: string;
  variant?: "reward" | "study";
}

/** 科目＋やること × 3（休憩予定・お迎え勉強内容で共通） */
export function AfterTasksEditor({
  rows,
  onRowsChange,
  titleKey = "break.afterTasksTitle",
  className = "",
  variant = "reward",
}: AfterTasksEditorProps) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const subjects = useAppStore((s) => s.profile.subjects);
  const subjectsEmpty = subjects.length === 0;
  const [sheetRow, setSheetRow] = useState<number | null>(null);

  const updateRow = (index: number, patch: Partial<AfterTaskRow>) => {
    onRowsChange(
      rows.map((row, i) => (i === index ? { ...row, ...patch } : row))
    );
  };

  const subjectById = (id: string | null) =>
    id ? subjects.find((s) => s.id === id) ?? null : null;

  const subjectLabel = (id: string | null) => {
    if (!id) return "";
    if (isAfterTaskOtherSubjectId(id)) return t("break.afterTasksOther");
    const subject = subjectById(id);
    return subject ? translateSubject(subject.name, locale) : "";
  };

  const cardClass =
    variant === "study"
      ? "v4-hero-card v4-hero-card--study shrink-0"
      : "break-after-tasks v4-hero-card v4-hero-card--reward v4-hero-card--pulse shrink-0";
  const titleClass =
    variant === "study"
      ? "text-sm font-bold v4-timer-gradient leading-tight"
      : "text-sm font-bold v4-timer-gradient-reward leading-tight";

  return (
    <section
      className={`${cardClass}${className ? ` ${className}` : ""}`}
      aria-label={t(titleKey)}
    >
      <div className="break-after-tasks__head-row">
        <div className="break-after-tasks__tab">
          <p className={titleClass}>{t(titleKey)}</p>
        </div>
      </div>

      <div className="break-after-tasks__rows">
        {rows.map((row, index) => {
          const label = subjectLabel(row.subjectId);
          const hasSubject = Boolean(row.subjectId);
          const emptyText = !row.text.trim();
          const missingSubject = Boolean(
            !subjectsEmpty && row.text.trim() && !row.subjectId
          );
          const missingText = Boolean(row.subjectId && emptyText);

          return (
            <div key={index} className="break-after-tasks__row">
              <button
                type="button"
                className={`break-after-tasks__subject${
                  hasSubject ? " break-after-tasks__subject--selected" : ""
                }${missingSubject ? " break-after-tasks__subject--invalid" : ""}`}
                aria-label={t("break.afterTasksSubjectAria", { n: index + 1 })}
                title={
                  missingSubject
                    ? t("break.afterTasksNeedSubject")
                    : hasSubject
                      ? label
                      : undefined
                }
                onClick={() => {
                  emitTapFeedback(variant === "study" ? "study" : "reward");
                  setSheetRow(index);
                }}
              >
                {label || null}
              </button>

              <div
                className={`break-after-tasks__text-wrap${
                  missingText ? " break-after-tasks__text-wrap--invalid" : ""
                }`}
              >
                {emptyText ? (
                  <span className="break-after-tasks__placeholder" aria-hidden>
                    {t(
                      (
                        [
                          "break.afterTasksPlaceholderLine1",
                          "break.afterTasksPlaceholderLine2",
                          "break.afterTasksPlaceholderLine3",
                        ] as const
                      )[index] ?? "break.afterTasksPlaceholderLine1"
                    )}
                  </span>
                ) : null}
                <input
                  type="text"
                  value={row.text}
                  maxLength={BREAK_AFTER_TASKS_TEXT_MAX}
                  onChange={(e) =>
                    updateRow(index, {
                      text: e.target.value.slice(0, BREAK_AFTER_TASKS_TEXT_MAX),
                    })
                  }
                  className="break-after-tasks__text"
                  aria-label={t("break.afterTasksTextAria", { n: index + 1 })}
                  aria-invalid={missingText || undefined}
                  title={
                    missingText ? t("break.afterTasksNeedText") : undefined
                  }
                />
              </div>
            </div>
          );
        })}
      </div>

      <AfterTaskSubjectSheet
        open={sheetRow != null}
        subjects={subjects}
        selectedId={sheetRow != null ? rows[sheetRow]?.subjectId ?? null : null}
        onSelect={(id) => {
          if (sheetRow == null) return;
          updateRow(sheetRow, { subjectId: id });
        }}
        onClear={() => {
          if (sheetRow == null) return;
          updateRow(sheetRow, { subjectId: null });
        }}
        onClose={() => setSheetRow(null)}
      />
    </section>
  );
}
