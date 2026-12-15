"use client";

import { useEffect, useState } from "react";

/** document.visibilityState を React state として扱う */
export function usePageVisibility(): DocumentVisibilityState {
  const [visibility, setVisibility] = useState<DocumentVisibilityState>(() => {
    if (typeof document === "undefined") return "visible";
    return document.visibilityState;
  });

  useEffect(() => {
    const onChange = () => setVisibility(document.visibilityState);
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  return visibility;
}

export function isPageVisible(
  visibility: DocumentVisibilityState
): boolean {
  return visibility === "visible";
}
