import test from "node:test";
import assert from "node:assert/strict";
import { registerCoreComponents } from "../scripts/mechanical/core-components.js";
import { PlacedComponentStore, createPlacedComponentRecord } from "../scripts/mechanical/placed-component-store.js";
import { areFaceAdjacent, buildPlacedComponentGraph, rotatePortFace } from "../scripts/mechanical/placed-components.js";
import { evaluateAssemblyReadiness } from "../scripts/mechanical/assembly-readiness.js";

function createFakeWorld() {
  const properties = new Map();
  return {
    getDynamicProperty(key) { return properties.get(key); },
    setDynamicProperty(key, value) { if (value === undefined) properties.delete(key); else properties.set(key, value); }
  };
}

test("placed component records persist and can be removed", () => {
  const store = new PlacedComponentStore(createFakeWorld());
  const record = createPlacedComponentRecord("mechanical_systems:power_source", "minecraft:overworld", {x:0,y:64,z:0});
  store.upsert(record);
  assert.equal(store.getAll().length,1);
  assert.equal(store.getAll()[0].instanceId,record.instanceId);
  assert.equal(store.remove(record.instanceId),true);
  assert.equal(store.getAll().length,0);
});

test("upserting the same block location does not duplicate it", () => {
  const store = new PlacedComponentStore(createFakeWorld());
  const record=createPlacedComponentRecord("mechanical_systems:power_source","minecraft:overworld",{x:1,y:64,z:1});
  store.upsert(record);store.upsert(record);
  assert.equal(store.getAll().length,1);
});

test("port faces rotate with component facing",()=>{
  assert.equal(rotatePortFace("north","east"),"east");
  assert.equal(rotatePortFace("east","south"),"west");
  assert.equal(rotatePortFace("up","west"),"up");
});

test("face-adjacent components connect only when their ports face each other",()=>{
  const {registry}=registerCoreComponents(),dimension="minecraft:overworld";
  const power=createPlacedComponentRecord("mechanical_systems:power_source",dimension,{x:0,y:64,z:0},"north");
  const motor=createPlacedComponentRecord("mechanical_systems:rotary_motor",dimension,{x:1,y:64,z:0},"north");
  const graph=buildPlacedComponentGraph([power,motor],registry,dimension).graph;
  assert.equal(graph.getConnections().some((edge)=>edge.kind==="power"),true);
  const turnedMotor=createPlacedComponentRecord("mechanical_systems:rotary_motor",dimension,{x:1,y:64,z:0},"south");
  const turnedGraph=buildPlacedComponentGraph([power,turnedMotor],registry,dimension).graph;
  assert.equal(turnedGraph.getConnections().some((edge)=>edge.kind==="power"),false);
});

test("components in other dimensions are excluded",()=>{
  const {registry}=registerCoreComponents();
  const power=createPlacedComponentRecord("mechanical_systems:power_source","minecraft:overworld",{x:0,y:64,z:0});
  const motor=createPlacedComponentRecord("mechanical_systems:rotary_motor","minecraft:nether",{x:1,y:64,z:0});
  const {graph,placedCount}=buildPlacedComponentGraph([power,motor],registry,"minecraft:overworld");
  assert.equal(placedCount,1);assert.equal(graph.getConnections().length,0);
});

test("diagonal blocks are not face-adjacent",()=>{
  assert.equal(areFaceAdjacent({x:0,y:0,z:0},{x:1,y:1,z:0}),false);
});

test("only the correctly oriented power face connects among six neighbors",()=>{
  const {registry}=registerCoreComponents(),dimension="minecraft:overworld";
  const source=createPlacedComponentRecord("mechanical_systems:power_source",dimension,{x:0,y:64,z:0},"north");
  const neighbors=[
    {x:1,y:64,z:0},{x:-1,y:64,z:0},{x:0,y:65,z:0},
    {x:0,y:63,z:0},{x:0,y:64,z:1},{x:0,y:64,z:-1}
  ].map((location)=>createPlacedComponentRecord("mechanical_systems:rotary_motor",dimension,location,"north"));
  const {graph,placedCount}=buildPlacedComponentGraph([source,...neighbors],registry,dimension);
  assert.equal(placedCount,7);
  assert.equal(graph.getConnections().filter((edge)=>edge.kind==="power").length,1);
});

test("assembly readiness requires power, control, and mechanical links",()=>{
  const {registry}=registerCoreComponents(),dimension="minecraft:overworld";
  const records=[
    createPlacedComponentRecord("mechanical_systems:power_source",dimension,{x:0,y:64,z:0}),
    createPlacedComponentRecord("mechanical_systems:rotary_motor",dimension,{x:1,y:64,z:0}),
    createPlacedComponentRecord("mechanical_systems:rotary_device",dimension,{x:2,y:64,z:0}),
    createPlacedComponentRecord("mechanical_systems:control_console",dimension,{x:1,y:64,z:1})
  ];
  const graph=buildPlacedComponentGraph(records,registry,dimension).graph;
  assert.deepEqual(evaluateAssemblyReadiness(records,graph,dimension),{
    powerConnected:true,controlConnected:true,mechanicalConnected:true,driveChainReady:true
  });
});

test("assembly readiness remains incomplete when a control link is absent",()=>{
  const {registry}=registerCoreComponents(),dimension="minecraft:overworld";
  const records=[
    createPlacedComponentRecord("mechanical_systems:power_source",dimension,{x:0,y:64,z:0}),
    createPlacedComponentRecord("mechanical_systems:rotary_motor",dimension,{x:1,y:64,z:0}),
    createPlacedComponentRecord("mechanical_systems:rotary_device",dimension,{x:2,y:64,z:0})
  ];
  const graph=buildPlacedComponentGraph(records,registry,dimension).graph;
  const readiness=evaluateAssemblyReadiness(records,graph,dimension);
  assert.equal(readiness.powerConnected,true);
  assert.equal(readiness.mechanicalConnected,true);
  assert.equal(readiness.controlConnected,false);
  assert.equal(readiness.driveChainReady,false);
});

test("component settings and facing survive a placement refresh and store reload",()=>{
  const world=createFakeWorld(),store=new PlacedComponentStore(world);
  const record=createPlacedComponentRecord("mechanical_systems:power_source","minecraft:overworld",{x:4,y:64,z:4},"east");
  store.upsert(record);
  store.updateConfig(record.instanceId,{output:65,enabled:false});
  store.upsert(createPlacedComponentRecord(record.typeId,record.dimensionId,record.location));
  const reloaded=new PlacedComponentStore(world);
  assert.deepEqual(reloaded.getConfig(record.instanceId),{output:65,enabled:false});
  assert.equal(reloaded.getAll()[0].facing,"east");
});
