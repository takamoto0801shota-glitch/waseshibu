import type { ReactNode } from "react";

interface SessionFlowChipProps {
  children: ReactNode;
  /** v4-chip に足すクラス（勉強中の淡色など） */
  chipClassName?: string;
}

/**
 * セッション系画面の上部ステータスチップ。
 * 位置は CSS `.v4-session-chip-bar` で全画面共通。
 */
export function SessionFlowChip({
  children,
  chipClassName,
}: SessionFlowChipProps) {
  return (
    <div className="v4-session-chip-bar">
      <span className={chipClassName ? `v4-chip ${chipClassName}` : "v4-chip"}>
        {children}
      </span>
    </div>
  );
}
