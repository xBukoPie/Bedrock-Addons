import { ConnectionGraph } from "./connection-graph.js";
import { createPlacedComponentRecord } from "./placed-component-store.js";
import { evaluateAssemblyReadiness } from "./assembly-readiness.js";
import { ensureComponentIdentity, readComponentIdentity } from "./component-identity.js";

const FORWARD_NEIGHBORS = Object.freeze([
  Object.freeze({x:1,y:0,z:0,face:"east",opposite:"west"}),
  Object.freeze({x:0,y:1,z:0,face:"up",opposite:"down"}),
  Object.freeze({x:0,y:0,z:1,face:"south",opposite:"north"})
]);

export function buildPlacedComponentGraph(records,registry,dimensionId) {
  const graph=new ConnectionGraph();
  const placed=records.filter((record)=>record.dimensionId===dimensionId&&registry.has(record.typeId));
  const byLocation=new Map();
  for(const record of placed){graph.addNode(record.instanceId,record.typeId,registry);byLocation.set(locationKey(record.location),record);}
  for(const record of placed)for(const offset of FORWARD_NEIGHBORS){
    const neighbor=byLocation.get(locationKey({x:record.location.x+offset.x,y:record.location.y+offset.y,z:record.location.z+offset.z}));
    if(neighbor)connectCompatiblePorts(record,neighbor,offset.face,offset.opposite,registry,graph);
  }
  return {graph,placedCount:placed.length};
}
export function areFaceAdjacent(a,b){return Math.abs(a.x-b.x)+Math.abs(a.y-b.y)+Math.abs(a.z-b.z)===1;}
export function rotatePortFace(face,facing) {
  if(face==="up"||face==="down")return face;
  const order=["north","east","south","west"], turns=order.indexOf(facing), index=order.indexOf(face);
  if(turns<0||index<0)return face;
  return order[(index+turns)%4];
}
export function createPlacedComponentBlockComponent(typeId,registry,store,configStore,openSettings) {
  return {
    onPlace(event) {
      try {
        const record=createPlacedComponentRecord(typeId,event.dimension.id,event.block.location,readPlacedFacing(event));
        const configId=ensureComponentIdentity(event.block,configStore,store.getConfig(record.instanceId));
        store.upsert(record);
        store.updateConfig(record.instanceId,configStore.getConfig(configId));
      }
      catch(error){console.warn(`[Mechanical Systems] Could not register placed component: ${error.message}`);}
    },
    onBreak(event) {
      try {
        const record=createPlacedComponentRecord(typeId,event.dimension.id,event.block.location);
        const configId=readComponentIdentity(event.block.permutation);
        store.remove(record.instanceId);
        // Keep the stable config record: BYV may recreate this block during disassembly.
      }
      catch(error){console.warn(`[Mechanical Systems] Could not remove placed component: ${error.message}`);}
    },
    onPlayerInteract(event) {
      if(!event.player)return;
      try {
        const record=createPlacedComponentRecord(typeId,event.dimension.id,event.block.location);
        const configId=ensureComponentIdentity(event.block,configStore,store.getConfig(record.instanceId));
        store.upsert(record);
        store.updateConfig(record.instanceId,configStore.getConfig(configId));
        const current={...(store.getAll().find((item)=>item.instanceId===record.instanceId)??record),configId};
        if(typeof openSettings==="function"){openSettings(event.player,current,store);return;}
        const {graph}=buildPlacedComponentGraph(store.getAll(),registry,event.dimension.id);
        sendComponentReport(event.player,current,registry,graph);
      } catch(error){event.player.sendMessage(`[Mechanical Systems] Component inspection failed: ${error.message}`);}
    }
  };
}
export function createInterfaceTestBenchComponent(registry,store,simulationRuntime) {
  return {onPlayerInteract(event) {
    if(!event.player)return;
    try {
      const records=store.getAll(),{graph,placedCount}=buildPlacedComponentGraph(records,registry,event.dimension.id);
      const connections=graph.getConnections(),byKind=countByKind(connections);
      const runtimeStates=simulationRuntime?.getStatesForDimension(event.dimension.id)??[];
      const fallbackReadiness=evaluateAssemblyReadiness(records,graph,event.dimension.id);
      const readiness=runtimeStates.length?{
        powerConnected:runtimeStates.some((state)=>state.powerConnected),
        controlConnected:runtimeStates.some((state)=>state.controlConnected),
        mechanicalConnected:runtimeStates.some((state)=>state.mechanicalConnected),
        driveChainReady:runtimeStates.some((state)=>state.complete)
      }:fallbackReadiness;
      const summary=runtimeStates.length
        ?" Live drive states: "+runtimeStates.map((state,index)=>`motor ${index+1} ${state.status}, speed ${state.speed.toFixed(1)} game units, delivered torque ${state.deliveredTorque.toFixed(1)} game units`).join("; ")+"."
        :" Live drive states: waiting for the next simulation tick or no motors are placed.";
      event.player.sendMessage(`[Mechanical Systems] Current-dimension assembly index: ${placedCount} placed components, ${connections.length} face-matched interface links. Power: ${byKind.power}; mechanical: ${byKind.mechanical}; control: ${byKind.control}; structural: ${byKind.structural}. Drive chain: ${readiness.driveChainReady?"READY":"INCOMPLETE"} (power ${readiness.powerConnected?"OK":"missing"}, control ${readiness.controlConnected?"OK":"missing"}, mechanical ${readiness.mechanicalConnected?"OK":"missing"}).${summary} This is an abstract game-unit simulation, not physical movement.`);
    } catch(error){event.player.sendMessage(`[Mechanical Systems] Assembly inspection failed: ${error.message}`);}
  }};
}
function connectCompatiblePorts(a,b,aToBFace,bToAFace,registry,graph) {
  for(const aPort of registry.get(a.typeId).ports)for(const bPort of registry.get(b.typeId).ports) {
    if(aPort.kind!==bPort.kind||aPort.channel!==bPort.channel)continue;
    if(aPort.faces&&!aPort.faces.some((face)=>rotatePortFace(face,a.facing??"north")===aToBFace))continue;
    if(bPort.faces&&!bPort.faces.some((face)=>rotatePortFace(face,b.facing??"north")===bToAFace))continue;
    try{graph.connect({from:a.instanceId,fromPort:aPort.id,to:b.instanceId,toPort:bPort.id});}catch{}
  }
}
function readPlacedFacing(event) {
  try {const state=event.block.permutation.getState("minecraft:cardinal_direction");if(["north","east","south","west"].includes(state))return state;}catch{}
  try {
    const yaw=((event.player?.getRotation()?.y??0)%360+360)%360;
    if(yaw>=45&&yaw<135)return "east";
    if(yaw>=135&&yaw<225)return "south";
    if(yaw>=225&&yaw<315)return "west";
  }catch{}
  return "north";
}
function sendComponentReport(player,record,registry,graph) {
  const definition=registry.get(record.typeId),connections=graph.getConnections(record.instanceId),byKind=countByKind(connections);
  const adjacentIds=new Set(connections.map((edge)=>edge.from===record.instanceId?edge.to:edge.from));
  player.sendMessage(`[Mechanical Systems] ${definition.displayName}: ${adjacentIds.size} adjacent component(s), ${connections.length} face-matched interface link(s). Power ${byKind.power}, mechanical ${byKind.mechanical}, control ${byKind.control}, structural ${byKind.structural}.`);
}
function countByKind(connections){const counts={power:0,mechanical:0,control:0,structural:0};for(const edge of connections)counts[edge.kind]++;return counts;}
function locationKey(location){return `${location.x},${location.y},${location.z}`;}
