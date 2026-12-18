import assert from "node:assert/strict";
import {
  clampStudySplitVisualTop,
  commitStudySplitVisualTop,
  seedStudySplitVisualTops,
} from "./visualLayout";

assert.equal(clampStudySplitVisualTop(-10, 400, 48), 0);
assert.equal(clampStudySplitVisualTop(999, 400, 48), 352);
assert.equal(clampStudySplitVisualTop(100, 400, 48), 100);
assert.equal(clampStudySplitVisualTop(NaN, 400, 48), 0);

const even = seedStudySplitVisualTops(["a", "b", "c"], {}, 400, 40);
assert.equal(even.a, 0);
assert.equal(even.b, 180);
assert.equal(even.c, 360);

const single = seedStudySplitVisualTops(["only"], {}, 400, 40);
assert.equal(single.only, 360 * 0.12);

const kept = seedStudySplitVisualTops(
  ["a", "b", "c"],
  { a: 20, b: 100 },
  400,
  40
);
assert.equal(kept.a, 20);
assert.equal(kept.b, 100);
assert.ok((kept.c ?? -1) >= 140);
assert.equal(kept.c, clampStudySplitVisualTop(kept.c!, 400, 40));

const committed = commitStudySplitVisualTop(100, 50, 400, 40);
assert.equal(committed, 150);
assert.equal(commitStudySplitVisualTop(100, 999, 400, 40), 360);

console.log("studySplit/visualLayout.test.ts ok");
