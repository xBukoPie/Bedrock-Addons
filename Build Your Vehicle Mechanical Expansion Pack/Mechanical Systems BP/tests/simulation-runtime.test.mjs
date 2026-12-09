import test from "node:test";
import assert from "node:assert/strict";
import { PlacedComponentStore, createPlacedComponentRecord } from "../scripts/mechanical/placed-component-store.js";
import { registerCoreComponents } from "../scripts/mechanical/core-components.js";
import { MechanicalSimulationRuntime } from "../scripts/mechanical/simulation-runtime.js";

function createFakeWorld() {
  const properties = new Map();
  return {
    getDynamicProperty(key) { return properties.get(key); },
    setDynamicProperty(key, value) { properties.set(key, value); }
  };
}

function createCompleteAssembly(store) {
  const dimension = "minecraft:overworld";
  const components = [
    ["power_source", { x: 0, y: 64, z: 0 }],
    ["rotary_motor", { x: 1, y: 64, z: 0 }],
    ["rotary_device", { x: 2, y: 64, z: 0 }],
    ["control_console", { x: 1, y: 64, z: 1 }]
  ];
  for (const [type, location] of components) {
    store.upsert(createPlacedComponentRecord(`mechanical_systems:${type}`, dimension, location));
  }
}

test("tick runtime ramps a connected motor toward target speed", () => {
  const store = new PlacedComponentStore(createFakeWorld());
  const { registry } = registerCoreComponents();
  createCompleteAssembly(store);
  const runtime = new MechanicalSimulationRuntime(store, registry);

  const first = runtime.tick(0.25)[0];
  assert.equal(first.complete, true);
  assert.equal(first.status, "starting");
  assert.equal(first.speed, 5);

  const second = runtime.tick(0.25)[0];
  assert.equal(second.status, "running");
  assert.equal(second.speed, 10);
  assert.equal(second.deliveredTorque, 8);
});

test("tick runtime stops a motor when its control link is removed", () => {
  const store = new PlacedComponentStore(createFakeWorld());
  const { registry } = registerCoreComponents();
  createCompleteAssembly(store);
  const runtime = new MechanicalSimulationRuntime(store, registry);
  runtime.tick(0.25);

  const control = createPlacedComponentRecord(
    "mechanical_systems:control_console",
    "minecraft:overworld",
    { x: 1, y: 64, z: 1 }
  );
  store.remove(control.instanceId);
  const stopping = runtime.tick(0.05)[0];

  assert.equal(stopping.hasControl, false);
  assert.equal(stopping.controlConnected, false);
  assert.equal(stopping.status, "stopping");
  assert.equal(stopping.speed, 3.5);
});

test("a motor with power and control but no rotary load can run unloaded", () => {
  const store = new PlacedComponentStore(createFakeWorld());
  const { registry } = registerCoreComponents();
  const dimension = "minecraft:overworld";
  store.upsert(createPlacedComponentRecord("mechanical_systems:power_source", dimension, { x: 0, y: 64, z: 0 }));
  store.upsert(createPlacedComponentRecord("mechanical_systems:rotary_motor", dimension, { x: 1, y: 64, z: 0 }));
  store.upsert(createPlacedComponentRecord("mechanical_systems:control_console", dimension, { x: 1, y: 64, z: 1 }));
  const runtime = new MechanicalSimulationRuntime(store, registry);

  const state = runtime.tick(0.5)[0];
  assert.equal(state.complete, false);
  assert.equal(state.running, true);
  assert.equal(state.deliveredTorque, 0);
});

test("saved power output controls whether the motor has sufficient power", () => {
  const store = new PlacedComponentStore(createFakeWorld());
  const { registry } = registerCoreComponents();
  createCompleteAssembly(store);
  const power = store.getAll().find((record) => record.typeId === "mechanical_systems:power_source");
  store.updateConfig(power.instanceId, { output: 20 });
  const runtime = new MechanicalSimulationRuntime(store, registry);

  const state = runtime.tick(0.5)[0];
  assert.equal(state.powerConnected, true);
  assert.equal(state.hasPower, false);
  assert.equal(state.status, "insufficient_power");
  assert.equal(state.speed, 0);
});

test("motor speed, device load, and console enable settings affect simulation", () => {
  const store = new PlacedComponentStore(createFakeWorld());
  const { registry } = registerCoreComponents();
  createCompleteAssembly(store);
  const records = store.getAll();
  const motor = records.find((record) => record.typeId === "mechanical_systems:rotary_motor");
  const device = records.find((record) => record.typeId === "mechanical_systems:rotary_device");
  const console = records.find((record) => record.typeId === "mechanical_systems:control_console");
  store.updateConfig(motor.instanceId, { ratedSpeed: 16, ratedTorque: 20 });
  store.updateConfig(device.instanceId, { loadTorque: 15 });
  const runtime = new MechanicalSimulationRuntime(store, registry);

  const running = runtime.tick(1)[0];
  assert.equal(running.speed, 16);
  assert.equal(running.deliveredTorque, 15);
  assert.equal(running.status, "running");

  store.updateConfig(console.instanceId, { enabled: false });
  const stopped = runtime.tick(0.5)[0];
  assert.equal(stopped.status, "stopping");
  assert.equal(stopped.speed, 1);
});
