import type { StudySplitEndNotifyCopy } from "./endNotify";

type Translate = (
  key: string,
  params?: Record<string, string | number>
) => string;

/** i18n → Local Notify 文面（Push には使わない） */
export function buildStudySplitNotifyCopy(t: Translate): StudySplitEndNotifyCopy {
  return {
    studyEndedTitle: (n, subject) =>
      t("studySplit.studyEndedTitle", { n, subject }),
    studyEndedTitleGeneric: (n) =>
      t("studySplit.studyEndedTitleGeneric", { n }),
    studyEndedBodyWithBreak: (n) =>
      t("studySplit.studyEndedBodyWithBreak", { n }),
    studyEndedBodyNoBreak: t("studySplit.studyEndedBodyNoBreak"),
    breakEndedTitle: (n) => t("studySplit.breakEndedTitle", { n }),
    breakEndedBodyWithStudy: (subject, n) =>
      t("studySplit.breakEndedBodyWithStudy", { subject, n }),
    breakEndedBodyStudyGeneric: (n) =>
      t("studySplit.breakEndedBodyStudyGeneric", { n }),
    breakEndedBodyNoNext: t("studySplit.breakEndedBodyNoNext"),
  };
}
