import {system} from "@minecraft/server";
import {registerBreechComponent} from "./cannon/breech_component.js";
import {registerPlacementComponent} from "./cannon/placement_component.js";
import {tickProjectiles} from "./cannon/projectiles.js";

system.beforeEvents.startup.subscribe(({blockComponentRegistry}) => {
  registerBreechComponent(blockComponentRegistry);
  registerPlacementComponent(blockComponentRegistry);
});

system.runInterval(tickProjectiles, 1);
console.warn("[BYV Cannons Reforged] Core initialized.");