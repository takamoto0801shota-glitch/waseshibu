"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "@/components/LocaleProvider";
import { emitTapFeedback } from "@/lib/feedback/emitV4Event";
import { MAX_AGE, MIN_AGE } from "@/lib/age";

const ITEM_HEIGHT = 52;
const VISIBLE_ROWS = 5;

interface AgePickerProps {
  value: number | null;
  onChange: (age: number) => void;
}

function defaultAge(): number {
  return MIN_AGE;
}

export function AgePicker({ value, onChange }: AgePickerProps) {
  const { t } = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollEndTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isProgrammaticScroll = useRef(false);
  const lastEmitted = useRef<number | null>(value);

  const ages = useMemo(
    () => Array.from({ length: MAX_AGE - MIN_AGE + 1 }, (_, i) => MIN_AGE + i),
    []
  );

  const selectedAge = value ?? defaultAge();
  const padCount = Math.floor(VISIBLE_ROWS / 2);

  const scrollToAge = useCallback(
    (age: number, smooth = false) => {
      const el = scrollRef.current;
      if (!el) return;
      const index = ages.indexOf(age);
      if (index < 0) return;
      isProgrammaticScroll.current = true;
      el.scrollTo({
        top: index * ITEM_HEIGHT,
        behavior: smooth ? "smooth" : "auto",
      });
      window.setTimeout(() => {
        isProgrammaticScroll.current = false;
      }, smooth ? 280 : 0);
    },
    [ages]
  );

  const emitAgeFromScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el || isProgrammaticScroll.current) return;
    const index = Math.round(el.scrollTop / ITEM_HEIGHT);
    const clamped = Math.max(0, Math.min(index, ages.length - 1));
    const age = ages[clamped];
    if (age !== lastEmitted.current) {
      lastEmitted.current = age;
      emitTapFeedback("light");
      onChange(age);
    }
  }, [ages, onChange]);

  useEffect(() => {
    lastEmitted.current = value;
  }, [value]);

  useEffect(() => {
    if (value != null) return;
    const initial = defaultAge();
    lastEmitted.current = initial;
    onChange(initial);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 初回のみデフォルト年齢を確定
  }, []);

  useEffect(() => {
    scrollToAge(value ?? defaultAge());
  }, [value, scrollToAge]);

  const handleScroll = () => {
    if (isProgrammaticScroll.current) return;
    if (scrollEndTimer.current) clearTimeout(scrollEndTimer.current);
    scrollEndTimer.current = setTimeout(emitAgeFromScroll, 80);
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScrollEnd = () => emitAgeFromScroll();
    el.addEventListener("scrollend", onScrollEnd);
    return () => {
      el.removeEventListener("scrollend", onScrollEnd);
      if (scrollEndTimer.current) clearTimeout(scrollEndTimer.current);
    };
  }, [emitAgeFromScroll]);

  return (
    <div className="age-wheel" style={{ ["--age-item-h" as string]: `${ITEM_HEIGHT}px` }}>
      <div className="age-wheel-frame" aria-hidden>
        <div className="age-wheel-highlight" />
        <div className="age-wheel-fade age-wheel-fade--top" />
        <div className="age-wheel-fade age-wheel-fade--bottom" />
      </div>

      <div
        ref={scrollRef}
        className="age-wheel-scroll"
        onScroll={handleScroll}
        role="listbox"
        aria-label={t("onboarding.chooseAge")}
        aria-activedescendant={`age-option-${selectedAge}`}
        tabIndex={0}
      >
        {Array.from({ length: padCount }).map((_, i) => (
          <div key={`pad-top-${i}`} className="age-wheel-pad" aria-hidden />
        ))}
        {ages.map((age) => {
          const isSelected = age === selectedAge;
          return (
            <div
              key={age}
              id={`age-option-${age}`}
              role="option"
              aria-selected={isSelected}
              className={`age-wheel-item${isSelected ? " age-wheel-item--selected" : ""}`}
            >
              <span className="age-wheel-number">{age}</span>
              {isSelected ? (
                <span className="age-wheel-unit">{t("common.ageUnit")}</span>
              ) : null}
            </div>
          );
        })}
        {Array.from({ length: padCount }).map((_, i) => (
          <div key={`pad-bottom-${i}`} className="age-wheel-pad" aria-hidden />
        ))}
      </div>
    </div>
  );
}
