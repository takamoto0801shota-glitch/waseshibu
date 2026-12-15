"use client";

import { useEffect, useRef, useState } from "react";
import { canEditRoadmapStepMinutes } from "@/lib/roadmapEdit";
import {
  canReorderRoadmapStep,
  reorderRoadmapSteps,
} from "@/lib/roadmapReorder";
import { RoadmapMinuteEditSheet } from "@/components/RoadmapMinuteEditSheet";
import { useTranslation } from "@/components/LocaleProvider";
import { RoadmapStep } from "@/lib/types";

interface RoadmapTimelineProps {
  steps: RoadmapStep[];
  editMode?: boolean;
  onStepsChange?: (steps: RoadmapStep[]) => void;
  onStepMinutesCommit?: (stepId: string, minutes: number) => void;
}

interface DragState {
  activeIndex: number;
  pointerStartY: number;
  rowStride: number;
}

function stepIcon(step: RoadmapStep): string {
  if (step.type === "checkpoint") return "…";
  if (step.type === "goal") return "🏁";
  if (step.status === "done") return "✓";
  if (step.status === "current") return "▶";
  return "□";
}

function DragHandle({
  active,
  onPointerDown,
  reorderLabel,
}: {
  active: boolean;
  onPointerDown: (e: React.PointerEvent) => void;
  reorderLabel: string;
}) {
  return (
    <button
      type="button"
      aria-label={reorderLabel}
      onPointerDown={onPointerDown}
      className={`flex shrink-0 flex-col justify-center gap-1 px-3 self-stretch touch-none select-none ${
        active ? "cursor-grabbing" : "cursor-grab"
      }`}
    >
      <span className="block h-0.5 w-4 rounded-full bg-muted" />
      <span className="block h-0.5 w-4 rounded-full bg-muted" />
      <span className="block h-0.5 w-4 rounded-full bg-muted" />
    </button>
  );
}

function stepBarClass(step: RoadmapStep): string {
  if (step.type === "checkpoint") {
    return "border-border bg-bg";
  }
  if (step.type === "goal") {
    return "border-border bg-bg";
  }
  if (step.type === "reward") {
    if (step.status === "done") {
      return "border-reward-soft-border bg-reward-soft opacity-70";
    }
    if (step.status === "current") {
      return "border-reward/45 bg-reward-soft";
    }
    return "border-reward-soft-border bg-reward-soft";
  }
  if (step.type === "study") {
    if (step.status === "done") {
      return "border-primary-soft-border bg-primary-soft opacity-70";
    }
    if (step.status === "current") {
      return "border-primary/45 bg-primary-soft";
    }
    return "border-primary-soft-border bg-primary-soft";
  }
  return "border-border bg-bg";
}

function stepTextClass(step: RoadmapStep): string {
  if (step.type === "checkpoint") return "text-muted text-xs leading-relaxed";
  if (step.status === "current") return "font-bold text-primary";
  if (step.status === "done") return "text-muted line-through";
  if (step.type === "reward") return "text-reward font-medium";
  if (step.type === "goal") return "font-bold";
  if (step.type === "study") return "font-medium text-primary";
  return "font-medium";
}

function StepMinutesEditor({
  step,
  enabled,
  onStartEdit,
  minUnitLabel,
  editStepTimeLabel,
}: {
  step: RoadmapStep;
  enabled: boolean;
  onStartEdit: (step: RoadmapStep) => void;
  minUnitLabel: (n: number) => string;
  editStepTimeLabel: (label: string) => string;
}) {
  if (!enabled || !canEditRoadmapStepMinutes(step) || step.minutes == null) {
    return (
      <span className="shrink-0 text-xs text-muted tabular-nums">
        {minUnitLabel(step.minutes ?? 0)}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onStartEdit(step);
      }}
      className="shrink-0 min-w-[2.75rem] text-xs font-bold tabular-nums text-primary border border-dashed border-primary/45 rounded-md px-2 py-0.5 roadmap-minute-editable transition-colors hover:bg-primary/10"
      aria-label={editStepTimeLabel(step.label)}
    >
      {minUnitLabel(step.minutes)}
    </button>
  );
}

function resolveDropIndex(
  clientY: number,
  listEl: HTMLElement,
  activeIndex: number,
  count: number
): number {
  const rows = listEl.querySelectorAll<HTMLElement>("[data-step-row]");
  if (rows.length === 0) return activeIndex;

  let targetIndex = activeIndex;

  rows.forEach((row) => {
    const index = Number(row.dataset.stepIndex);
    if (Number.isNaN(index) || index === activeIndex) return;

    const rect = row.getBoundingClientRect();
    const midpoint = rect.top + rect.height / 2;

    if (activeIndex < index && clientY > midpoint) {
      targetIndex = Math.max(targetIndex, index);
    }
    if (activeIndex > index && clientY < midpoint) {
      targetIndex = Math.min(targetIndex, index);
    }
  });

  if (targetIndex !== activeIndex) {
    return targetIndex;
  }

  for (let i = 0; i < rows.length; i++) {
    const rect = rows[i].getBoundingClientRect();
    if (clientY < rect.top + rect.height / 2) {
      return Number(rows[i].dataset.stepIndex) || i;
    }
  }

  return count - 1;
}

