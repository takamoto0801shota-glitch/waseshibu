"use client";

import { useEffect, useState } from "react";
import {
  BREAK_AFTER_TASKS_STORAGE_KEY,
  BREAK_AFTER_TASKS_SYNC_EVENT,
  emptyAfterTaskRows,
  hasAfterTaskBody,
  hasCompleteAfterTaskRow,
  normalizeAfterTaskRows,
  readAfterTaskRows,
  writeAfterTaskRows,
  type AfterTaskRow,
} from "@/lib/breakAfterTasks";
import { AfterTasksEditor } from "@/components/AfterTasksEditor";
import { useAppStore } from "@/store/useAppStore";

export type { AfterTaskRow };

function useSyncedAfterTaskRows() {
  const storeRows = useAppStore((s) => s.studyPickupTasks);
  const setStudyPickupTasks = useAppStore((s) => s.setStudyPickupTasks);
  const [rows, setRows] = useState<AfterTaskRow[]>(emptyAfterTaskRows);

  useEffect(() => {
    const fromLs = readAfterTaskRows();
    if (hasCompleteAfterTaskRow(fromLs) || hasAfterTaskBody(fromLs)) {
      setRows(fromLs);
    } else if (
      hasCompleteAfterTaskRow(storeRows) ||
      hasAfterTaskBody(storeRows)
    ) {
      // LS が空でもストアに残っていれば復元
      setRows(storeRows);
      writeAfterTaskRows(storeRows);
    } else {
      setRows(fromLs);
    }

    const onCustom = (event: Event) => {
      const next = (event as CustomEvent<AfterTaskRow[]>).detail;
      if (Array.isArray(next)) setRows(normalizeAfterTaskRows(next));
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === BREAK_AFTER_TASKS_STORAGE_KEY) {
        try {
          setRows(
            event.newValue
              ? normalizeAfterTaskRows(JSON.parse(event.newValue))
              : emptyAfterTaskRows()
          );
        } catch {
          setRows(emptyAfterTaskRows());
        }
      }
    };

    window.addEventListener(BREAK_AFTER_TASKS_SYNC_EVENT, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(BREAK_AFTER_TASKS_SYNC_EVENT, onCustom);
      window.removeEventListener("storage", onStorage);
    };
    // 初回マウント時のみ LS / ストアから読む
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount hydrate
  }, []);

  const setSyncedRows = (next: AfterTaskRow[]) => {
    const normalized = normalizeAfterTaskRows(next);
    setRows(normalized);
    // ストア経由で LS・通知本文も同期
    setStudyPickupTasks(normalized);
  };

  return { rows, setRows: setSyncedRows };
}

/** 休憩設定：このあとやる勉強（科目＋やること × 3） */
export function BreakAfterTasksCard({
  visibleRows,
}: {
  /** 表示行数。省略時は全行。保存配列の長さは変えない */
  visibleRows?: number;
} = {}) {
  const { rows, setRows } = useSyncedAfterTaskRows();
  const count =
    visibleRows != null
      ? Math.max(1, Math.min(rows.length, visibleRows))
      : rows.length;
  const shown = rows.slice(0, count);
  return (
    <AfterTasksEditor
      rows={shown}
      onRowsChange={(next) => {
        if (next.length >= rows.length) {
          setRows(next);
          return;
        }
        setRows([...next, ...rows.slice(next.length)]);
      }}
    />
  );
}
