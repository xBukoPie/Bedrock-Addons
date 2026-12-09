import test from "node:test";
import assert from "node:assert/strict";
import { decodeBYVBatch } from "../scripts/mechanical/byv-compatibility.js";
import { createAssemblyEntityStore } from "../scripts/mechanical/assembly-component-store.js";

const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_";
function encodeBase64(value, width) {
  let result = "";
  for (let i = width - 1; i >= 0; i--) result += alphabet[Math.floor(value / 64 ** i) % 64];
  return result;
}
function packedOrigin() {
  return encodeBase64(64 + 129 * 64 + 16641 * 64, 4);
}

test("decodes BYV v1 JSON batch records", () => {
  const raw = JSON.stringify({ v: 1, c: [[2, 1, 2, 3, "mechanical_systems:rotary_motor", 1, null, 4]] });
  assert.deepEqual(decodeBYVBatch(raw), [{
    slot: 2, x: 1, y: 2, z: 3, typeId: "mechanical_systems:rotary_motor",
    glued: "glue", localStates: null, tag: 4, variant: undefined
  }]);
});

test("decodes BYV v2 compact batch records", () => {
  const raw = JSON.stringify({
    v: 2,
    p: [["mechanical_systems:power_source"]],
    c: "0" + packedOrigin() + "00"
  });
  const [cell] = decodeBYVBatch(raw);
  assert.equal(cell.typeId, "mechanical_systems:power_source");
  assert.deepEqual([cell.slot, cell.x, cell.y, cell.z], [0, 0, 0, 0]);
  assert.equal(cell.glued, "none");
});

test("decodes BYV v3 compact batch records", () => {
  const raw = JSON.stringify({
    v: 3,
    p: [["mechanical_systems:rotary_device"]],
    c: "0" + packedOrigin() + "00"
  });
  const [cell] = decodeBYVBatch(raw);
  assert.equal(cell.typeId, "mechanical_systems:rotary_device");
  assert.deepEqual([cell.slot, cell.x, cell.y, cell.z], [0, 0, 0, 0]);
});

test("decodes BYV v3 shared glue metadata", () => {
  const raw = JSON.stringify({
    v: 3,
    p: [["mechanical_systems:control_console"]],
    c: "2" + "1" + packedOrigin()
  });
  const [cell] = decodeBYVBatch(raw);
  assert.equal(cell.glued, "glue");
});

test("unknown, malformed, and non-string BYV batch data fails closed", () => {
  assert.deepEqual(decodeBYVBatch(undefined), []);
  assert.deepEqual(decodeBYVBatch("not-json"), []);
  assert.deepEqual(decodeBYVBatch(JSON.stringify({ v: 99, c: "unknown" })), []);
});

test("assembled component settings persist on the BYV batch entity", () => {
  const properties = new Map();
  const fakeBatchEntity = {
    getDynamicProperty(key) { return properties.get(key); },
    setDynamicProperty(key, value) {
      if (value === undefined) properties.delete(key);
      else properties.set(key, value);
    }
  };
  const key = "mechanical_systems:rotary_motor|1,2,3";
  const firstStore = createAssemblyEntityStore(fakeBatchEntity);
  firstStore.updateConfig(key, { ratedSpeed: 18, ratedTorque: 25 });

  // Recreate the adapter around the same entity property bag, as after a reload.
  const reloadedStore = createAssemblyEntityStore(fakeBatchEntity);
  assert.deepEqual(reloadedStore.getConfig(key), { ratedSpeed: 18, ratedTorque: 25 });
});
