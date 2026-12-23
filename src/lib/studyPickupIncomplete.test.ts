import assert from "node:assert/strict";
import { pickupIncompleteFields } from "./studyPickupIncomplete";

assert.deepEqual(
  pickupIncompleteFields({
    hasDay: false,
    hasTime: false,
    hasSubject: false,
    hasContent: false,
  }),
  ["day", "time", "content"]
);

assert.deepEqual(
  pickupIncompleteFields({
    hasDay: true,
    hasTime: true,
    hasSubject: true,
    hasContent: true,
  }),
  []
);

assert.deepEqual(
  pickupIncompleteFields({
    hasDay: true,
    hasTime: false,
    hasSubject: true,
    hasContent: true,
  }),
  ["time"]
);

assert.deepEqual(
  pickupIncompleteFields({
    hasDay: true,
    hasTime: true,
    hasSubject: false,
    hasContent: true,
  }),
  ["subject"]
);

assert.deepEqual(
  pickupIncompleteFields({
    hasDay: true,
    hasTime: true,
    hasSubject: false,
    hasContent: false,
  }),
  ["content"]
);

console.log("studyPickupIncomplete.test.ts ok");
