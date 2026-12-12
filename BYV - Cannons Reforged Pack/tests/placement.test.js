import test from "node:test";
import assert from "node:assert/strict";
import { getConnectedFacing } from "../Behavior Pack/scripts/cannon/placement.js";

const position = { x: 10, y: 64, z: 10 };
const neighborAt = (x, y, z, typeId, facing) => ({
  x: position.x + x, y: position.y + y, z: position.z + z,
  value: { typeId, facing },
});
const readFrom = (entries) => (point) =>
  entries.find((entry) => entry.x === point.x && entry.y === point.y && entry.z === point.z)?.value;

test("inherits facing from an axially connected cannon part", () => {
  const neighbor = neighborAt(-1, 0, 0, "bvc:steel_sliding_breech", "east");
  assert.equal(getConnectedFacing({ position, readNeighbor: readFrom([neighbor]) }), "east");
});

test("supports vertical cannon connections", () => {
  const neighbor = neighborAt(0, 1, 0, "bvc:steel_cannon_barrel", "down");
  assert.equal(getConnectedFacing({ position, readNeighbor: readFrom([neighbor]) }), "down");
});

test("does not inherit facing from a side-adjacent part", () => {
  const neighbor = neighborAt(0, 0, -1, "bvc:steel_cannon_barrel", "east");
  assert.equal(getConnectedFacing({ position, readNeighbor: readFrom([neighbor]) }), undefined);
});

test("ignores non-cannon neighbors", () => {
  const neighbor = neighborAt(-1, 0, 0, "minecraft:stone", "east");
  assert.equal(getConnectedFacing({ position, readNeighbor: readFrom([neighbor]) }), undefined);
});
