import { system, world } from "@minecraft/server";
import { registerCoreComponents } from "./mechanical/core-components.js";
import { PlacedComponentStore } from "./mechanical/placed-component-store.js";
import { MechanicalSimulationRuntime } from "./mechanical/simulation-runtime.js";
import { openComponentSettings } from "./mechanical/component-settings-ui.js";
import { openBYVAssemblyComponentPicker } from "./mechanical/byv-assembly-ui.js";
import { ComponentConfigStore } from "./mechanical/component-config-store.js";
import {
  createInterfaceTestBenchComponent,
  createPlacedComponentBlockComponent
} from "./mechanical/placed-components.js";

const core = registerCoreComponents();
const placedComponentStore = new PlacedComponentStore(world);
const componentConfigStore = new ComponentConfigStore(world);

function openSettingsForComponent(player, record, fallbackStore) {
  if (!record.configId) {
    openComponentSettings(player, record, fallbackStore);
    return;
  }
  const store = {
    getConfig(_instanceId, defaults = {}) {
      return componentConfigStore.getConfig(record.configId, defaults);
    },
    updateConfig(_instanceId, patch) {
      const updated = componentConfigStore.updateConfig(record.configId, patch);
      if (!record.assembly) placedComponentStore.updateConfig(record.instanceId, patch);
      return updated;
    }
  };
  openComponentSettings(player, record, store);
}
const simulationRuntime = new MechanicalSimulationRuntime(placedComponentStore, core.registry);

world.afterEvents.playerInteractWithEntity.subscribe((event) => {
  if (!event.player || !event.target) return;
  try {
    openBYVAssemblyComponentPicker(event.player, event.target, core.registry, componentConfigStore, openSettingsForComponent);
  } catch (error) {
    console.warn(`[Mechanical Systems] BYV assembly inspection failed: ${error.message}`);
  }
});

const componentBlocks = [
  ["mechanical_systems:power_source", "mechanical_systems:power_source"],
  ["mechanical_systems:rotary_motor", "mechanical_systems:rotary_motor"],
  ["mechanical_systems:rotary_device", "mechanical_systems:rotary_device"],
  ["mechanical_systems:control_console", "mechanical_systems:control_console"]
];

system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
  blockComponentRegistry.registerCustomComponent(
    "mechanical_systems:interface_test_bench",
    createInterfaceTestBenchComponent(core.registry, placedComponentStore, simulationRuntime)
  );

  for (const [componentId, typeId] of componentBlocks) {
    blockComponentRegistry.registerCustomComponent(
      componentId,
      createPlacedComponentBlockComponent(typeId, core.registry, placedComponentStore, componentConfigStore, openSettingsForComponent)
    );
  }

  system.runInterval(() => {
    try {
      simulationRuntime.tick(0.25);
    } catch (error) {
      console.warn(`[Mechanical Systems] Simulation tick failed: ${error.message}`);
    }
  }, 5);

  console.warn(
    `[Mechanical Systems] Foundation initialized. Registered component types: ${core.registry.size}; placed component blocks: ${componentBlocks.length}`
  );
});
