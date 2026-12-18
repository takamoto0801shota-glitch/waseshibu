import assert from "node:assert/strict";
import { pickupIncompleteFields } from "./studyPickupIncomplete";

assert.deepEqual(
  pickupIncompleteFields({
    hasDay: false,
    hasCustom: false,
    hasTime: false,
    hasTasks: false,
  }),
  ["day", "custom", "time", "tasks"]
);

assert.deepEqual(
  pickupIncompleteFields({
    hasDay: true,
    hasCustom: false,
    hasTime: true,
    hasTasks: true,
  }),
  ["custom"]
);

assert.deepEqual(
  pickupIncompleteFields({
    hasDay: true,
    hasCustom: true,
    hasTime: true,
    hasTasks: true,
  }),
  []
);

assert.deepEqual(
  pickupIncompleteFields({
    hasDay: true,
    hasCustom: true,
    hasTime: false,
    hasTasks: true,
  }),
  ["time"]
);

console.log("studyPickupIncomplete.test.ts ok");
