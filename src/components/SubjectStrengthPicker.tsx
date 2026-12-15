"use client";

import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import { useLocale, useTranslation } from "@/components/LocaleProvider";
import { translateSubject } from "@/lib/i18n/catalog";
import { SubjectConfig } from "@/lib/types";

interface SubjectStrengthPickerProps {
  subjects: SubjectConfig[];
  onChange: (subjects: SubjectConfig[]) => void;
}

function cycleStrength(
  current: SubjectConfig["strength"]
): SubjectConfig["strength"] {
  if (current === "normal") return "strong";
  if (current === "strong") return "weak";
  return "normal";
}

function strengthClass(strength: SubjectConfig["strength"]): string {
  if (strength === "strong") return "v4-subject-chip v4-strength-chip-strong";
  if (strength === "weak") return "v4-subject-chip v4-strength-chip-weak";
  return "v4-subject-chip";
}

export function SubjectStrengthPicker({
  subjects,
  onChange,
}: SubjectStrengthPickerProps) {
  const { t } = useTranslation();
  const { locale } = useLocale();

  const toggle = (id: string) => {
    emitTapFeedback("light");
    onChange(
      subjects.map((subject) =>
        subject.id === id
          ? { ...subject, strength: cycleStrength(subject.strength) }
          : subject
      )
    );
  };

  if (subjects.length === 0) {
    return (
      <p className="text-sm text-muted text-center py-6">
        {t("common.chooseSubjectsFirst")}
      </p>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      {subjects.map((subject) => (
        <button
          key={subject.id}
          type="button"
          onClick={() => toggle(subject.id)}
          className={`v4-btn-tap ${strengthClass(subject.strength)}`}
        >
          {translateSubject(subject.name, locale)}
        </button>
      ))}
    </div>
  );
}
