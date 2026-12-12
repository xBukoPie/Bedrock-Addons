import test from "node:test";
import assert from "node:assert/strict";
import { inspectCannon } from "../Behavior Pack/scripts/cannon/assembly.js";

const ids = {
  breech: "bvc:steel_sliding_breech",
  chamber: "bvc:steel_cannon_chamber",
  barrel: "bvc:steel_cannon_barrel",
  muzzle: "bvc:steel_cannon_end",
};

function makeReader(parts) {
  const map = new Map(Object.entries(parts));
  return ({ x, y, z }) => map.get(`${x},${y},${z}`) ?? "minecraft:air";
}

const origin = { x: 0, y: 64, z: 0 };
const scan = (parts, extra = {}) => inspectCannon({
  breechPosition: origin,
  facing: "east",
  readTypeId: makeReader(parts),
  ...extra,
});

test("accepts a breech followed by one or more barrels", () => {
  const result = scan({ "0,64,0": ids.breech, "1,64,0": ids.barrel, "2,64,0": ids.barrel });
  assert.equal(result.valid, true);
  assert.equal(result.barrels, 2);
});

test("accepts chambers before barrels and an optional muzzle", () => {
  const result = scan({
    "0,64,0": ids.breech,
    "1,64,0": ids.chamber,
    "2,64,0": ids.chamber,
    "3,64,0": ids.barrel,
    "4,64,0": ids.muzzle,
  });
  assert.equal(result.valid, true);
  assert.equal(result.chambers, 2);
  assert.equal(result.barrels, 1);
  assert.deepEqual(result.muzzlePosition, { x: 4, y: 64, z: 0 });
});

test("rejects a chamber placed after the barrel sequence starts", () => {
  const result = scan({ "0,64,0": ids.breech, "1,64,0": ids.barrel, "2,64,0": ids.chamber });
  assert.equal(result.valid, false);
  assert.equal(result.reason, "chamber-after-barrel");
  assert.equal(result.barrels, 1);
});

test("rejects an assembly without a barrel", () => {
  const result = scan({ "0,64,0": ids.breech, "1,64,0": ids.chamber });
  assert.equal(result.valid, false);
  assert.equal(result.reason, "incomplete-assembly");
});

test("enforces configured chamber and barrel limits", () => {
  const tooManyChambers = scan({ "0,64,0": ids.breech, "1,64,0": ids.chamber, "2,64,0": ids.chamber, "3,64,0": ids.barrel }, { maxChambers: 1 });
  const tooManyBarrels = scan({ "0,64,0": ids.breech, "1,64,0": ids.barrel, "2,64,0": ids.barrel }, { maxBarrels: 1 });
  assert.equal(tooManyChambers.reason, "too-many-chambers");
  assert.equal(tooManyBarrels.reason, "too-many-barrels");
});

test("does not accept an assembly when the next inspection area is unavailable", () => {
  const result = inspectCannon({
    breechPosition: origin,
    facing: "east",
    readTypeId: (position) => position.x === 0 ? ids.breech : position.x === 1 ? ids.barrel : "bvc:unavailable",
  });
  assert.equal(result.valid, false);
  assert.equal(result.reason, "unavailable-assembly-area");
});
