import test from "node:test";
import assert from "node:assert/strict";
import { getRangeForBarrelCount } from "../Behavior Pack/scripts/cannon/range.js";

test("additional barrel sections increase the in-game travel budget", () => {
  assert.ok(getRangeForBarrelCount(4) > getRangeForBarrelCount(1));
});

test("range is capped at the configured barrel count and distance", () => {
  assert.equal(getRangeForBarrelCount(999), 268);
  assert.equal(getRangeForBarrelCount(30), 268);
});

test("invalid and negative barrel counts safely produce the base distance", () => {
  assert.equal(getRangeForBarrelCount(-3), 28);
  assert.equal(getRangeForBarrelCount(Number.NaN), 28);
});

test("supports a custom tuning profile", () => {
  assert.equal(getRangeForBarrelCount(3, { baseDistance: 10, distancePerBarrel: 5, maxBarrels: 4, maxDistance: 40 }), 25);
});
