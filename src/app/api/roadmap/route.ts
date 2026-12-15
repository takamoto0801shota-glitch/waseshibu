import { NextRequest, NextResponse } from "next/server";
import { buildRoadmap } from "@/lib/roadmapGenerator";
import { sanitizeRoadmapSteps } from "@/lib/roadmapPlanner";
import { requireUser, unauthorized } from "@/lib/supabase/api-auth";
import {
  DailyPlan,
  RoadmapStep,
  ScheduleBlock,
  UserProfile,
} from "@/lib/types";

interface RoadmapRequest {
  profile: UserProfile;
  plan: DailyPlan;
  todaySubjectIds: string[];
  currentBlock?: ScheduleBlock | null;
}

function mergeStudyStepsWithAI(
  fallback: RoadmapStep[],
  aiSteps: Array<{ id: string; label?: string; minutes?: number }>
): RoadmapStep[] {
  const stripLabelSuffix = (label: string) =>
    label.replace(/\s*[（(][^）)]*[）)]\s*$/, "").trim();

  const map = new Map(aiSteps.map((step) => [step.id, step]));
  const merged = fallback.map((step) => {
    if (step.status !== "upcoming" || step.type !== "study") return step;
    const patch = map.get(step.id);
    if (!patch) return step;
    const rawLabel = patch.label ?? step.label;
    return {
      ...step,
      label: stripLabelSuffix(rawLabel),
      minutes: patch.minutes ?? step.minutes,
    };
  });

  const studyTotalBefore = fallback
    .filter((s) => s.status === "upcoming" && s.type === "study")
    .reduce((sum, s) => sum + (s.minutes ?? 0), 0);
  const studyTotalAfter = merged
    .filter((s) => s.status === "upcoming" && s.type === "study")
    .reduce((sum, s) => sum + (s.minutes ?? 0), 0);

  if (studyTotalBefore !== studyTotalAfter) return fallback;
  return merged;
}

async function refineWithOpenAI(
  body: RoadmapRequest,
  fallback: ReturnType<typeof buildRoadmap>
) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return fallback;

  const upcomingStudy = fallback
    .filter((s) => s.status === "upcoming" && s.type === "study")
    .map((s) => `${s.id}:${s.label}:${s.minutes}分`)
    .join("、");

  const prompt = `欲望OSのロードマップで、勉強ブロックの内容だけを決めてください。

【モード】${body.plan.mode}
【残り勉強時間】${body.plan.targetStudyMinutes - body.plan.studyDoneMinutes}分
【勉強ブロック（分数は変えない）】${upcomingStudy || "なし"}

ルール:
- study のみ返す（reward は触らない）
- 勉強は「科目名+分数」形式（例: 数学35分）。括弧・単元名・演習などの付記は禁止
- 各ブロックの minutes の合計は変えない
- 各ブロックは15分以上（最後の詰め込みは除く）
- 同科目の分割可

出力JSON: {"steps":[{"id":"...","type":"study","label":"数学35分","status":"upcoming","minutes":35}]}`;

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: "JSONのみ返してください。" },
          { role: "user", content: prompt },
        ],
        temperature: 0.5,
        response_format: { type: "json_object" },
      }),
    });

    if (!res.ok) return fallback;

    const data = await res.json();
    const parsed = JSON.parse(data.choices?.[0]?.message?.content ?? "{}");
    const aiSteps = parsed.steps ?? [];
    if (aiSteps.length === 0) return fallback;

    return sanitizeRoadmapSteps(
      mergeStudyStepsWithAI(fallback, aiSteps),
      body.plan.mode
    );
  } catch {
    return fallback;
  }
}

export async function POST(request: NextRequest) {
  if (!(await requireUser())) return unauthorized();
  try {
    const body = (await request.json()) as RoadmapRequest;
    const base = buildRoadmap(body.profile, body.plan, {
      todaySubjectIds: body.todaySubjectIds,
      currentBlock: body.currentBlock,
    });
    const steps = await refineWithOpenAI(body, base);
    return NextResponse.json({ steps });
  } catch {
    return NextResponse.json({ error: "生成失敗" }, { status: 500 });
  }
}
