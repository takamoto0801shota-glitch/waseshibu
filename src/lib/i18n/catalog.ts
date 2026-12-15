import { isCanonicalSubjectId, type CanonicalSubjectId } from "@/lib/subjectCatalog";
import { translate } from "./index";
import type { Locale } from "./types";

/** 旧日本語科目名・英語表記 → canonical id */
const LEGACY_SUBJECT_TO_ID: Record<string, CanonicalSubjectId> = {
  数学: "math",
  Math: "math",
  英語: "english",
  English: "english",
  外国語: "foreign_language",
  "外国語（英語）": "foreign_language",
  "Foreign Language": "foreign_language",
  理科: "science",
  Science: "science",
  歴史: "history",
  History: "history",
  地理: "geography",
  Geography: "geography",
  コンピュータサイエンス: "computer_science",
  "Computer Science": "computer_science",
  情報: "computer_science",
  "情報Ⅰ": "computer_science",
  経済: "economics",
  Economics: "economics",
  "政治・経済": "economics",
  生物: "biology",
  Biology: "biology",
  化学: "chemistry",
  Chemistry: "chemistry",
  物理: "physics",
  Physics: "physics",
  ビジネス: "business_studies",
  "Business Studies": "business_studies",
  "美術・デザイン": "art_design",
  "Art & Design": "art_design",
  Art: "art_design",
  美術: "art_design",
};

export function resolveSubjectId(nameOrId: string): string {
  const trimmed = nameOrId.trim();
  if (isCanonicalSubjectId(trimmed)) return trimmed;
  // カタログ ID（cat-math など）
  if (trimmed.startsWith("cat-")) {
    const bare = trimmed.slice(4);
    if (isCanonicalSubjectId(bare)) return bare;
  }
  if (LEGACY_SUBJECT_TO_ID[trimmed]) return LEGACY_SUBJECT_TO_ID[trimmed];
  const fromLabel = trimmed.replace(/\d+\s*min.*$/i, "").replace(/\d+分.*$/, "").trim();
  if (LEGACY_SUBJECT_TO_ID[fromLabel]) return LEGACY_SUBJECT_TO_ID[fromLabel];
  if (isCanonicalSubjectId(fromLabel)) return fromLabel;
  return trimmed;
}

export function translateSubject(nameOrId: string, locale: Locale): string {
  const id = resolveSubjectId(nameOrId);
  if (isCanonicalSubjectId(id)) {
    return translate(`subjects.${id}`, undefined, locale);
  }
  return nameOrId;
}

export function formatAge(age: number | null | undefined, locale: Locale): string {
  if (age == null) return "";
  return translate("common.ageYears", { n: age }, locale);
}

/** @deprecated 学年は年齢に移行。旧データ表示用 */
export function translateGrade(grade: string, locale: Locale): string {
  if (locale === "ja" || !grade) return grade;
  const GRADE_EN: Record<string, string> = {
    中学1年: "Junior High · Year 1",
    中学2年: "Junior High · Year 2",
    中学3年: "Junior High · Year 3",
    高校1年: "High School · Year 1",
    高校2年: "High School · Year 2",
    高校3年: "High School · Year 3",
  };
  return GRADE_EN[grade] ?? grade;
}

/** @deprecated */
export function translateCourseTrack(
  track: "arts" | "science",
  locale: Locale
): string {
  if (locale === "ja") return track === "arts" ? "文系" : "理系";
  return track === "arts" ? "Humanities" : "Sciences";
}
