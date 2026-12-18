export type IncompleteField = "day" | "time" | "tasks";

/** 予約カードの未入力フィールド（テスト・UI共有） */
export function pickupIncompleteFields(input: {
  hasDay: boolean;
  hasTime: boolean;
  hasTasks: boolean;
}): IncompleteField[] {
  const fields: IncompleteField[] = [];
  if (!input.hasDay) fields.push("day");
  if (!input.hasTime) fields.push("time");
  if (!input.hasTasks) fields.push("tasks");
  return fields;
}
