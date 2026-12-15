export type Locale = "ja" | "en";

export const LOCALES: Locale[] = ["ja", "en"];

export const LOCALE_STORAGE_KEY = "astrofocus_locale";

export type TranslationParams = Record<string, string | number>;

export type MessageTree = {
  [key: string]: string | MessageTree;
};
