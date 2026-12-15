import { StudyTension } from "./studyTension";
import { ScheduleBlock, SubjectConfig } from "./types";

export const UNDECIDED_SUBJECT_ID = "undecided-subject";
export const UNDECIDED_SUBJECT_NAME = "未決定";

export function undecidedStudyLabel(minutes: number): string {
  return `${UNDECIDED_SUBJECT_NAME}${minutes}分`;
}

export function createUndecidedSubjectConfig(): SubjectConfig {
  return {
    id: UNDECIDED_SUBJECT_ID,
    name: UNDECIDED_SUBJECT_NAME,
    units: [],
    strength: "normal",
  };
}

export function isAverseTension(
  tension: StudyTension | null | undefined
): boolean {
  return tension === "very_averse" || tension === "averse";
}

/** 「あとから決める」が明示的に選ばれている */
export function isSubjectsDeferred(
  subjectIds: string[],
  subjectsDeferred = false
): boolean {
  return subjectsDeferred && subjectIds.length === 0;
}

/** ホームからセッション開始できるか（科目を選ぶか、あとから決めるを明示選択） */
export function canStartSessionWithSubjects(
  tension: StudyTension | null | undefined,
  subjectIds: string[],
  subjectsDeferred = false
): boolean {
  if (!tension) return false;
  if (subjectIds.length > 0) return true;
  return isAverseTension(tension) && subjectsDeferred;
}

export function isUndecidedStudyBlock(block: ScheduleBlock | null): boolean {
  return (
    block?.type === "study" &&
    (block.subjectId === UNDECIDED_SUBJECT_ID ||
      block.label.includes(UNDECIDED_SUBJECT_NAME))
  );
}

export function needsSubjectSelectionBeforeStudy(
  tension: StudyTension | null | undefined,
  subjectIds: string[],
  subjectsDeferred: boolean,
  block: ScheduleBlock | null
): boolean {
  return (
    isAverseTension(tension) &&
    isSubjectsDeferred(subjectIds, subjectsDeferred) &&
    isUndecidedStudyBlock(block)
  );
}
