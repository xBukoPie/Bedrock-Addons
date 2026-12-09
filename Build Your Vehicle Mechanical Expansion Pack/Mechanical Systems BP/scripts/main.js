import { system, world } from "@minecraft/server";
import { registerCoreComponents } from "./mechanical/core-components.js";

const core = registerCoreComponents();

system.run(() => {
  world.sendMessage("§7[Mechanical Systems] Foundation initialized.");
  console.warn(`[Mechanical Systems] Initialized. Registered component types: ${core.registry.size}`);
});
