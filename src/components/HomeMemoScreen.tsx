"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "@/components/LocaleProvider";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import {
  createHomeMemoDueBlock,
  createHomeMemoListBlock,
  defaultDueDate,
  loadHomeMemo,
  memoHtmlToPlainText,
  parseLocalDate,
  sanitizeMemoHtml,
  saveHomeMemo,
  type HomeMemoBlock,
  type HomeMemoDueBlock,
  type HomeMemoListBlock,
} from "@/lib/homeMemo";

type MemoTool = "write" | "draw";

interface HomeMemoScreenProps {
  open: boolean;
  onClose: () => void;
}

function paintDrawing(
  canvas: HTMLCanvasElement,
  drawing: string | null
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const rect = canvas.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(rect.width * ratio));
  canvas.height = Math.max(1, Math.round(rect.height * ratio));
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);
  if (!drawing) return;
  const image = new Image();
  image.onload = () => {
    ctx.drawImage(image, 0, 0, rect.width, rect.height);
  };
  image.src = drawing;
}

function monthMatrix(year: number, month: number): Array<number | null> {
  const first = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const cells: Array<number | null> = [];
  for (let i = 0; i < first; i += 1) cells.push(null);
  for (let day = 1; day <= days; day += 1) cells.push(day);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

function toDateValue(year: number, month: number, day: number): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${year}-${pad(month + 1)}-${pad(day)}`;
}

function editorIsEmpty(html: string): boolean {
  return memoHtmlToPlainText(html).trim() === "";
}

function selectionInside(node: Node | null): boolean {
  if (!node) return false;
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return false;
  return node.contains(selection.anchorNode);
}

function saveSelection(root: HTMLElement | null): Range | null {
  if (!root || !selectionInside(root)) return null;
  return window.getSelection()?.getRangeAt(0).cloneRange() ?? null;
}

function restoreSelection(range: Range | null): void {
  if (!range) return;
  const selection = window.getSelection();
  if (!selection) return;
  selection.removeAllRanges();
  selection.addRange(range);
}

function applyBoldToSelection(): boolean {
  document.execCommand("styleWithCSS", false, "false");
  return document.execCommand("bold");
}

export function HomeMemoScreen({ open, onClose }: HomeMemoScreenProps) {
  const { t, locale } = useTranslation();
  const [mounted, setMounted] = useState(false);
  const [html, setHtml] = useState("");
  const [blocks, setBlocks] = useState<HomeMemoBlock[]>([]);
  const [tool, setTool] = useState<MemoTool>("write");
  const [boldOn, setBoldOn] = useState(false);
  const [calendarTarget, setCalendarTarget] = useState<string | "new" | null>(
    null
  );
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pageRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const drawingRef = useRef<string | null>(null);
  const textRef = useRef("");
  const htmlRef = useRef("");
  const blocksRef = useRef<HomeMemoBlock[]>([]);
  const savedRangeRef = useRef<Range | null>(null);
  const drawingActiveRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const memo = loadHomeMemo();
    textRef.current = memo.text;
    htmlRef.current = memo.html;
    drawingRef.current = memo.drawing;
    blocksRef.current = memo.blocks;
    setHtml(memo.html);
    setBlocks(memo.blocks);
    setTool("write");
    setBoldOn(false);
    setCalendarTarget(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const editor = editorRef.current;
    if (!editor) return;
    editor.innerHTML = htmlRef.current;
  }, [open, mounted]);

  useEffect(() => {
    if (!open) return;
    const onSelectionChange = () => {
      const page = pageRef.current;
      if (!page || !selectionInside(page)) return;
      savedRangeRef.current = saveSelection(page);
      setBoldOn(document.queryCommandState("bold"));
    };
    document.addEventListener("selectionchange", onSelectionChange);
    return () => document.removeEventListener("selectionchange", onSelectionChange);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const frame = window.requestAnimationFrame(() => {
      paintDrawing(canvas, drawingRef.current);
    });
    const onResize = () => paintDrawing(canvas, drawingRef.current);
    window.addEventListener("resize", onResize);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", onResize);
    };
  }, [open, mounted]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  const persist = () => {
    saveHomeMemo({
      text: textRef.current,
      html: htmlRef.current,
      drawing: drawingRef.current,
      blocks: blocksRef.current,
    });
  };

  const syncEditor = () => {
    const editor = editorRef.current;
    const nextHtml = sanitizeMemoHtml(editor?.innerHTML ?? htmlRef.current);
    htmlRef.current = nextHtml;
    textRef.current = memoHtmlToPlainText(nextHtml);
    setHtml(nextHtml);
    persist();
  };

  const toggleBold = () => {
    emitTapFeedback("study");
    setTool("write");
    const page = pageRef.current;
    const editor = editorRef.current;
    const active = document.activeElement;
    const target =
      active instanceof HTMLElement &&
      page?.contains(active) &&
      active.isContentEditable
        ? active
        : editor;
    target?.focus();
    restoreSelection(savedRangeRef.current);
    applyBoldToSelection();
    setBoldOn(document.queryCommandState("bold"));
    if (target === editor || target?.classList.contains("home-memo__text")) {
      syncEditor();
      return;
    }
    const listInput = target?.closest(".home-memo__list-input");
    if (listInput instanceof HTMLElement) {
      listInput.dispatchEvent(new Event("input", { bubbles: true }));
    }
  };

  const updateBlocks = (next: HomeMemoBlock[]) => {
    blocksRef.current = next;
    setBlocks(next);
    persist();
  };

  const close = () => {
    persist();
    emitTapFeedback("light");
    onClose();
  };

  const addList = () => {
    emitTapFeedback("study");
    setTool("write");
    setCalendarTarget(null);
    updateBlocks([...blocksRef.current, createHomeMemoListBlock()]);
  };

  const addDue = () => {
    emitTapFeedback("study");
    setTool("write");
    setCalendarTarget("new");
  };

  const replaceBlock = (id: string, next: HomeMemoBlock) => {
    updateBlocks(blocksRef.current.map((block) => (block.id === id ? next : block)));
  };

  const removeBlock = (id: string) => {
    emitTapFeedback("light");
    updateBlocks(blocksRef.current.filter((block) => block.id !== id));
  };

  const pickDate = (dueAt: string) => {
    if (calendarTarget === "new") {
      const dueCount = blocksRef.current.filter((block) => block.type === "due").length;
      updateBlocks([
        ...blocksRef.current,
        createHomeMemoDueBlock(dueAt, {
          x: 54 + (dueCount % 3) * 4,
          y: 58 + (dueCount % 4) * 5,
        }),
      ]);
    } else if (calendarTarget) {
      const current = blocksRef.current.find((block) => block.id === calendarTarget);
      if (current?.type === "due") {
        replaceBlock(calendarTarget, { ...current, dueAt });
      }
    }
    setCalendarTarget(null);
  };

  const calendarValue =
    calendarTarget && calendarTarget !== "new"
      ? blocks.find(
          (block): block is HomeMemoDueBlock =>
            block.id === calendarTarget && block.type === "due"
        )?.dueAt ?? defaultDueDate()
      : defaultDueDate();

  const pointFromEvent = (
    event: PointerEvent<HTMLCanvasElement>
  ): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  };

  const startDraw = (event: PointerEvent<HTMLCanvasElement>) => {
    if (tool !== "draw") return;
    const canvas = canvasRef.current;
    const point = pointFromEvent(event);
    if (!canvas || !point) return;
    event.preventDefault();
    canvas.setPointerCapture(event.pointerId);
    drawingActiveRef.current = true;
    lastPointRef.current = point;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.strokeStyle = "#1b2a4a";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(point.x, point.y);
    ctx.lineTo(point.x + 0.01, point.y + 0.01);
    ctx.stroke();
  };

  const moveDraw = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingActiveRef.current || tool !== "draw") return;
    const canvas = canvasRef.current;
    const point = pointFromEvent(event);
    const last = lastPointRef.current;
    if (!canvas || !point || !last) return;
    event.preventDefault();
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.strokeStyle = "#1b2a4a";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(point.x, point.y);
    ctx.stroke();
    lastPointRef.current = point;
  };

  const endDraw = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!drawingActiveRef.current) return;
    drawingActiveRef.current = false;
    lastPointRef.current = null;
    const canvas = canvasRef.current;
    if (canvas?.hasPointerCapture(event.pointerId)) {
      canvas.releasePointerCapture(event.pointerId);
    }
    if (canvas) {
      drawingRef.current = canvas.toDataURL("image/png");
      persist();
    }
  };

  if (!open || !mounted) return null;

  const screen = (
    <div
      className="home-memo"
      role="dialog"
      aria-modal="true"
      aria-label={t("studyPickup.memoScreenTitle")}
    >
      <header className="home-memo__bar">
        <h2 className="home-memo__title">{t("studyPickup.memoScreenTitle")}</h2>
        <div className="home-memo__tools" role="group" aria-label={t("studyPickup.memoToolsAria")}>
          <button
            type="button"
            className={`home-memo__tool v4-btn-tap${
              tool === "write" ? " home-memo__tool--active" : ""
            }`}
            aria-pressed={tool === "write"}
            onClick={() => {
              emitTapFeedback("study");
              setTool("write");
            }}
          >
            {t("studyPickup.memoWriteTool")}
          </button>
          <button
            type="button"
            className={`home-memo__tool v4-btn-tap${
              tool === "draw" ? " home-memo__tool--active" : ""
            }`}
            aria-pressed={tool === "draw"}
            onClick={() => {
              emitTapFeedback("study");
              setTool("draw");
            }}
          >
            {t("studyPickup.memoDrawTool")}
          </button>
          <button
            type="button"
            className={`home-memo__tool home-memo__tool--bold v4-btn-tap${
              boldOn ? " home-memo__tool--active" : ""
            }`}
            aria-pressed={boldOn}
            aria-label={t("studyPickup.memoBoldAria")}
            onPointerDown={(event) => {
              event.preventDefault();
              savedRangeRef.current = saveSelection(pageRef.current);
            }}
            onClick={toggleBold}
          >
            {t("studyPickup.memoBoldTool")}
          </button>
        </div>
        <button
          type="button"
          className="home-memo__close v4-btn-tap"
          onClick={close}
        >
          {t("studyPickup.memoClose")}
        </button>
      </header>
      <p className="home-memo__hint">{t("studyPickup.memoScreenHint")}</p>
      <div
        className="home-memo__inserts"
        role="group"
        aria-label={t("studyPickup.memoAddAria")}
      >
        <button
          type="button"
          className="home-memo__insert v4-btn-tap"
          onClick={addList}
        >
          {t("studyPickup.memoAddList")}
        </button>
        <button
          type="button"
          className="home-memo__insert v4-btn-tap"
          onClick={addDue}
        >
          {t("studyPickup.memoAddDue")}
        </button>
      </div>
      <div className="home-memo__page" ref={pageRef}>
        <div
          ref={editorRef}
          className={`home-memo__text${
            editorIsEmpty(html) ? " home-memo__text--empty" : ""
          }`}
          contentEditable={tool !== "draw"}
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label={t("studyPickup.memoTextAria")}
          data-placeholder={t("studyPickup.memoPlaceholder")}
          onInput={syncEditor}
          onBlur={syncEditor}
          onPaste={(event) => {
            event.preventDefault();
            const pasted = event.clipboardData.getData("text/plain");
            document.execCommand("insertText", false, pasted);
          }}
        />
        <div
          className={`home-memo__blocks${
            tool === "draw" ? " home-memo__blocks--draw" : ""
          }`}
        >
          {blocks
            .filter((block): block is HomeMemoListBlock => block.type === "list")
            .map((block) => (
              <MemoList
                key={block.id}
                block={block}
                onChange={(next) => replaceBlock(block.id, next)}
                onRemove={() => removeBlock(block.id)}
              />
            ))}
        </div>
        <div
          className={`home-memo__seals${
            tool === "draw" ? " home-memo__seals--draw" : ""
          }`}
        >
          {blocks
            .filter((block): block is HomeMemoDueBlock => block.type === "due")
            .map((block) => (
              <MemoDueSeal
                key={block.id}
                block={block}
                pageRef={pageRef}
                onMove={(x, y) => replaceBlock(block.id, { ...block, x, y })}
                onPick={() => {
                  emitTapFeedback("study");
                  setCalendarTarget(block.id);
                }}
                onRemove={() => removeBlock(block.id)}
              />
            ))}
        </div>
        <canvas
          ref={canvasRef}
          className={`home-memo__canvas${
            tool === "draw" ? " home-memo__canvas--draw" : ""
          }`}
          aria-label={t("studyPickup.memoDrawAria")}
          onPointerDown={startDraw}
          onPointerMove={moveDraw}
          onPointerUp={endDraw}
          onPointerCancel={endDraw}
        />
        {calendarTarget ? (
          <MemoCalendar
            value={calendarValue}
            locale={locale}
            onPick={pickDate}
            onClose={() => setCalendarTarget(null)}
          />
        ) : null}
      </div>
    </div>
  );

  return createPortal(screen, document.body);
}

function MemoListItem({
  value,
  placeholder,
  ariaLabel,
  onChange,
}: {
  value: string;
  placeholder: string;
  ariaLabel: string;
  onChange: (next: string) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node || document.activeElement === node) return;
    const next = sanitizeMemoHtml(value, true);
    if (node.innerHTML !== next) node.innerHTML = next;
  }, [value]);

  return (
    <div
      ref={ref}
      className={`home-memo__list-input${
        editorIsEmpty(value) ? " home-memo__list-input--empty" : ""
      }`}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-label={ariaLabel}
      data-placeholder={placeholder}
      onInput={() => onChange(sanitizeMemoHtml(ref.current?.innerHTML ?? "", true))}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.preventDefault();
      }}
      onPaste={(event) => {
        event.preventDefault();
        const pasted = event.clipboardData.getData("text/plain").replace(/\n/g, "");
        document.execCommand("insertText", false, pasted);
      }}
    />
  );
}

function MemoList({
  block,
  onChange,
  onRemove,
}: {
  block: HomeMemoListBlock;
  onChange: (next: HomeMemoListBlock) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  return (
    <section className="home-memo__list-block">
      <ul className="home-memo__list">
        {block.items.map((item, index) => (
          <li key={`${block.id}-${index}`} className="home-memo__list-row">
            <span className="home-memo__bullet" aria-hidden>
              ・
            </span>
            <MemoListItem
              value={item}
              placeholder={t("studyPickup.memoListItemPlaceholder")}
              ariaLabel={t("studyPickup.memoListItemAria", { n: index + 1 })}
              onChange={(next) => {
                const items = [...block.items];
                items[index] = next;
                onChange({ ...block, items });
              }}
            />
            <button
              type="button"
              className="home-memo__item-remove v4-btn-tap"
              aria-label={t("studyPickup.memoListRemoveItem", { n: index + 1 })}
              onClick={() => {
                const items = block.items.filter((_, itemIndex) => itemIndex !== index);
                if (items.length === 0) {
                  onRemove();
                  return;
                }
                onChange({ ...block, items });
              }}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="home-memo__item-add v4-btn-tap"
        onClick={() => onChange({ ...block, items: [...block.items, ""] })}
      >
        {t("studyPickup.memoListAddItem")}
      </button>
    </section>
  );
}

function MemoDueSeal({
  block,
  pageRef,
  onMove,
  onPick,
  onRemove,
}: {
  block: HomeMemoDueBlock;
  pageRef: { current: HTMLDivElement | null };
  onMove: (x: number, y: number) => void;
  onPick: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const date = parseLocalDate(block.dueAt);
  const day = date ? date.getDate() : "";
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const clamp = (value: number, max: number) =>
    Math.min(Math.max(0, max), Math.max(0, value));

  return (
    <div
      className="home-memo__seal-wrap"
      data-memo-due={block.id}
      style={{ left: `${block.x}%`, top: `${block.y}%` }}
    >
      <button
        type="button"
        className="home-memo__seal v4-btn-tap"
        aria-label={t("studyPickup.memoDuePickAria", { day })}
        onPointerDown={(event) => {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          dragRef.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            originX: block.x,
            originY: block.y,
            moved: false,
          };
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          const page = pageRef.current;
          if (!drag || drag.pointerId !== event.pointerId || !page) return;
          const dx = event.clientX - drag.startX;
          const dy = event.clientY - drag.startY;
          if (!drag.moved && Math.hypot(dx, dy) < 7) return;
          drag.moved = true;
          const rect = page.getBoundingClientRect();
          const wrap = page.querySelector<HTMLElement>(
            `[data-memo-due="${block.id}"]`
          );
          const maxX = wrap
            ? ((rect.width - wrap.offsetWidth) / rect.width) * 100
            : 92;
          const maxY = wrap
            ? ((rect.height - wrap.offsetHeight) / rect.height) * 100
            : 92;
          onMove(
            clamp(drag.originX + (dx / rect.width) * 100, maxX),
            clamp(drag.originY + (dy / rect.height) * 100, maxY)
          );
        }}
        onPointerUp={(event) => {
          const drag = dragRef.current;
          if (!drag || drag.pointerId !== event.pointerId) return;
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
          const moved = drag.moved;
          dragRef.current = null;
          if (!moved) onPick();
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
      >
        {t("studyPickup.memoDueSeal", { day })}
      </button>
      <button
        type="button"
        className="home-memo__seal-remove v4-btn-tap"
        aria-label={t("studyPickup.memoDueRemove")}
        onClick={onRemove}
      >
        ×
      </button>
    </div>
  );
}

function MemoCalendar({
  value,
  locale,
  onPick,
  onClose,
}: {
  value: string;
  locale: string;
  onPick: (dueAt: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const selected = parseLocalDate(value) ?? new Date();
  const [year, setYear] = useState(selected.getFullYear());
  const [month, setMonth] = useState(selected.getMonth());
  const cells = monthMatrix(year, month);
  const weekdays = [
    t("studyPickup.memoWeekSun"),
    t("studyPickup.memoWeekMon"),
    t("studyPickup.memoWeekTue"),
    t("studyPickup.memoWeekWed"),
    t("studyPickup.memoWeekThu"),
    t("studyPickup.memoWeekFri"),
    t("studyPickup.memoWeekSat"),
  ];
  const monthLabel = new Intl.DateTimeFormat(locale === "en" ? "en-US" : "ja-JP", {
    year: "numeric",
    month: "long",
  }).format(new Date(year, month, 1));

  return (
    <div className="home-memo__calendar" role="dialog" aria-label={t("studyPickup.memoCalendarTitle")}>
      <div className="home-memo__calendar-head">
        <button
          type="button"
          className="home-memo__calendar-nav v4-btn-tap"
          aria-label={t("studyPickup.memoCalendarPrev")}
          onClick={() => {
            const next = new Date(year, month - 1, 1);
            setYear(next.getFullYear());
            setMonth(next.getMonth());
          }}
        >
          ‹
        </button>
        <p className="home-memo__calendar-month">{monthLabel}</p>
        <button
          type="button"
          className="home-memo__calendar-nav v4-btn-tap"
          aria-label={t("studyPickup.memoCalendarNext")}
          onClick={() => {
            const next = new Date(year, month + 1, 1);
            setYear(next.getFullYear());
            setMonth(next.getMonth());
          }}
        >
          ›
        </button>
      </div>
      <div className="home-memo__calendar-week">
        {weekdays.map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className="home-memo__calendar-grid">
        {cells.map((day, index) =>
          day == null ? (
            <span key={`empty-${index}`} />
          ) : (
            <button
              key={`${year}-${month}-${day}`}
              type="button"
              className={`home-memo__calendar-day v4-btn-tap${
                value === toDateValue(year, month, day)
                  ? " home-memo__calendar-day--selected"
                  : ""
              }`}
              onClick={() => onPick(toDateValue(year, month, day))}
            >
              {day}
            </button>
          )
        )}
      </div>
      <button
        type="button"
        className="home-memo__calendar-close v4-btn-tap"
        onClick={onClose}
      >
        {t("studyPickup.memoClose")}
      </button>
    </div>
  );
}
