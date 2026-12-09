import { system } from "@minecraft/server";
import { registerCoreComponents } from "./mechanical/core-components.js";
import { createInterfaceTestBenchComponent } from "./mechanical/interface-test-bench.js";

const core = registerCoreComponents();

system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
  blockComponentRegistry.registerCustomComponent(
    "mechanical_systems:interface_test_bench",
    createInterfaceTestBenchComponent(core.registry)
  );

  console.warn(
    `[Mechanical Systems] Foundation initialized. Registered component types: ${core.registry.size}`
  );
});