export function RoadmapTimeline({
  steps,
  editMode = false,
  onStepsChange,
  onStepMinutesCommit,
}: RoadmapTimelineProps) {
  const { t } = useTranslation();
  const listRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const displayStepsRef = useRef(steps);
  const [displaySteps, setDisplaySteps] = useState(steps);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [translateY, setTranslateY] = useState(0);
  const [minuteEdit, setMinuteEdit] = useState<{
    id: string;
    label: string;
    minutes: number;
  } | null>(null);

  displayStepsRef.current = displaySteps;

  useEffect(() => {
    if (!drag) {
      setDisplaySteps(steps);
    }
  }, [steps, drag]);

  useEffect(() => {
    if (!editMode) {
      dragRef.current = null;
      setDrag(null);
      setTranslateY(0);
      setDisplaySteps(steps);
      setMinuteEdit(null);
    }
  }, [editMode, steps]);

  useEffect(() => {
    if (!drag) return;

    const finishDrag = (commit: boolean) => {
      dragRef.current = null;
      setDrag(null);
      setTranslateY(0);

      if (commit && onStepsChange) {
        onStepsChange(displayStepsRef.current);
      } else {
        setDisplaySteps(steps);
      }
    };

    const handleMove = (event: PointerEvent) => {
      const current = dragRef.current;
      const listEl = listRef.current;
      if (!current || !listEl) return;

      const deltaY = event.clientY - current.pointerStartY;
      setTranslateY(deltaY);

      const targetIndex = resolveDropIndex(
        event.clientY,
        listEl,
        current.activeIndex,
        displayStepsRef.current.length
      );

      if (
        targetIndex === current.activeIndex ||
        !canReorderRoadmapStep(displayStepsRef.current[current.activeIndex]) ||
        !canReorderRoadmapStep(displayStepsRef.current[targetIndex])
      ) {
        return;
      }

      const shift = targetIndex - current.activeIndex;
      const nextSteps = reorderRoadmapSteps(
        displayStepsRef.current,
        current.activeIndex,
        targetIndex
      );
      displayStepsRef.current = nextSteps;
      setDisplaySteps(nextSteps);

      const nextDrag: DragState = {
        activeIndex: targetIndex,
        pointerStartY: current.pointerStartY + shift * current.rowStride,
        rowStride: current.rowStride,
      };
      dragRef.current = nextDrag;
      setDrag(nextDrag);
    };

    const handleUp = () => finishDrag(true);
    const handleCancel = () => finishDrag(false);

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleCancel);

    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
    };
  }, [drag, onStepsChange, steps]);

  const startDrag = (index: number, event: React.PointerEvent) => {
    const row = (event.currentTarget as HTMLElement).closest<HTMLElement>(
      "[data-step-row]"
    );
    if (!row || !listRef.current) return;

    event.preventDefault();
    event.stopPropagation();

    const rowRect = row.getBoundingClientRect();
    const nextRow = row.nextElementSibling as HTMLElement | null;
    const rowStride = nextRow
      ? nextRow.getBoundingClientRect().top - rowRect.top
      : rowRect.height + 8;

    const nextDrag: DragState = {
      activeIndex: index,
      pointerStartY: event.clientY,
      rowStride,
    };

    dragRef.current = nextDrag;
    setDisplaySteps(steps);
    displayStepsRef.current = steps;
    setDrag(nextDrag);
    setTranslateY(0);

    try {
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    } catch {
      /* noop */
    }
  };

  return (
    <>
    <div ref={listRef} className={`space-y-2 ${drag ? "touch-none" : ""}`}>
      {displaySteps.map((step, index) => {
        const draggable = editMode && canReorderRoadmapStep(step);
        const minutesEditable = editMode && canEditRoadmapStepMinutes(step);
        const isDragging = drag?.activeIndex === index;

        return (
          <div
            key={step.id}
            data-step-row
            data-step-index={index}
            style={
              isDragging
                ? {
                    transform: `translateY(${translateY}px)`,
                    zIndex: 20,
                  }
                : undefined
            }
            className={`flex overflow-hidden rounded-xl border-2 ${stepBarClass(step)} ${
              isDragging
                ? "relative shadow-lg scale-[1.02] ring-2 ring-primary/30 transition-none"
                : editMode && (draggable || minutesEditable)
                  ? "ring-1 ring-primary/20"
                  : "transition-transform duration-200 ease-out"
            }`}
          >
            {draggable ? (
              <DragHandle
                active={isDragging}
                onPointerDown={(event) => startDrag(index, event)}
                reorderLabel={t("common.reorderAria")}
              />
            ) : (
              <div className="w-10 shrink-0" aria-hidden />
            )}

            <div
              className={`flex flex-1 items-center gap-2 px-3 py-3 text-sm min-w-0 ${stepTextClass(step)}`}
            >
              <span className="w-5 shrink-0 text-center text-xs">
                {stepIcon(step)}
              </span>
              <span className="flex-1 min-w-0 truncate">{step.label}</span>
              {step.minutes != null && step.type !== "goal" && (
                <StepMinutesEditor
                  step={step}
                  enabled={editMode}
                  minUnitLabel={(n) => t("common.minUnit", { n })}
                  editStepTimeLabel={(label) =>
                    t("plan.editStepTime", { label })
                  }
                  onStartEdit={(target) =>
                    setMinuteEdit({
                      id: target.id,
                      label: target.label,
                      minutes: target.minutes ?? 0,
                    })
                  }
                />
              )}
            </div>
          </div>
        );
      })}
    </div>

    <RoadmapMinuteEditSheet
      open={minuteEdit != null}
      stepLabel={minuteEdit?.label ?? ""}
      minutes={minuteEdit?.minutes ?? 0}
      onClose={() => setMinuteEdit(null)}
      onCommit={(minutes) => {
        if (minuteEdit) {
          onStepMinutesCommit?.(minuteEdit.id, minutes);
        }
        setMinuteEdit(null);
      }}
    />
    </>
  );
}
