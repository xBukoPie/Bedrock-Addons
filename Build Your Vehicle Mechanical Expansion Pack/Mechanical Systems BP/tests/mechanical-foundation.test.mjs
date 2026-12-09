import test from "node:test";
import assert from "node:assert/strict";
import { ComponentRegistry } from "../scripts/mechanical/component-registry.js";
import { ConnectionGraph } from "../scripts/mechanical/connection-graph.js";
import { registerCoreComponents } from "../scripts/mechanical/core-components.js";

test("core component definitions register with unique namespaced IDs", () => {
  const { registry } = registerCoreComponents();
  assert.equal(registry.size, 4);
  assert.equal(registry.has("mechanical_systems:rotary_motor"), true);
  assert.equal(registry.has("mechanical_systems:power_source"), true);
});

test("duplicate component type registration is rejected", () => {
  const registry = new ComponentRegistry();
  const definition = {
    typeId: "mechanical_systems:test",
    displayName: "Test",
    ports: []
  };
  registry.register(definition);
  assert.throws(() => registry.register(definition), /already registered/);
});

test("compatible power, mechanical, and control ports connect", () => {
  const { registry, graph } = registerCoreComponents();
  graph.addNode("power-1", "mechanical_systems:power_source", registry);
  graph.addNode("motor-1", "mechanical_systems:rotary_motor", registry);
  graph.addNode("device-1", "mechanical_systems:rotary_device", registry);
  graph.addNode("console-1", "mechanical_systems:control_console", registry);

  assert.equal(graph.connect({from:"power-1",fromPort:"power_out",to:"motor-1",toPort:"power_in"}), true);
  assert.equal(graph.connect({from:"motor-1",fromPort:"rotation_out",to:"device-1",toPort:"rotation_in"}), true);
  assert.equal(graph.connect({from:"console-1",fromPort:"command_out",to:"motor-1",toPort:"control_in"}), true);
  assert.equal(graph.getConnections().length, 3);
});

test("duplicate connections are idempotent", () => {
  const { registry, graph } = registerCoreComponents();
  graph.addNode("power-1", "mechanical_systems:power_source", registry);
  graph.addNode("motor-1", "mechanical_systems:rotary_motor", registry);
  const edge = {from:"power-1",fromPort:"power_out",to:"motor-1",toPort:"power_in"};

  assert.equal(graph.connect(edge), true);
  assert.equal(graph.connect(edge), false);
  assert.equal(graph.getConnections().length, 1);
});

test("incompatible interface kinds and channels are rejected", () => {
  const registry = new ComponentRegistry();
  registry.register({
    typeId:"mechanical_systems:source",
    displayName:"Source",
    ports:[{id:"out",kind:"mechanical",direction:"output",channel:"rotation"}]
  });
  registry.register({
    typeId:"mechanical_systems:receiver",
    displayName:"Receiver",
    ports:[{id:"in",kind:"mechanical",direction:"input",channel:"linear"}]
  });
  const graph = new ConnectionGraph();
  graph.addNode("a","mechanical_systems:source",registry);
  graph.addNode("b","mechanical_systems:receiver",registry);

  assert.throws(() => graph.connect({from:"a",fromPort:"out",to:"b",toPort:"in"}), /kind and channel/);
});

test("removing a component also removes its connections", () => {
  const { registry, graph } = registerCoreComponents();
  graph.addNode("power-1", "mechanical_systems:power_source", registry);
  graph.addNode("motor-1", "mechanical_systems:rotary_motor", registry);
  graph.connect({from:"power-1",fromPort:"power_out",to:"motor-1",toPort:"power_in"});

  assert.equal(graph.removeNode("motor-1"), true);
  assert.equal(graph.getConnections().length, 0);
  assert.equal(graph.removeNode("motor-1"), false);
});

test("duplicate port identifiers within one component are rejected", () => {
  const registry = new ComponentRegistry();
  assert.throws(() => registry.register({
    typeId:"mechanical_systems:bad_component",
    displayName:"Bad Component",
    ports:[
      {id:"port",kind:"power",direction:"input"},
      {id:"port",kind:"power",direction:"output"}
    ]
  }), /Duplicate port id/);
});
