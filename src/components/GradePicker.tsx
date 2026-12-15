"use client";

import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import { useLocale } from "@/components/LocaleProvider";
import { translateGrade } from "@/lib/i18n/catalog";
import { GRADE_OPTIONS } from "@/lib/grades";

interface GradePickerProps {
  value: string;
  onChange: (grade: string) => void;
}

export function GradePicker({ value, onChange }: GradePickerProps) {
  const { locale } = useLocale();

  return (
    <div className="grid grid-cols-2 gap-3">
      {GRADE_OPTIONS.map((grade) => {
        const selected = value === grade;
        return (
          <button
            key={grade}
            type="button"
            onClick={() => {
              emitTapFeedback("light");
              onChange(grade);
            }}
            className={`v4-btn-tap v4-grade-btn ${
              selected ? "v4-grade-btn-active" : ""
            }`}
          >
            {translateGrade(grade, locale)}
          </button>
        );
      })}
    </div>
  );
}
