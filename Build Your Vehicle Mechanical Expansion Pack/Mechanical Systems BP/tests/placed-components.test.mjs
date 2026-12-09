import test from "node:test";
import assert from "node:assert/strict";
import { registerCoreComponents } from "../scripts/mechanical/core-components.js";
import { PlacedComponentStore, createPlacedComponentRecord } from "../scripts/mechanical/placed-component-store.js";
import { areFaceAdjacent, buildPlacedComponentGraph } from "../scripts/mechanical/placed-components.js";
import { evaluateAssemblyReadiness } from "../scripts/mechanical/assembly-readiness.js";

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

test("all six face directions are discovered without duplicate links", () => {
  const { registry } = registerCoreComponents();
  const dimension = "minecraft:overworld";
  const center = createPlacedComponentRecord("mechanical_systems:power_source", dimension, { x: 0, y: 64, z: 0 });
  const neighbors = [
    { x: 1, y: 64, z: 0 },
    { x: -1, y: 64, z: 0 },
    { x: 0, y: 65, z: 0 },
    { x: 0, y: 63, z: 0 },
    { x: 0, y: 64, z: 1 },
    { x: 0, y: 64, z: -1 }
  ].map((location) => createPlacedComponentRecord("mechanical_systems:rotary_motor", dimension, location));

  const { graph, placedCount } = buildPlacedComponentGraph([center, ...neighbors], registry, dimension);
  const powerLinks = graph.getConnections().filter((edge) => edge.kind === "power");

  assert.equal(placedCount, 7);
  assert.equal(powerLinks.length, 6);
});


test("assembly readiness requires power, control, and mechanical links", () => {
  const { registry } = registerCoreComponents();
  const dimension = "minecraft:overworld";
  const records = [
    createPlacedComponentRecord("mechanical_systems:power_source", dimension, { x: 0, y: 64, z: 0 }),
    createPlacedComponentRecord("mechanical_systems:rotary_motor", dimension, { x: 1, y: 64, z: 0 }),
    createPlacedComponentRecord("mechanical_systems:rotary_device", dimension, { x: 2, y: 64, z: 0 }),
    createPlacedComponentRecord("mechanical_systems:control_console", dimension, { x: 1, y: 64, z: 1 })
  ];
  const { graph } = buildPlacedComponentGraph(records, registry, dimension);
  const readiness = evaluateAssemblyReadiness(records, graph, dimension);

  assert.deepEqual(readiness, {
    powerConnected: true,
    controlConnected: true,
    mechanicalConnected: true,
    driveChainReady: true
  });
});

test("assembly readiness remains incomplete when a control link is absent", () => {
  const { registry } = registerCoreComponents();
  const dimension = "minecraft:overworld";
  const records = [
    createPlacedComponentRecord("mechanical_systems:power_source", dimension, { x: 0, y: 64, z: 0 }),
    createPlacedComponentRecord("mechanical_systems:rotary_motor", dimension, { x: 1, y: 64, z: 0 }),
    createPlacedComponentRecord("mechanical_systems:rotary_device", dimension, { x: 2, y: 64, z: 0 })
  ];
  const { graph } = buildPlacedComponentGraph(records, registry, dimension);
  const readiness = evaluateAssemblyReadiness(records, graph, dimension);

  assert.equal(readiness.powerConnected, true);
  assert.equal(readiness.mechanicalConnected, true);
  assert.equal(readiness.controlConnected, false);
  assert.equal(readiness.driveChainReady, false);
});

test("component settings persist and survive a placement refresh", () => {
  const world = createFakeWorld();
  const store = new PlacedComponentStore(world);
  const record = createPlacedComponentRecord("mechanical_systems:power_source", "minecraft:overworld", { x: 4, y: 64, z: 4 });
  store.upsert(record);
  store.updateConfig(record.instanceId, { output: 65, enabled: false });

  // Block interaction refreshes its placement record; it must not erase settings.
  store.upsert(createPlacedComponentRecord(record.typeId, record.dimensionId, record.location));
  const reloadedStore = new PlacedComponentStore(world);

  assert.deepEqual(reloadedStore.getConfig(record.instanceId), { output: 65, enabled: false });
});
