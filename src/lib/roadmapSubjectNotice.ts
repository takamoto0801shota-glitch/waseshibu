import { getI18nLocale, translate } from "./i18n";
import { resolveSubjectId, translateSubject } from "./i18n/catalog";
import { DailyPlan, RoadmapStep, SubjectConfig, UserProfile } from "./types";

/** ロードマップの勉強ラベルから科目名を取り出す */
export function subjectNameFromStudyLabel(label: string): string {
  const stripped = label.replace(/\d+\s*min.*$/i, "").replace(/\d+分.*$/, "").trim();
  return resolveSubjectId(stripped);
}

function selectedSubjects(
  profile: UserProfile,
  todaySubjectIds: string[]
): SubjectConfig[] {
  const allowed = new Set(todaySubjectIds);
  return profile.subjects.filter((subject) => allowed.has(subject.id));
}

function scheduledSubjectNames(steps: RoadmapStep[]): Set<string> {
  const names = new Set<string>();
  for (const step of steps) {
    if (step.type !== "study") continue;
    const name = subjectNameFromStudyLabel(step.label);
    if (name) names.add(name);
  }
  return names;
}

export interface RoadmapSubjectNotice {
  studyBlockCount: number;
  selectedCount: number;
  deferredSubjectNames: string[];
  message: string;
}

/**
 * 選んだ科目数が今日の勉強ブロック数を超えるときの案内文。
 * 該当しなければ null。
 */
export function buildRoadmapSubjectNotice(
  profile: UserProfile,
  plan: DailyPlan,
  steps: RoadmapStep[],
  todaySubjectIds: string[]
): RoadmapSubjectNotice | null {
  const activeIds = plan.todaySubjectIds ?? todaySubjectIds;
  const selected = selectedSubjects(profile, activeIds);
  const studyBlockCount = steps.filter((step) => step.type === "study").length;

  if (selected.length <= studyBlockCount || studyBlockCount <= 0) {
    return null;
  }

  const scheduled = scheduledSubjectNames(steps);
  const deferredSubjectNames = selected
    .map((subject) => subject.name)
    .filter((name) => !scheduled.has(name));

  if (deferredSubjectNames.length === 0) {
    return null;
  }

  const locale = getI18nLocale();
  const displayNames = deferredSubjectNames.map((name) =>
    translateSubject(name, locale)
  );
  const deferredText =
    displayNames.length === 1
      ? translate("coach.subjectDeferred", { name: displayNames[0] }, locale)
      : translate(
          "coach.subjectsDeferred",
          { names: displayNames.join(locale === "ja" ? "・" : " · ") },
          locale
        );

  return {
    studyBlockCount,
    selectedCount: selected.length,
    deferredSubjectNames,
    message: translate(
      "coach.subjectsLimit",
      { count: studyBlockCount, deferred: deferredText },
      locale
    ),
  };
}
