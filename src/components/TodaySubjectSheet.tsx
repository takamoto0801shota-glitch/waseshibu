"use client";

import { SubjectConfig } from "@/lib/types";
import { useLocale, useTranslation } from "@/components/LocaleProvider";
import { useSheetPresence } from "@/hooks/useSheetPresence";
import { translateSubject } from "@/lib/i18n/catalog";
import { getI18nLocale, translate } from "@/lib/i18n";

interface TodaySubjectSheetProps {
  open: boolean;
  subjects: SubjectConfig[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  onClose: () => void;
  /** 嫌系テンション: 「全選択」の代わりに「あとから決める」を常時表示 */
  allowDecideLater?: boolean;
  /** 「あとから決める」が明示的に選ばれている */
  subjectsDeferred?: boolean;
  onDecideLater?: () => void;
}

export function TodaySubjectSheet({
  open,
  subjects,
  selectedIds,
  onChange,
  onClose,
  allowDecideLater = false,
  subjectsDeferred = false,
  onDecideLater,
}: TodaySubjectSheetProps) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const { present, exiting } = useSheetPresence(open);

  const selectedSet = new Set(selectedIds);
  const allSelected = subjects.every((s) => selectedSet.has(s.id));

  const toggle = (id: string) => {
    if (selectedSet.has(id)) {
      if (selectedIds.length <= 1) return;
      onChange(selectedIds.filter((sid) => sid !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  const selectAll = () => {
    onChange(subjects.map((s) => s.id));
  };

  if (!present) return null;

  const panelAnim = exiting ? "v4-sheet-panel--out" : "v4-sheet-panel--in";
  const backdropAnim = exiting
    ? "v4-sheet-backdrop v4-sheet-backdrop--out"
    : "v4-sheet-backdrop";

  return (
    <>
      <div
        className={`fixed inset-0 z-[60] bg-black/30 ${backdropAnim}`}
        onClick={exiting ? undefined : onClose}
      />
      <div
        className={`fixed inset-x-0 bottom-0 z-[70] mx-auto flex max-h-[min(88dvh,100%)] w-full max-w-md flex-col rounded-t-2xl bg-card sketch-border ${panelAnim}`}
      >
        <div className="overflow-y-auto px-5 pt-5 pb-3">
          <h2 className="text-lg font-bold mb-1">{t("subjectSheet.title")}</h2>
          <p className="text-xs text-muted mb-4">
            {allowDecideLater
              ? t("subjectSheet.hintDeferred")
              : t("subjectSheet.hintDefault")}
          </p>

          <div className="flex flex-wrap gap-2 mb-4">
            {subjects.map((s) => {
              const active = selectedSet.has(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => toggle(s.id)}
                  className={`px-3 py-2 text-sm rounded-lg border transition-colors ${
                    active
                      ? "border-primary bg-primary/10 text-primary font-bold"
                      : "border-border bg-bg text-muted"
                  }`}
                >
                  {translateSubject(s.name, locale)}
                </button>
              );
            })}
          </div>

          <div className="flex gap-2">
            {allowDecideLater ? (
              <button
                type="button"
                onClick={onDecideLater}
                aria-pressed={subjectsDeferred}
                className={`sketch-btn flex-1 py-2 text-xs ${
                  subjectsDeferred
                    ? "border-primary bg-primary/10 text-primary font-bold"
                    : ""
                }`}
              >
                {t("common.decideLater")}
              </button>
            ) : (
              <button
                type="button"
                onClick={selectAll}
                disabled={allSelected}
                className="sketch-btn flex-1 py-2 text-xs disabled:opacity-40"
              >
                {t("common.selectAll")}
              </button>
            )}
            <p className="flex-1 text-xs text-muted flex items-center justify-end">
              {subjectsDeferred
                ? t("common.decideLater")
                : t("common.subjectsCount", {
                    n: selectedIds.length,
                    m: subjects.length,
                  })}
            </p>
          </div>
        </div>

        <div className="shrink-0 border-t border-border bg-card px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onClose}
            className="sketch-btn sketch-btn-primary w-full py-3"
          >
            {t("common.done")}
          </button>
        </div>
      </div>
    </>
  );
}

export function formatTodaySubjectsSummary(
  subjects: SubjectConfig[],
  selectedIds: string[],
  subjectsDeferred = false
): string {
  const locale = getI18nLocale();
  if (subjects.length === 0) {
    return translate("common.noSubjectsRegistered", undefined, locale);
  }
  if (subjectsDeferred) {
    return translate("common.decideLater", undefined, locale);
  }
  if (selectedIds.length === 0) {
    return translate("common.tapToChoose", undefined, locale);
  }
  if (selectedIds.length === subjects.length) {
    return translate("common.allSubjects", { n: subjects.length }, locale);
  }
  const names = subjects
    .filter((s) => selectedIds.includes(s.id))
    .map((s) => translateSubject(s.name, locale));
  if (names.length <= 3) {
    return names.join(locale === "ja" ? "・" : " · ");
  }
  return translate(
    "common.subjectsMore",
    {
      names: names.slice(0, 2).join(locale === "ja" ? "・" : " · "),
      n: names.length - 2,
    },
    locale
  );
}
