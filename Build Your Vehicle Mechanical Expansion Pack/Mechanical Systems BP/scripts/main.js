import { system, world } from "@minecraft/server";
import { registerCoreComponents } from "./mechanical/core-components.js";
import { PlacedComponentStore } from "./mechanical/placed-component-store.js";
import {
  createInterfaceTestBenchComponent,
  createPlacedComponentBlockComponent
} from "./mechanical/placed-components.js";

const core = registerCoreComponents();
const placedComponentStore = new PlacedComponentStore(world);

const componentBlocks = [
  ["mechanical_systems:power_source", "mechanical_systems:power_source"],
  ["mechanical_systems:rotary_motor", "mechanical_systems:rotary_motor"],
  ["mechanical_systems:rotary_device", "mechanical_systems:rotary_device"],
  ["mechanical_systems:control_console", "mechanical_systems:control_console"]
];

system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
  blockComponentRegistry.registerCustomComponent(
    "mechanical_systems:interface_test_bench",
    createInterfaceTestBenchComponent(core.registry, placedComponentStore)
  );

  for (const [componentId, typeId] of componentBlocks) {
    blockComponentRegistry.registerCustomComponent(
      componentId,
      createPlacedComponentBlockComponent(typeId, core.registry, placedComponentStore)
    );
  }

  console.warn(
    `[Mechanical Systems] Foundation initialized. Registered component types: ${core.registry.size}; placed component blocks: ${componentBlocks.length}`
  );
});
