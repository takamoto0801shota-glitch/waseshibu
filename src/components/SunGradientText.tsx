"use client";

import type { ReactNode } from "react";

/** 黄→オレンジの既存グラデで名詞を強調する */
export function SunGradientText({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={`v4-timer-gradient-reward${className ? ` ${className}` : ""}`}>
      {children}
    </span>
  );
}

/**
 * i18n テンプレ内の `{stage}` だけグラデにする。
 * 例: 「{stage}」が出てきました。 / After {n} minutes, “{stage}” moved forward.
 */
export function withStageGradient(
  template: string,
  stage: string,
  params?: Record<string, string | number>
): ReactNode {
  let text = template;
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (key === "stage") continue;
      text = text.replaceAll(`{${key}}`, String(value));
    }
  }
  const parts = text.split("{stage}");
  if (parts.length < 2) {
    return text.replaceAll("{stage}", stage);
  }
  return (
    <>
      {parts[0]}
      <SunGradientText>{stage}</SunGradientText>
      {parts.slice(1).join(stage)}
    </>
  );
}
