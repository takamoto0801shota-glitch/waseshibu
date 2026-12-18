import assert from "node:assert/strict";
import {
  clearStudySplitState,
  hasSavedStudySplitPlan,
  loadStudySplitState,
  saveStudySplitState,
} from "./storage";

const mem = new Map<string, string>();
const storage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => {
    mem.set(k, v);
  },
  removeItem: (k: string) => {
    mem.delete(k);
  },
};

(globalThis as { window?: unknown }).window = globalThis;
(globalThis as { localStorage?: typeof storage }).localStorage = storage;

clearStudySplitState();
assert.equal(hasSavedStudySplitPlan("u1"), false);

saveStudySplitState({
  userId: "u1",
  sessionStartedAt: null,
  updatedAt: 1,
  rows: [
    {
      id: "r1",
      durationMinutes: 40,
      fireAtMs: 0,
      kind: "study",
      subjectId: "math",
      customSubject: "",
    },
  ],
});

assert.equal(hasSavedStudySplitPlan("u1"), true);
assert.equal(hasSavedStudySplitPlan("other"), false);

const loaded = loadStudySplitState("u1");
assert.ok(loaded);
assert.equal(loaded.sessionStartedAt, null);
assert.equal(loaded.rows.length, 1);
// 空き調整廃止: gap は常に 0（旧データも読み込み時に落とす）
assert.equal(loaded.rows[0]?.gapBeforeMinutes, 0);

saveStudySplitState({
  ...loaded,
  rows: [{ ...loaded.rows[0]!, gapBeforeMinutes: 12 }],
  updatedAt: 3,
});
assert.equal(loadStudySplitState("u1")?.rows[0]?.gapBeforeMinutes, 0);

// 別セッション開始後も同じプランが読める（セッション紐づけなし）
saveStudySplitState({
  ...loaded,
  sessionStartedAt: 999,
  updatedAt: 2,
});
const again = loadStudySplitState("u1");
assert.ok(again);
assert.equal(again.sessionStartedAt, 999);
assert.equal(again.rows[0]?.id, "r1");

clearStudySplitState();
assert.equal(hasSavedStudySplitPlan("u1"), false);

console.log("studySplit/storage.test.ts ok");
