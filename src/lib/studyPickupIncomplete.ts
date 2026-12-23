export type IncompleteField = "day" | "time" | "subject" | "content";

/** 予約カードの未入力フィールド（テスト・UI共有） */
export function pickupIncompleteFields(input: {
  hasDay: boolean;
  hasTime: boolean;
  hasSubject: boolean;
  hasContent: boolean;
}): IncompleteField[] {
  const fields: IncompleteField[] = [];
  if (!input.hasDay) fields.push("day");
  if (!input.hasTime) fields.push("time");
  if (!input.hasContent) fields.push("content");
  if (input.hasContent && !input.hasSubject) fields.push("subject");
  return fields;
}
