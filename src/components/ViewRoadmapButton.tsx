"use client";

import { useAppRouter } from "@/hooks/useAppRouter";
import { useTranslation } from "@/components/LocaleProvider";

/** セッション中にロードマップへ戻る（右上・控えめな赤アウトライン） */
export function ViewRoadmapButton() {
  const router = useAppRouter();
  const { t } = useTranslation();

  return (
    <div className="absolute top-4 right-5 z-10">
      <button
        type="button"
        onClick={() => router.push("/menu")}
        className="sketch-btn border-reward text-reward text-xs font-semibold px-3 py-1.5"
      >
        {t("session.viewPlan")}
      </button>
    </div>
  );
}
