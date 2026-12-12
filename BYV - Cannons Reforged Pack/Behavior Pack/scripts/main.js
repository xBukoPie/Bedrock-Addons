import { system } from "@minecraft/server";
import { registerBreechComponent } from "./cannon/breech_component.js";

system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
  registerBreechComponent(blockComponentRegistry);
});

console.warn("[BYV Cannons Reforged] Core initialized.");
