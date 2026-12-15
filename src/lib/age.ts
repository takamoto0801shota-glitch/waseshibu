export const MIN_AGE = 0;
export const MAX_AGE = 100;

export function normalizeAge(
  value: number | string | null | undefined
): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : parseInt(String(value).trim(), 10);
  if (!Number.isFinite(n)) return null;
  return Math.round(n);
}

export function hasValidAge(age: number | string | null | undefined): boolean {
  const n = normalizeAge(age);
  return n !== null && n >= MIN_AGE && n <= MAX_AGE;
}
