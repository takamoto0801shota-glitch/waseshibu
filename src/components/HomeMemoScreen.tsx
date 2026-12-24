"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "@/components/LocaleProvider";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import { loadHomeMemo, saveHomeMemo } from "@/lib/homeMemo";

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

export function HomeMemoScreen({ open, onClose }: HomeMemoScreenProps) {
  const { t } = useTranslation();
  const [mounted, setMounted] = useState(false);
  const [text, setText] = useState("");
  const [tool, setTool] = useState<MemoTool>("write");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef<string | null>(null);
  const textRef = useRef("");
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
    setText(memo.text);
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
    });
  };

  const close = () => {
    persist();
    emitTapFeedback("light");
    onClose();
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
