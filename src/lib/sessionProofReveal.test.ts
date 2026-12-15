import assert from "node:assert/strict";
import {
  SESSION_PROOF_DONE_AT_MS,
  SESSION_PROOF_RESULT_AT_MS,
  sessionProofPhaseAt,
} from "./sessionProofReveal";

assert.equal(sessionProofPhaseAt(0), "streak");
assert.equal(sessionProofPhaseAt(SESSION_PROOF_RESULT_AT_MS - 1), "streak");
assert.equal(sessionProofPhaseAt(SESSION_PROOF_RESULT_AT_MS), "result");
assert.equal(sessionProofPhaseAt(SESSION_PROOF_DONE_AT_MS - 1), "result");
assert.equal(sessionProofPhaseAt(SESSION_PROOF_DONE_AT_MS), "done");
assert.equal(SESSION_PROOF_DONE_AT_MS, 3000);

console.log("ok: sessionProofReveal timing");
