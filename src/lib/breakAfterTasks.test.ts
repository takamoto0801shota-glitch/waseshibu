import assert from "node:assert/strict";
import {
  afterTaskGap,
  fillOtherSubjectWhenEmpty,
  hasBookableAfterTaskRows,
} from "./breakAfterTasks";

const textOnly = [{ subjectId: null, text: "ワーク" }];
const complete = [{ subjectId: "math", text: "ワーク" }];
const empty = [{ subjectId: null, text: "" }];

assert.equal(hasBookableAfterTaskRows(textOnly, true), true);
assert.equal(hasBookableAfterTaskRows(textOnly, false), false);
assert.equal(hasBookableAfterTaskRows(complete, false), true);
assert.equal(afterTaskGap(empty, true), "content");
assert.equal(afterTaskGap(textOnly, false), "subject");
assert.equal(afterTaskGap(textOnly, true), null);

const filled = fillOtherSubjectWhenEmpty(textOnly, true);
assert.equal(filled[0]?.subjectId, "__other__");
assert.equal(filled[0]?.text, "ワーク");

console.log("breakAfterTasks.test.ts ok");
