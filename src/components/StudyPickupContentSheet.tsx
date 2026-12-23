"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AfterTasksEditor } from "@/components/AfterTasksEditor";
import { useTranslation } from "@/components/LocaleProvider";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import { useSheetPresence } from "@/hooks/useSheetPresence";
import {
  fillOtherSubjectWhenEmpty,
  normalizeAfterTaskRows,
} from "@/lib/breakAfterTasks";
import { useAppStore } from "@/store/useAppStore";

interface StudyPickupContentSheetProps {
  open: boolean;
  onClose: () => void;
}

export function StudyPickupContentSheet({
  open,
  onClose,
}: StudyPickupContentSheetProps) {
  const { t } = useTranslation();
  const storeRows = useAppStore((s) => s.studyPickupTasks);
  const setStudyPickupTasks = useAppStore((s) => s.setStudyPickupTasks);
  const subjectsEmpty = useAppStore((s) => s.profile.subjects.length === 0);
  const [rows, setRows] = useState(storeRows);
  const [mounted, setMounted] = useState(false);
  const { present, exiting } = useSheetPresence(open);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    setRows(storeRows);
  }, [open, storeRows]);

  if (!present || !mounted) return null;

  const panelAnim = exiting ? "v4-sheet-panel--out" : "v4-sheet-panel--in";
  const backdropAnim = exiting
    ? "v4-sheet-backdrop v4-sheet-backdrop--out"
    : "v4-sheet-backdrop";

  const commit = () => {
    emitTapFeedback("study");
    setStudyPickupTasks(
      fillOtherSubjectWhenEmpty(normalizeAfterTaskRows(rows), subjectsEmpty)
    );
    onClose();
  };

  const sheet = (
    <>
      <div
        className={`fixed inset-0 z-[60] bg-black/30 ${backdropAnim}`}
        onClick={exiting ? undefined : onClose}
      />
      <div
        className={`fixed inset-x-0 bottom-0 z-[70] mx-auto flex max-h-[min(88dvh,100%)] w-full max-w-md flex-col rounded-t-3xl bg-card/[0.98] backdrop-blur-md shadow-[0_-8px_40px_rgba(0,180,216,0.15)] border-t-2 border-primary/20 ${panelAnim}`}
        role="dialog"
        aria-modal="true"
        aria-label={t("studyPickup.tasksSheetTitle")}
      >
        <div className="overflow-y-auto px-5 pt-5 pb-3">
          <h2 className="text-lg font-bold mb-1">
            <span className="v4-title-gradient">
              {t("studyPickup.tasksSheetTitle")}
            </span>
          </h2>
          <p className="text-xs text-muted mb-4">
            {t("studyPickup.tasksSheetDesc")}
          </p>
          <AfterTasksEditor
            rows={rows}
            onRowsChange={setRows}
            titleKey="studyPickup.tasksTitle"
            variant="study"
          />
        </div>
        <div className="shrink-0 border-t border-border px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={commit}
            className="v4-btn-gradient-study v4-btn-tap v4-btn-tap--study w-full py-4 text-base"
          >
            {t("common.save")}
          </button>
        </div>
      </div>
    </>
  );

  return createPortal(sheet, document.body);
}
