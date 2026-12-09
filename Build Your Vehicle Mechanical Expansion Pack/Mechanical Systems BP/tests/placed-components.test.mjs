import test from "node:test";
import assert from "node:assert/strict";
import { registerCoreComponents } from "../scripts/mechanical/core-components.js";
import { PlacedComponentStore, createPlacedComponentRecord } from "../scripts/mechanical/placed-component-store.js";
import { areFaceAdjacent, buildPlacedComponentGraph } from "../scripts/mechanical/placed-components.js";

function createFakeWorld() {
  const properties = new Map();
  return {
    getDynamicProperty(key) { return properties.get(key); },
    setDynamicProperty(key, value) {
      if (value === undefined) properties.delete(key);
      else properties.set(key, value);
    }
  };
}

test("placed component records persist and can be removed", () => {
  const store = new PlacedComponentStore(createFakeWorld());
  const record = createPlacedComponentRecord("mechanical_systems:power_source", "minecraft:overworld", { x: 0, y: 64, z: 0 });
  store.upsert(record);
  assert.equal(store.getAll().length, 1);
  assert.equal(store.getAll()[0].instanceId, record.instanceId);
  assert.equal(store.remove(record.instanceId), true);
  assert.equal(store.getAll().length, 0);
});

test("upserting the same block location does not duplicate it", () => {
  const store = new PlacedComponentStore(createFakeWorld());
  const record = createPlacedComponentRecord("mechanical_systems:power_source", "minecraft:overworld", { x: 1, y: 64, z: 1 });
  store.upsert(record);
  store.upsert(record);
  assert.equal(store.getAll().length, 1);
});

test("face-adjacent components form compatible power and mechanical links", () => {
  const { registry } = registerCoreComponents();
  const power = createPlacedComponentRecord("mechanical_systems:power_source", "minecraft:overworld", { x: 0, y: 64, z: 0 });
  const motor = createPlacedComponentRecord("mechanical_systems:rotary_motor", "minecraft:overworld", { x: 1, y: 64, z: 0 });
  const device = createPlacedComponentRecord("mechanical_systems:rotary_device", "minecraft:overworld", { x: 2, y: 64, z: 0 });
  const { graph, placedCount } = buildPlacedComponentGraph([power, motor, device], registry, "minecraft:overworld");
  assert.equal(placedCount, 3);
  assert.equal(graph.getConnections(power.instanceId).some((edge) => edge.kind === "power"), true);
  assert.equal(graph.getConnections(motor.instanceId).some((edge) => edge.kind === "mechanical"), true);
});

test("components in other dimensions are excluded", () => {
  const { registry } = registerCoreComponents();
  const power = createPlacedComponentRecord("mechanical_systems:power_source", "minecraft:overworld", { x: 0, y: 64, z: 0 });
  const motor = createPlacedComponentRecord("mechanical_systems:rotary_motor", "minecraft:nether", { x: 1, y: 64, z: 0 });
  const { graph, placedCount } = buildPlacedComponentGraph([power, motor], registry, "minecraft:overworld");
  assert.equal(placedCount, 1);
  assert.equal(graph.getConnections().length, 0);
});

test("diagonal blocks are not face-adjacent", () => {
  assert.equal(areFaceAdjacent({ x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 0 }), false);
});
