"use client";

import { useAppRouter } from "@/hooks/useAppRouter";
import { useState } from "react";
import { TodaySubjectSheet } from "@/components/TodaySubjectSheet";
import { useTranslation } from "@/components/LocaleProvider";
import { isAverseTension } from "@/lib/todaySubjects";
import { StudyTension, UserProfile } from "@/lib/types";
import { useAppStore } from "@/store/useAppStore";

interface SessionTopActionsProps {
  profile: UserProfile;
  todaySubjectIds: string[];
  todayStudyTension: StudyTension | null;
}

/** セッション右上: プラン・科目選択 */
export function SessionTopActions({
  profile,
  todaySubjectIds,
  todayStudyTension,
}: SessionTopActionsProps) {
  const router = useAppRouter();
  const { t } = useTranslation();
  const setTodaySubjectIds = useAppStore((s) => s.setTodaySubjectIds);
  const setSubjectsDeferred = useAppStore((s) => s.setSubjectsDeferred);
  const subjectsDeferred = useAppStore((s) => s.subjectsDeferred);
  const [subjectSheetOpen, setSubjectSheetOpen] = useState(false);

  const showAverseExtras = isAverseTension(todayStudyTension);
  const showSubjectPicker = showAverseExtras && todaySubjectIds.length === 0;

  return (
    <>
      <div className="absolute top-[max(0.75rem,env(safe-area-inset-top))] right-5 z-10 flex w-[11.5rem] flex-col items-stretch gap-2">
        <button
          type="button"
          onClick={() => router.push("/menu")}
          className="sketch-btn border-reward text-reward text-xs font-semibold px-3 py-1.5 w-full"
        >
          {t("session.viewPlan")}
        </button>

        {showSubjectPicker && (
          <button
            type="button"
            onClick={() => setSubjectSheetOpen(true)}
            className="sketch-btn text-xs font-semibold px-3 py-1.5 w-full truncate"
          >
            {t("session.todaySubjects")}
          </button>
        )}
      </div>

      {showAverseExtras && (
        <TodaySubjectSheet
          open={subjectSheetOpen}
          subjects={profile.subjects}
          selectedIds={todaySubjectIds}
          onChange={setTodaySubjectIds}
          onDecideLater={setSubjectsDeferred}
          onClose={() => setSubjectSheetOpen(false)}
          allowDecideLater
          subjectsDeferred={subjectsDeferred}
        />
      )}
    </>
  );
}
