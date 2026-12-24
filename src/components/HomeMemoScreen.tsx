"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "@/components/LocaleProvider";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import {
  createHomeMemoDueBlock,
  createHomeMemoListBlock,
  loadHomeMemo,
  parseLocalDateTime,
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

function formatDueParts(
  dueAt: string,
  locale: string
): { dateLabel: string; timeLabel: string } {
  const date = parseLocalDateTime(dueAt);
  if (!date) return { dateLabel: dueAt, timeLabel: "" };
  const localeTag = locale === "en" ? "en-US" : "ja-JP";
  return {
    dateLabel: new Intl.DateTimeFormat(localeTag, {
      month: "short",
      day: "numeric",
      weekday: "short",
    }).format(date),
    timeLabel: new Intl.DateTimeFormat(localeTag, {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(date),
  };
}

export function HomeMemoScreen({ open, onClose }: HomeMemoScreenProps) {
  const { t, locale } = useTranslation();
  const [mounted, setMounted] = useState(false);
  const [text, setText] = useState("");
  const [blocks, setBlocks] = useState<HomeMemoBlock[]>([]);
  const [tool, setTool] = useState<MemoTool>("write");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef<string | null>(null);
  const textRef = useRef("");
  const blocksRef = useRef<HomeMemoBlock[]>([]);
  const drawingActiveRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const memo = loadHomeMemo();
    textRef.current = memo.text;
    drawingRef.current = memo.drawing;
    blocksRef.current = memo.blocks;
    setText(memo.text);
    setBlocks(memo.blocks);
    setTool("write");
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
      drawing: drawingRef.current,
      blocks: blocksRef.current,
    });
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
    updateBlocks([...blocksRef.current, createHomeMemoListBlock()]);
  };

  const addDue = () => {
    emitTapFeedback("study");
    setTool("write");
    updateBlocks([...blocksRef.current, createHomeMemoDueBlock()]);
  };

  const replaceBlock = (id: string, next: HomeMemoBlock) => {
    updateBlocks(blocksRef.current.map((block) => (block.id === id ? next : block)));
  };

  const removeBlock = (id: string) => {
    emitTapFeedback("light");
    updateBlocks(blocksRef.current.filter((block) => block.id !== id));
  };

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
      <div className="home-memo__page">
        <textarea
          className="home-memo__text"
          value={text}
          onChange={(event) => {
            const next = event.target.value;
            textRef.current = next;
            setText(next);
            persist();
          }}
          placeholder={t("studyPickup.memoPlaceholder")}
          aria-label={t("studyPickup.memoTextAria")}
          readOnly={tool === "draw"}
        />
        <div
          className={`home-memo__blocks${
            tool === "draw" ? " home-memo__blocks--draw" : ""
          }`}
        >
          {blocks.map((block) =>
            block.type === "list" ? (
              <MemoListCard
                key={block.id}
                block={block}
                onChange={(next) => replaceBlock(block.id, next)}
                onRemove={() => removeBlock(block.id)}
              />
            ) : (
              <MemoDueCard
                key={block.id}
                block={block}
                locale={locale}
                onChange={(next) => replaceBlock(block.id, next)}
                onRemove={() => removeBlock(block.id)}
              />
            )
          )}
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
      </div>
    </div>
  );

  return createPortal(screen, document.body);
}

function MemoListCard({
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
    <section className="home-memo__card home-memo__card--list">
      <div className="home-memo__card-head">
        <h3 className="home-memo__card-title">{t("studyPickup.memoListTitle")}</h3>
        <button
          type="button"
          className="home-memo__card-remove v4-btn-tap"
          aria-label={t("studyPickup.memoListRemove")}
          onClick={onRemove}
        >
          {t("studyPickup.memoBlockRemove")}
        </button>
      </div>
      <ul className="home-memo__list">
        {block.items.map((item, index) => (
          <li key={`${block.id}-${index}`} className="home-memo__list-row">
            <span className="home-memo__bullet" aria-hidden>
              •
            </span>
            <input
              className="home-memo__list-input"
              value={item}
              placeholder={t("studyPickup.memoListItemPlaceholder")}
              aria-label={t("studyPickup.memoListItemAria", { n: index + 1 })}
              onChange={(event) => {
                const items = [...block.items];
                items[index] = event.target.value;
                onChange({ ...block, items });
              }}
            />
            <button
              type="button"
              className="home-memo__item-remove v4-btn-tap"
              aria-label={t("studyPickup.memoListRemoveItem", { n: index + 1 })}
              onClick={() => {
                const items = block.items.filter((_, itemIndex) => itemIndex !== index);
                onChange({ ...block, items: items.length > 0 ? items : [""] });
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

function MemoDueCard({
  block,
  locale,
  onChange,
  onRemove,
}: {
  block: HomeMemoDueBlock;
  locale: string;
  onChange: (next: HomeMemoDueBlock) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const due = formatDueParts(block.dueAt, locale);
  return (
    <section className="home-memo__card home-memo__card--due">
      <div className="home-memo__card-head">
        <p className="home-memo__due-kicker">{t("studyPickup.memoDueLabel")}</p>
        <button
          type="button"
          className="home-memo__card-remove v4-btn-tap"
          aria-label={t("studyPickup.memoDueRemove")}
          onClick={onRemove}
        >
          {t("studyPickup.memoBlockRemove")}
        </button>
      </div>
      <p className="home-memo__due-date">{due.dateLabel}</p>
      <p className="home-memo__due-time">{due.timeLabel}</p>
      <input
        className="home-memo__due-title"
        value={block.title}
        placeholder={t("studyPickup.memoDueTitlePlaceholder")}
        aria-label={t("studyPickup.memoDueTitleAria")}
        onChange={(event) => onChange({ ...block, title: event.target.value })}
      />
      <input
        className="home-memo__due-input"
        type="datetime-local"
        value={block.dueAt}
        aria-label={t("studyPickup.memoDueInputAria")}
        onChange={(event) => {
          if (!event.target.value) return;
          onChange({ ...block, dueAt: event.target.value });
        }}
      />
    </section>
  );
}
