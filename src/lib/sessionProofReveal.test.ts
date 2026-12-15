import assert from "node:assert/strict";
import { sessionProofPhaseAt } from "./sessionProofReveal";

assert.equal(sessionProofPhaseAt(0), "result");
assert.equal(sessionProofPhaseAt(5000), "result");

console.log("ok: sessionProofReveal timing");
