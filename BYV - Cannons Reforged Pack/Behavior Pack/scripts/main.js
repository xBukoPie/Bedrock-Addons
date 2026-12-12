import {system,world} from "@minecraft/server";
import {registerBreechComponent} from "./cannon/breech_component.js";
import {registerPlacementComponent} from "./cannon/placement_component.js";
import {registerVehicleBridge} from "./cannon/vehicle_bridge.js";
import {tickProjectiles} from "./cannon/projectiles.js";
system.beforeEvents.startup.subscribe(({blockComponentRegistry})=>{
 registerBreechComponent(blockComponentRegistry);
 registerPlacementComponent(blockComponentRegistry);
});
world.afterEvents.worldLoad.subscribe(()=>{
 try{registerVehicleBridge();}catch(error){console.warn(`[BYV Cannons Reforged] Vehicle bridge initialization failed: ${error}`);}
});
system.runInterval(tickProjectiles,1);
console.warn("[BYV Cannons Reforged] Core initialized.");
