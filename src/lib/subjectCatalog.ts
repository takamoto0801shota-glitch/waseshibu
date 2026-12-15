import { SubjectConfig } from "@/lib/types";

export const SUBJECT_IDS = [
  "math",
  "english",
  "science",
  "history",
  "geography",
  "foreign_language",
  "computer_science",
  "economics",
  "biology",
  "chemistry",
  "physics",
  "business_studies",
  "art_design",
] as const;

export type CanonicalSubjectId = (typeof SUBJECT_IDS)[number];

export function isCanonicalSubjectId(id: string): id is CanonicalSubjectId {
  return (SUBJECT_IDS as readonly string[]).includes(id);
}

export function getCatalogSubjects(): CanonicalSubjectId[] {
  return [...SUBJECT_IDS];
}

export function subjectCatalogId(subjectId: CanonicalSubjectId): string {
  return `cat-${subjectId}`;
}

/** @deprecated 文系/理系は廃止 */
export function needsCourseTrack(_grade?: string): boolean {
  return false;
}

export function buildAllSubjects(): SubjectConfig[] {
  return getCatalogSubjects().map((id) => ({
    id: subjectCatalogId(id),
    name: id,
    units: [],
    strength: "normal" as const,
  }));
}
