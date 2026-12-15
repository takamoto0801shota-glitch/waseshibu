"use client";

import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import { useLocale, useTranslation } from "@/components/LocaleProvider";
import { translateSubject } from "@/lib/i18n/catalog";
import {
  getCatalogSubjects,
  subjectCatalogId,
  type CanonicalSubjectId,
} from "@/lib/subjectCatalog";
import { SubjectConfig } from "@/lib/types";

interface SubjectSelectorProps {
  subjects: SubjectConfig[];
  onChange: (subjects: SubjectConfig[]) => void;
}

export function SubjectSelector({ subjects, onChange }: SubjectSelectorProps) {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const catalog = getCatalogSubjects();
  const selectedIds = new Set(subjects.map((s) => s.name));

  const toggle = (subjectId: CanonicalSubjectId) => {
    if (selectedIds.has(subjectId)) {
      onChange(subjects.filter((s) => s.name !== subjectId));
    } else {
      onChange([
        ...subjects,
        {
          id: subjectCatalogId(subjectId),
          name: subjectId,
          units: [],
          strength: "normal",
        },
      ]);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {catalog.map((subjectId) => {
          const active = selectedIds.has(subjectId);
          return (
            <button
              key={subjectId}
              type="button"
              onClick={() => {
                emitTapFeedback("light");
                toggle(subjectId);
              }}
              className={`v4-btn-tap v4-subject-chip ${
                active ? "v4-subject-chip-active" : ""
              }`}
            >
              {translateSubject(subjectId, locale)}
            </button>
          );
        })}
      </div>

      <p className="text-xs text-muted text-center">
        {t("common.subjectsSelected", { n: subjects.length })}
      </p>
    </div>
  );
}
