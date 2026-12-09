import { system } from "@minecraft/server";
import { registerCoreComponents } from "./mechanical/core-components.js";

const core = registerCoreComponents();

system.run(() => {
  console.warn(
    `[Mechanical Systems] Foundation initialized. Registered component types: ${core.registry.size}`
  );
});
