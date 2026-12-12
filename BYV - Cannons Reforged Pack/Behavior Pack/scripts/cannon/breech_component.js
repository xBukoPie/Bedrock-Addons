import {ItemStack,world} from "@minecraft/server";
import {inspectCannon} from "./assembly.js";
import {fireCannon} from "./fire.js";
import {machineSettingsKey,openMachineSettings,onMachineRedstoneUpdate} from "./machine_settings.js";
const ROUND_ITEM="bvc:cannon_round";
function loadKey(block){const p=block.location;return `bvc:load:${block.dimension.id}:${p.x},${p.y},${p.z}`;}
function setLoaded(block,value){
 block.setPermutation(block.permutation.withState("bvc:loaded",value));
 try{world.setDynamicProperty(loadKey(block),value);}catch{}
}
function syncLoadedState(block){
 try{
  const saved=world.getDynamicProperty(loadKey(block));
  const current=block.permutation.getState("bvc:loaded")===true;
  if(typeof saved==="boolean"&&saved!==current)block.setPermutation(block.permutation.withState("bvc:loaded",saved));
 }catch{}
}
function getBlockTypeId(dimension,position){try{return dimension.getBlock(position)?.typeId??"minecraft:air";}catch{return "bvc:unavailable";}}
function getInventory(player){return player.getComponent("minecraft:inventory")?.container;}
function load(block,player,container,slot,item){
 if(item?.typeId!==ROUND_ITEM){player.sendMessage("§eHold a Cannon Round and interact to load this breech.");return;}
 const amount=item.amount-1;
 try{
  setLoaded(block,true);
  container.setItem(slot,amount>0?new ItemStack(ROUND_ITEM,amount):undefined);
  player.sendMessage("§aCannon loaded.");
 }catch(error){
  try{setLoaded(block,false);container.setItem(slot,item);}catch{}
  player.sendMessage(`§cUnable to load cannon: ${error}.`);
 }
}
function unload(block,player,container){
 try{setLoaded(block,false);}catch(error){player.sendMessage(`§cUnable to unload cannon: ${error}.`);return;}
 const leftover=container.addItem(new ItemStack(ROUND_ITEM,1));
 if(leftover){try{setLoaded(block,true);}catch{}player.sendMessage("§cYour inventory is full. Make room before unloading.");return;}
 player.sendMessage("§eCannon unloaded. The round was returned to your inventory.");
}
export function registerBreechComponent(registry){
 registry.registerCustomComponent("bvc:cannon_breech",{onRedstoneUpdate:onMachineRedstoneUpdate,onPlayerInteract(event){
  const {block,player}=event;if(!block||!player)return;
  syncLoadedState(block);
  const container=getInventory(player),slot=player.selectedSlotIndex,item=container?.getItem(slot);
  if(item?.typeId!==ROUND_ITEM&&!player.isSneaking){
   const worldKey=machineSettingsKey(block.dimension.id,block.location);
   openMachineSettings(player,{worldKey}).catch(error=>player.sendMessage(`§cUnable to open settings: ${error}.`));
   return;
  }
  const facing=block.permutation.getState("minecraft:facing_direction");
  const assembly=inspectCannon({breechPosition:block.location,facing,readTypeId:p=>getBlockTypeId(block.dimension,p)});
  if(!assembly.valid){player.sendMessage(`§cCannon assembly incomplete or invalid: ${assembly.reason}.`);return;}
  if(!container){player.sendMessage("§cPlayer inventory is unavailable.");return;}
  const loaded=block.permutation.getState("bvc:loaded")===true;
  if(loaded){
   if(player.isSneaking){unload(block,player,container);return;}
   const result=fireCannon({block,player,assembly});
   if(!result.ok){player.sendMessage(`§cUnable to fire cannon: ${result.reason}.`);return;}
   try{world.setDynamicProperty(loadKey(block),false);}catch{}
   player.sendMessage(`§aCannon fired. Maximum travel budget: ${result.range} blocks.`);return;
  }
  if(player.isSneaking){player.sendMessage("§eHold a Cannon Round and interact normally to load the breech.");return;}
  load(block,player,container,slot,item);
 }});
}
