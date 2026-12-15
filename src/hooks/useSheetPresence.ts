"use client";

import { useEffect, useRef, useState } from "react";

/** `v4-sheet-up` / `v4-sheet-down` と同じ尺 */
export const SHEET_ANIM_MS = 280;

/**
 * シートを閉じるときも DOM を残し、退場アニメ後にアンマウントする。
 * `present` が true のあいだ描画し、`exiting` で退場クラスを付ける。
 */
export function useSheetPresence(open: boolean, durationMs = SHEET_ANIM_MS) {
  const [present, setPresent] = useState(false);
  const [exiting, setExiting] = useState(false);
  const presentRef = useRef(false);
  presentRef.current = present;

  useEffect(() => {
    if (open) {
      setPresent(true);
      setExiting(false);
      return;
    }
    if (!presentRef.current) return;
    setExiting(true);
    const id = window.setTimeout(() => {
      setPresent(false);
      setExiting(false);
    }, durationMs);
    return () => window.clearTimeout(id);
  }, [open, durationMs]);

  useEffect(() => {
    if (!present) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [present]);

  return { present, exiting };
}
