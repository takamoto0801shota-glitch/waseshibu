import { en } from "./messages/en";
import { ja } from "./messages/ja";
import type { Locale, MessageTree, TranslationParams } from "./types";

const messages: Record<Locale, MessageTree> = { ja, en };

let currentLocale: Locale = "ja";

export function setI18nLocale(locale: Locale): void {
  currentLocale = locale;
}

export function getI18nLocale(): Locale {
  return currentLocale;
}

function getNested(tree: MessageTree, path: string): string | undefined {
  const parts = path.split(".");
  let current: string | MessageTree | undefined = tree;
  for (const part of parts) {
    if (current == null || typeof current === "string") return undefined;
    current = current[part];
  }
  return typeof current === "string" ? current : undefined;
}

function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, key: string) => {
    const value = params[key];
    return value === undefined ? `{${key}}` : String(value);
  });
}

export function translate(
  key: string,
  params?: TranslationParams,
  locale?: Locale
): string {
  const loc = locale ?? currentLocale;
  const value =
    getNested(messages[loc], key) ??
    getNested(messages.ja, key) ??
    key;
  return interpolate(value, params);
}

export function translateMode(
  mode: string,
  locale?: Locale
): string {
  return translate(`mode.${mode}`, undefined, locale);
}

export function translateTension(
  tension: string | null | undefined,
  locale?: Locale
): string {
  if (!tension) return translate("common.tapToChoose", undefined, locale);
  return translate(`tension.${tension}`, undefined, locale);
}

export { messages };
