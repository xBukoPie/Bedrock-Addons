import {world} from "@minecraft/server";
import {getConnectedFacing,getFacingTowardPlayer} from "./placement.js";
const PART_IDS=new Set(["bvc:steel_sliding_breech","bvc:steel_cannon_chamber","bvc:steel_cannon_barrel","bvc:steel_cannon_end"]);
function orientPlacedBlock(block,player){
 if(!block||!PART_IDS.has(block.typeId))return;
 const connected=getConnectedFacing({position:block.location,readNeighbor(position){
  const neighbor=block.dimension.getBlock(position);if(!neighbor)return undefined;
  return {typeId:neighbor.typeId,facing:neighbor.permutation.getState("minecraft:facing_direction")};
 }});
 let facing=connected;
 if(!facing&&player)try{facing=getFacingTowardPlayer(player.getViewDirection());}catch{}
 if(!facing)return;
 try{if(block.permutation.getState("minecraft:facing_direction")!==facing)block.setPermutation(block.permutation.withState("minecraft:facing_direction",facing));}
 catch(error){console.warn(`[BYV Cannons Reforged] Could not orient placed cannon part: ${error}`);}
}
export function registerPlacementComponent(registry){
 registry.registerCustomComponent("bvc:auto_orient",{onPlace(event){orientPlacedBlock(event.block,event.player);}});
 // PlayerPlaceBlock always includes the placing player, even when the custom onPlace event does not.
 world.afterEvents.playerPlaceBlock.subscribe(event=>{if(PART_IDS.has(event.block.typeId))orientPlacedBlock(event.block,event.player);});
}
