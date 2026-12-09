import { ComponentRegistry } from "./component-registry.js";
import { ConnectionGraph } from "./connection-graph.js";

export function registerCoreComponents() {
  const registry = new ComponentRegistry();
  registry.register({
    typeId:"mechanical_systems:rotary_motor",displayName:"Rotary Motor",
    ports:[
      {id:"power_in",kind:"power",direction:"input"},
      {id:"rotation_out",kind:"mechanical",direction:"output",channel:"rotation"},
      {id:"control_in",kind:"control",direction:"input",channel:"command"},
      {id:"mount",kind:"structural",direction:"bidirectional"}
    ]
  });
  registry.register({
    typeId:"mechanical_systems:rotary_device",displayName:"Rotary Device",
    ports:[
      {id:"rotation_in",kind:"mechanical",direction:"input",channel:"rotation"},
      {id:"mount",kind:"structural",direction:"bidirectional"}
    ]
  });
  registry.register({
    typeId:"mechanical_systems:control_console",displayName:"Control Console",
    ports:[
      {id:"command_out",kind:"control",direction:"output",channel:"command"},
      {id:"mount",kind:"structural",direction:"bidirectional"}
    ]
  });
  registry.register({
    typeId:"mechanical_systems:power_source",displayName:"Power Source",
    ports:[
      {id:"power_out",kind:"power",direction:"output"},
      {id:"mount",kind:"structural",direction:"bidirectional"}
    ]
  });
  return {registry,graph:new ConnectionGraph()};
}
