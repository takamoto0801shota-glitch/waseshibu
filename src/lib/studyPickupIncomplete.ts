export type IncompleteField = "day" | "custom" | "time" | "tasks";

/** 予約カードの未入力フィールド（テスト・UI共有） */
export function pickupIncompleteFields(input: {
  hasDay: boolean;
  hasCustom: boolean;
  hasTime: boolean;
  hasTasks: boolean;
}): IncompleteField[] {
  const fields: IncompleteField[] = [];
  if (!input.hasDay) fields.push("day");
  if (!input.hasCustom) fields.push("custom");
  if (!input.hasTime) fields.push("time");
  if (!input.hasTasks) fields.push("tasks");
  return fields;
}
