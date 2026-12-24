"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { HomeMemoScreen } from "@/components/HomeMemoScreen";
import { useTranslation } from "@/components/LocaleProvider";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";

const HIDDEN_PATHS = [
  "/onboarding",
  "/setup-push",
  "/push-minimal",
  "/menu",
  "/session",
  "/complete",
  "/records/voyage",
  "/records/cosmos",
  "/cosmos",
  "/break",
  "/book-next",
  "/study",
  "/login",
  "/auth",
  "/big-bang",
  "/pickup-complete",
];

const PRESS_MS = 180;

function IconMenu() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      aria-hidden
    >
      <path d="M4 7h16" />
      <path d="M4 12h16" />
      <path d="M4 17h16" />
    </svg>
  );
}

/**
 * 右上三本バー。記録／設定の二択メニュー。
 * 押した感は左上ホーム／言語切替と同じ（触覚 + 縮み）。
 */
export function AppMenuHost() {
  const pathname = usePathname();
  const { t } = useTranslation();
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [memoOpen, setMemoOpen] = useState(false);
  const [triggerPressed, setTriggerPressed] = useState(false);
  const [itemPressed, setItemPressed] = useState<string | null>(null);

  const hidden = HIDDEN_PATHS.some((p) => pathname.startsWith(p));

  useEffect(() => {
    setOpen(false);
    setItemPressed(null);
  }, [pathname]);

  useEffect(() => {
    if (!triggerPressed) return;
    const id = window.setTimeout(() => setTriggerPressed(false), PRESS_MS);
    return () => window.clearTimeout(id);
  }, [triggerPressed]);

  useEffect(() => {
    if (!itemPressed) return;
    const id = window.setTimeout(() => setItemPressed(null), PRESS_MS);
    return () => window.clearTimeout(id);
  }, [itemPressed]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const root = rootRef.current;
      if (!root) return;
      if (event.target instanceof Node && !root.contains(event.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (hidden) return null;

  const items = [
    {
      href: "/records",
      label: t("common.records"),
      active: pathname.startsWith("/records"),
    },
    {
      href: "/mypage",
      label: t("common.settings"),
      active: pathname.startsWith("/mypage"),
    },
  ];

  const openMemo = () => {
    emitTapFeedback("light");
    setItemPressed("memo");
    setOpen(false);
    setMemoOpen(true);
  };

  const pressTrigger = () => {
    emitTapFeedback("light");
    setTriggerPressed(true);
    setOpen((value) => !value);
  };

  const pressItem = (href: string) => {
    emitTapFeedback("light");
    setItemPressed(href);
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="app-menu">
      <button
        type="button"
        className={`app-menu__trigger v4-btn-tap${
          open ? " app-menu__trigger--open" : ""
        }${triggerPressed ? " app-menu__trigger--pressed" : ""}`}
        aria-label={t("common.openMenu")}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={pressTrigger}
      >
        <IconMenu />
      </button>

      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label={t("common.menu")}
          className="app-menu__panel"
        >
          {items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              role="menuitem"
              className={`app-menu__item v4-btn-tap${
                item.active ? " app-menu__item--active" : ""
              }${itemPressed === item.href ? " app-menu__item--pressed" : ""}`}
              onClick={() => pressItem(item.href)}
            >
              {item.label}
            </Link>
          ))}
          <button
            type="button"
            role="menuitem"
            className={`app-menu__item v4-btn-tap${
              itemPressed === "memo" ? " app-menu__item--pressed" : ""
            }`}
            onClick={openMemo}
          >
            {t("common.memo")}
          </button>
        </div>
      ) : null}
      <HomeMemoScreen open={memoOpen} onClose={() => setMemoOpen(false)} />
    </div>
  );
}
