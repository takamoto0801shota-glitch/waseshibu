"use client";

/** 左上・中央で共通のぐるぐる（タッチエフェクト対象外） */
export function AstrofocusSpinner({
  size = "md",
  className = "",
}: {
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  return (
    <span
      className={`astrofocus-spinner astrofocus-spinner--${size}${className ? ` ${className}` : ""}`}
      aria-hidden
    >
      <span className="astrofocus-spinner__ring" />
    </span>
  );
}
