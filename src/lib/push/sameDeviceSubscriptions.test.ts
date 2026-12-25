import assert from "node:assert/strict";
import {
  pushSubscriptionDeviceKey,
  selectStaleSameDeviceSubscriptionIds,
} from "./sameDeviceSubscriptions";

const iphone266 =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6.1 Mobile/15E148 Safari/604.1";
const iphone272 =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1";
const mac265 =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.5.2 Safari/605.1.15";
const mac273 =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Safari/605.1.15";

assert.equal(pushSubscriptionDeviceKey(iphone272), "iphone");
assert.equal(pushSubscriptionDeviceKey(iphone266), "iphone");
assert.equal(pushSubscriptionDeviceKey(mac273), "macintosh");
assert.equal(pushSubscriptionDeviceKey(mac265), "macintosh");
assert.equal(pushSubscriptionDeviceKey(""), null);
assert.equal(pushSubscriptionDeviceKey(null), null);

const rows = [
  { id: "keep-iphone", endpoint: "https://web.push.apple.com/current", user_agent: iphone272 },
  { id: "old-iphone-a", endpoint: "https://web.push.apple.com/old-a", user_agent: iphone266 },
  { id: "old-iphone-b", endpoint: "https://web.push.apple.com/old-b", user_agent: iphone272 },
  { id: "mac-a", endpoint: "https://web.push.apple.com/mac-a", user_agent: mac265 },
  { id: "mac-b", endpoint: "https://web.push.apple.com/mac-b", user_agent: mac273 },
];

assert.deepEqual(
  selectStaleSameDeviceSubscriptionIds({
    rows,
    currentEndpoint: "https://web.push.apple.com/current",
    currentUserAgent: iphone272,
  }).sort(),
  ["old-iphone-a", "old-iphone-b"]
);

assert.deepEqual(
  selectStaleSameDeviceSubscriptionIds({
    rows,
    currentEndpoint: "https://web.push.apple.com/mac-b",
    currentUserAgent: mac273,
  }).sort(),
  ["mac-a"]
);

assert.deepEqual(
  selectStaleSameDeviceSubscriptionIds({
    rows,
    currentEndpoint: "https://web.push.apple.com/current",
    currentUserAgent: "",
  }),
  []
);

assert.equal(
  selectStaleSameDeviceSubscriptionIds({
    rows,
    currentEndpoint: "https://web.push.apple.com/current",
    currentUserAgent: iphone272,
  }).includes("keep-iphone"),
  false
);

console.log("sameDeviceSubscriptions tests passed");
