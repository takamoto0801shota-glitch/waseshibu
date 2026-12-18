import assert from "node:assert/strict";
import { pickupIncompleteFields } from "./studyPickupIncomplete";

assert.deepEqual(
  pickupIncompleteFields({
    hasDay: false,
    hasTime: false,
    hasTasks: false,
  }),
  ["day", "time", "tasks"]
);

assert.deepEqual(
  pickupIncompleteFields({
    hasDay: true,
    hasTime: true,
    hasTasks: true,
  }),
  []
);

assert.deepEqual(
  pickupIncompleteFields({
    hasDay: true,
    hasTime: false,
    hasTasks: true,
  }),
  ["time"]
);

assert.deepEqual(
  pickupIncompleteFields({
    hasDay: true,
    hasTime: true,
    hasTasks: false,
  }),
  ["tasks"]
);

console.log("studyPickupIncomplete.test.ts ok");
