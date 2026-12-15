import { pickNextSubject } from "./rhythmCoach";
import { SubjectConfig, UserProfile } from "./types";

function activeSubjects(
  profile: UserProfile,
  activeSubjectIds: string[]
): SubjectConfig[] {
  const allowed = new Set(activeSubjectIds);
  return profile.subjects.filter((subject) => allowed.has(subject.id));
}

function isHomogeneousStrength(subjects: SubjectConfig[]): boolean {
  if (subjects.length === 0) return true;
  const first = subjects[0].strength;
  return subjects.every((subject) => subject.strength === first);
}

/** 今日の科目に得意・苦手の差があるか */
export function hasStrengthVariance(
  profile: UserProfile,
  activeSubjectIds: string[]
): boolean {
  const subjects = activeSubjects(profile, activeSubjectIds);
  return subjects.length > 0 && !isHomogeneousStrength(subjects);
}

function pickPrioritySubject(subjects: SubjectConfig[]): SubjectConfig | null {
  const strong = subjects.filter((subject) => subject.strength === "strong");
  if (strong.length > 0) {
    return strong[0];
  }
  const weak = subjects.filter((subject) => subject.strength === "weak");
  if (weak.length > 0) {
    return weak[0];
  }
  return null;
}

/** 勉強ブロックごとに科目を割り当て（得意/苦手があるときは先頭ブロックへ優先配置） */
export function assignSubjectsToStudyBlocks(
  profile: UserProfile,
  activeSubjectIds: string[],
  studyMinutes: number[],
  startSessionIndex = 0
): SubjectConfig[] {
  if (studyMinutes.length === 0) return [];

  const subjects = activeSubjects(profile, activeSubjectIds);
  if (subjects.length === 0) {
    return studyMinutes.map((_, index) =>
      pickNextSubject(profile, startSessionIndex + index, activeSubjectIds)
    );
  }

  if (isHomogeneousStrength(subjects)) {
    return studyMinutes.map((_, index) =>
      pickNextSubject(profile, startSessionIndex + index, activeSubjectIds)
    );
  }

  const priorityIndex = 0;
  const prioritySubject = pickPrioritySubject(subjects);
  const assigned: SubjectConfig[] = [];
  let rotateIndex = startSessionIndex;

  for (let i = 0; i < studyMinutes.length; i++) {
    if (i === priorityIndex && prioritySubject) {
      assigned.push(prioritySubject);
      continue;
    }
    assigned.push(
      pickNextSubject(profile, rotateIndex, activeSubjectIds)
    );
    rotateIndex += 1;
  }

  return assigned;
}

/** これから行う勉強ブロック n 番目の科目 */
export function pickStudySubjectForBlock(
  profile: UserProfile,
  activeSubjectIds: string[],
  studyMinutes: number[],
  blockIndex: number,
  startSessionIndex = 0
): SubjectConfig {
  const assigned = assignSubjectsToStudyBlocks(
    profile,
    activeSubjectIds,
    studyMinutes,
    startSessionIndex
  );
  return (
    assigned[blockIndex] ??
    pickNextSubject(profile, startSessionIndex + blockIndex, activeSubjectIds)
  );
}
