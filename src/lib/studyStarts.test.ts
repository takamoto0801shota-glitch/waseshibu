import assert from "node:assert/strict";
import {
  mergeStudyStartsById,
  pickupStudyStartId,
} from "./studyStarts";

const first = {
  id: "pickup:2026-12-23:19:00",
  startedAt: "2026-12-23T11:02:00.000Z",
  date: "2026-12-23",
  content: "数学のワーク",
  subjectId: "math",
  scheduledClock: "19:00",
};

const duplicateTap = {
  ...first,
  startedAt: "2026-12-23T11:02:08.000Z",
  content: "別の内容",
};

assert.equal(
  pickupStudyStartId({
    targetDate: "2026-12-23",
    hour: 19,
    minute: 0,
  }),
  "pickup:2026-12-23:19:00"
);

const merged = mergeStudyStartsById([first], [duplicateTap]);
assert.equal(merged.length, 1);
assert.equal(merged[0]?.startedAt, first.startedAt);
assert.equal(merged[0]?.content, first.content);

const other = {
  id: "break:abc",
  startedAt: "2026-12-22T10:00:00.000Z",
  date: "2026-12-22",
  content: "英語",
};
const two = mergeStudyStartsById([first], [other]);
assert.equal(two.length, 2);

console.log("studyStarts.test.ts ok");
