import assert from "node:assert/strict";
import { buildStudySplitEndNotifications } from "./endNotify";
import { sanitizeStudySplitRows } from "./model";
import type { StudySplitRow } from "./types";

const sessionStart = Date.UTC(2026, 11, 15, 10, 0, 0);

const copy = {
  studyEndedTitle: (n: number, subject: string) =>
    `${n}分間（“${subject}”）経過しました`,
  studyEndedTitleGeneric: (n: number) => `${n}分間の勉強が終わりました`,
  studyEndedBodyWithBreak: (n: number) =>
    `お疲れ様です！${n}分間の休憩に入りましょう`,
  studyEndedBodyNoBreak:
    "お疲れ様です！このまま続けますか？それとも休憩に入りますか？どちらも設定できます",
  breakEndedTitle: (n: number) => `${n}分間の休憩が終わりました`,
  breakEndedBodyWithStudy: (subject: string, n: number) =>
    `次は「${subject}」です。ゆっくり戻って、${n}分間やってみましょう`,
  breakEndedBodyStudyGeneric: (n: number) =>
    `休憩おつかれさま。次の勉強（${n}分間）に戻りましょう`,
  breakEndedBodyNoNext:
    "休憩おつかれさま。このまま続けるか、予定を見直せます",
};

function rows(raw: StudySplitRow[]) {
  return sanitizeStudySplitRows(raw, sessionStart);
}

const withBreak = rows([
  {
    id: "s1",
    durationMinutes: 40,
    fireAtMs: 0,
    kind: "study",
    subjectId: "math",
    customSubject: "",
  },
  {
    id: "b1",
    durationMinutes: 10,
    fireAtMs: 0,
    kind: "break",
    subjectId: null,
    customSubject: "",
  },
  {
    id: "s2",
    durationMinutes: 30,
    fireAtMs: 0,
    kind: "study",
    subjectId: null,
    customSubject: "英語",
  },
]);

const planned = buildStudySplitEndNotifications({
  rows: withBreak,
  resolveSubject: (row) =>
    row.customSubject.trim() ||
    (row.subjectId === "math" ? "数学" : ""),
  copy,
  nowMs: sessionStart,
});

assert.equal(planned.length, 3);
assert.equal(planned[0]?.kind, "study");
assert.equal(planned[0]?.atMs, sessionStart + 40 * 60_000);
assert.equal(planned[0]?.title, "40分間（“数学”）経過しました");
assert.equal(
  planned[0]?.body,
  "お疲れ様です！10分間の休憩に入りましょう"
);

assert.equal(planned[1]?.kind, "break");
assert.equal(planned[1]?.atMs, sessionStart + 50 * 60_000);
assert.equal(planned[1]?.title, "10分間の休憩が終わりました");
assert.match(planned[1]?.body ?? "", /英語/);

assert.equal(planned[2]?.kind, "study");
assert.equal(planned[2]?.atMs, sessionStart + 80 * 60_000);
assert.equal(
  planned[2]?.body,
  "お疲れ様です！このまま続けますか？それとも休憩に入りますか？どちらも設定できます"
);

const noBreak = rows([
  {
    id: "only",
    durationMinutes: 40,
    fireAtMs: 0,
    kind: "study",
    subjectId: null,
    customSubject: "物理",
  },
]);
const onlyStudy = buildStudySplitEndNotifications({
  rows: noBreak,
  resolveSubject: (row) => row.customSubject,
  copy,
  nowMs: sessionStart,
});
assert.equal(onlyStudy.length, 1);
assert.equal(onlyStudy[0]?.title, "40分間（“物理”）経過しました");
assert.equal(onlyStudy[0]?.body, copy.studyEndedBodyNoBreak);

// 過去の終了はスキップ
const past = buildStudySplitEndNotifications({
  rows: withBreak,
  resolveSubject: () => "数学",
  copy,
  nowMs: sessionStart + 90 * 60_000,
});
assert.equal(past.length, 0);

// 空き時間があっても通知はブロック終了（gap 込みの fireAt + duration）
const gapPlan = rows([
  {
    id: "gs",
    durationMinutes: 30,
    gapBeforeMinutes: 10,
    fireAtMs: 0,
    kind: "study",
    subjectId: "math",
    customSubject: "",
  },
  {
    id: "gb",
    durationMinutes: 5,
    gapBeforeMinutes: 20,
    fireAtMs: 0,
    kind: "break",
    subjectId: null,
    customSubject: "",
  },
]);
const gapNotes = buildStudySplitEndNotifications({
  rows: gapPlan,
  resolveSubject: () => "数学",
  copy,
  nowMs: sessionStart,
});
assert.equal(gapNotes[0]?.atMs, sessionStart + (10 + 30) * 60_000);
assert.equal(gapNotes[1]?.atMs, sessionStart + (10 + 30 + 20 + 5) * 60_000);

console.log("studySplit/endNotify.test.ts ok");