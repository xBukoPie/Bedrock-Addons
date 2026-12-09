import test from "node:test";
import assert from "node:assert/strict";
import { decodeBYVBatch, findBYVAssemblyEntities, readBYVIndividualBlockEntity } from "../scripts/mechanical/byv-compatibility.js";
import { createAssemblyEntityStore } from "../scripts/mechanical/assembly-component-store.js";
import { ComponentConfigStore, encodeComponentIdentity, decodeComponentIdentity } from "../scripts/mechanical/component-config-store.js";
import { ensureComponentIdentity, readComponentIdentity, readComponentIdentityFromStates } from "../scripts/mechanical/component-identity.js";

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

test("reads expansion block type from BYV's carried inventory when original_type is absent", () => {
  const entity = {
    isValid: true,
    typeId: "rc_bv:movable_block",
    getDynamicProperty(key) {
      return key === "rc_bv:bstates"
        ? JSON.stringify({ "mechanical_systems:identity_a": 0, "mechanical_systems:identity_b": 0, "mechanical_systems:identity_c": 9 })
        : undefined;
    },
    getComponent(id) {
      return id === "minecraft:inventory"
        ? { container: { getItem: () => ({ typeId: "mechanical_systems:power_source" }) } }
        : undefined;
    }
  };
  assert.deepEqual(readBYVIndividualBlockEntity(entity), {
    typeId: "mechanical_systems:power_source",
    localStates: {
      "mechanical_systems:identity_a": 0,
      "mechanical_systems:identity_b": 0,
      "mechanical_systems:identity_c": 9
    }
  });
});

test("stable component identity survives config-store reconstruction", () => {
  const properties = new Map();
  const world = {
    getDynamicProperty(key) { return properties.get(key); },
    setDynamicProperty(key, value) { value === undefined ? properties.delete(key) : properties.set(key, value); }
  };
  const firstStore = new ComponentConfigStore(world);
  const id = firstStore.allocate({ ratedSpeed: 10 });
  firstStore.updateConfig(id, { ratedSpeed: 24, ratedTorque: 30 });

  const reloadedStore = new ComponentConfigStore(world);
  assert.deepEqual(reloadedStore.getConfig(id), { ratedSpeed: 24, ratedTorque: 30 });
});

test("component identity is encoded in states carried by BYV localStates", () => {
  const properties = new Map();
  const world = {
    getDynamicProperty(key) { return properties.get(key); },
    setDynamicProperty(key, value) { properties.set(key, value); }
  };
  const configStore = new ComponentConfigStore(world);
  let states = {
    "mechanical_systems:identity_a": 0,
    "mechanical_systems:identity_b": 0,
    "mechanical_systems:identity_c": 0
  };
  const createPermutation = (values) => ({
    getState(key) { return values[key]; },
    withState(key, value) { return createPermutation({ ...values, [key]: value }); }
  });
  const block = {
    isValid: true,
    get permutation() { return createPermutation(states); },
    setPermutation(permutation) {
      states = {
        "mechanical_systems:identity_a": permutation.getState("mechanical_systems:identity_a"),
        "mechanical_systems:identity_b": permutation.getState("mechanical_systems:identity_b"),
        "mechanical_systems:identity_c": permutation.getState("mechanical_systems:identity_c")
      };
    }
  };
  const id = ensureComponentIdentity(block, configStore, { ratedSpeed: 10 });
  assert.equal(readComponentIdentity(block.permutation), id);
  assert.equal(readComponentIdentityFromStates(states), id);
  assert.deepEqual(encodeComponentIdentity(id), {
    a: Math.floor(id / 256), b: Math.floor(id / 16) % 16, c: id % 16
  });
  assert.equal(decodeComponentIdentity(states["mechanical_systems:identity_a"], states["mechanical_systems:identity_b"], states["mechanical_systems:identity_c"]), id);
});

test("component identity allocator rejects invalid settings and exhausts safely", () => {
  const properties = new Map();
  const world = {
    getDynamicProperty(key) { return properties.get(key); },
    setDynamicProperty(key, value) { properties.set(key, value); }
  };
  const store = new ComponentConfigStore(world);
  const id = store.allocate({});
  assert.throws(() => store.updateConfig(id, { ratedSpeed: Number.NaN }), /finite number or boolean/);
  assert.throws(() => store.getConfig(0), /integer from 1 to 4095/);
});

test("discovers BYV individual movable components and reads preserved block states", () => {
  const part = {
    id: "movable-part",
    typeId: "rc_bv:movable_block",
    isValid: true,
    location: { x: 2, y: 3, z: 4 },
    getDynamicProperty(key) {
      if (key === "rc_bv:original_type") return "mechanical_systems:rotary_motor";
      if (key === "rc_bv:bstates") return JSON.stringify({
        "mechanical_systems:identity_a": 0,
        "mechanical_systems:identity_b": 0,
        "mechanical_systems:identity_c": 7
      });
      return undefined;
    }
  };
  const seat = {
    id: "seat",
    typeId: "rc_bv:seat",
    isValid: true,
    getComponent(id) {
      return id === "minecraft:rideable" ? { getRiders: () => [part] } : undefined;
    }
  };
  const chassis = {
    id: "chassis",
    typeId: "rc_bv:vehicle",
    isValid: true,
    getComponent(id) {
      return id === "minecraft:rideable" ? { getRiders: () => [seat] } : undefined;
    }
  };
  assert.deepEqual(findBYVAssemblyEntities(chassis).map((entity) => entity.id), ["chassis", "seat", "movable-part"]);
  assert.deepEqual(readBYVIndividualBlockEntity(part), {
    typeId: "mechanical_systems:rotary_motor",
    localStates: {
      "mechanical_systems:identity_a": 0,
      "mechanical_systems:identity_b": 0,
      "mechanical_systems:identity_c": 7
    }
  });
});
