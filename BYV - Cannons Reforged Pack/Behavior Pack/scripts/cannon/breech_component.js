import {ItemStack,system,world} from "@minecraft/server";
import {ActionFormData} from "@minecraft/server-ui";
import {inspectCannon} from "./assembly.js";
import {fireCannon} from "./fire.js";
const ROUND_ITEM="bvc:cannon_round";
const tracked=new Map(),redstoneState=new Map(),locks=new Set();
function positionKey(block){const p=block.location;return `bvc:breech:${block.dimension.id}:${p.x},${p.y},${p.z}`;}
function configKey(block){return positionKey(block)+":config";}
function loadKey(block){return positionKey(block)+":loaded";}
function readConfig(block){try{const v=world.getDynamicProperty(configKey(block));if(typeof v==="string"){const c=JSON.parse(v);if(c&&["manual","redstone"].includes(c.trigger))return {...c,actions:c.actions??{}};if(c&&["seat","wireless"].includes(c.mode))return {...c,trigger:"manual",actions:c.actions??{}};}}catch{}return {trigger:"manual",actions:{jump:"fire"}};}
function writeConfig(block,cfg){let current={};try{current=JSON.parse(world.getDynamicProperty(configKey(block))??"{}");}catch{}world.setDynamicProperty(configKey(block),JSON.stringify({...current,trigger:cfg.trigger==="redstone"?"redstone":"manual"}));}
function setLoaded(block,value){block.setPermutation(block.permutation.withState("bvc:loaded",value));world.setDynamicProperty(loadKey(block),value);}
function syncLoadedState(block){try{const saved=world.getDynamicProperty(loadKey(block));const current=block.permutation.getState("bvc:loaded")===true;if(typeof saved==="boolean"&&saved!==current)block.setPermutation(block.permutation.withState("bvc:loaded",saved));}catch{}}
function getBlockTypeId(dimension,position){try{return dimension.getBlock(position)?.typeId??"minecraft:air";}catch{return "bvc:unavailable";}}
function getInventory(player){return player.getComponent("minecraft:inventory")?.container;}
function load(block,player,container,slot,item){
 if(item?.typeId!==ROUND_ITEM){player.sendMessage("§eHold a Cannon Round and interact to load this breech.");return;}
 const amount=item.amount-1;
 try{setLoaded(block,true);container.setItem(slot,amount>0?new ItemStack(ROUND_ITEM,amount):undefined);}
 catch(error){try{setLoaded(block,false);container.setItem(slot,item);}catch{}player.sendMessage(`§cUnable to load cannon: ${error}.`);}
}
function unload(block,player,container){
 try{setLoaded(block,false);}catch(error){player.sendMessage(`§cUnable to unload cannon: ${error}.`);return;}
 const leftover=container.addItem(new ItemStack(ROUND_ITEM,1));
 if(leftover){try{setLoaded(block,true);}catch{}player.sendMessage("§cYour inventory is full. Make room before unloading.");}
}
function validAssembly(block){const facing=block.permutation.getState("minecraft:facing_direction");return inspectCannon({breechPosition:block.location,facing,readTypeId:p=>getBlockTypeId(block.dimension,p)});}
async function openConfiguration(block,player){
 const cfg=readConfig(block),loaded=block.permutation.getState("bvc:loaded")===true;
 const keys=[["forward","Forward"],["back","Backward"],["left","Left"],["right","Right"],["jump","Jump"]];
 const showMain=async()=>{
  const current=readConfig(block),assembly=validAssembly(block);
  const form=new ActionFormData().title("Steel Sliding Breech - Settings")
   .body(`Status: ${loaded?"Loaded":"Unloaded"}\nAssembly: ${assembly.valid?`${assembly.chambers} chamber(s), ${assembly.barrels} barrel(s)`:assembly.reason}\nTrigger: ${current.trigger==="redstone"?"Redstone":"Manual"}\n\nConfigure the same directional control mapping used by the BYV controller.`);
  if(loaded)form.button("Fire cannon");
  form.button("Configure controls").button("Change trigger source").button("Close");
  const result=await form.show(player);if(result.canceled)return;
  let offset=loaded?1:0;
  if(loaded&&result.selection===0){if(!assembly.valid){player.sendMessage(`§cCannon assembly incomplete or invalid: ${assembly.reason}.`);return;}const shot=fireCannon({block,player,assembly});if(!shot.ok)player.sendMessage(`§cUnable to fire cannon: ${shot.reason}.`);return;}
  if(result.selection===offset){await showKeys();return;}
  if(result.selection===offset+1){await showSource();return;}
 };
 const showKeys=async()=>{
  const current=readConfig(block),form=new ActionFormData().title("Steel Sliding Breech - Controls")
   .body("Select a direction to configure its action.");
  for(const [key,label] of keys)form.button(`${label}: ${current.actions?.[key]==="fire"?"Fire":"No action"}`);
  form.button("Back");
  const result=await form.show(player);if(result.canceled||result.selection===keys.length){await showMain();return;}
  const [key,label]=keys[result.selection],actionForm=new ActionFormData().title(`Control - ${label}`)
   .body("Choose what this control does.")
   .button("Fire").button("No action").button("Back");
  const action=await actionForm.show(player);if(action.canceled||action.selection===2){await showKeys();return;}
  const actions={...(current.actions??{})};if(action.selection===0)actions[key]="fire";else delete actions[key];
  writeConfig(block,{...current,actions});await showKeys();
 };
 const showSource=async()=>{
  const current=readConfig(block),form=new ActionFormData().title("Steel Sliding Breech - Trigger")
   .body("Choose how this stationary breech receives its firing trigger.")
   .button("Manual interaction").button("Redstone").button("Back");
  const result=await form.show(player);if(result.canceled||result.selection===2){await showMain();return;}
  writeConfig(block,{...current,trigger:result.selection===1?"redstone":"manual"});await showMain();
 };
 await showMain();
}
function fireFromRedstone(block){
 if(locks.has(positionKey(block)))return;locks.add(positionKey(block));
 try{
  syncLoadedState(block);if(block.permutation.getState("bvc:loaded")!==true)return;
  const assembly=validAssembly(block);if(!assembly.valid)return;
  const result=fireCannon({block,assembly});if(!result.ok)console.warn(`[BYV Cannons Reforged] Redstone fire failed: ${result.reason}`);
 }catch(error){console.warn(`[BYV Cannons Reforged] Redstone trigger failed: ${error}`);}
 finally{locks.delete(positionKey(block));}
}
export function registerBreechComponent(registry){
 registry.registerCustomComponent("bvc:cannon_breech",{onPlace(event){const block=event.block;if(block)tracked.set(positionKey(block),{dimension:block.dimension,location:block.location});},onPlayerInteract(event){
  const {block,player}=event;if(!block||!player)return;
  syncLoadedState(block);tracked.set(positionKey(block),{dimension:block.dimension,location:block.location});
  const container=getInventory(player);if(!container){player.sendMessage("§cPlayer inventory is unavailable.");return;}
  const slot=player.selectedSlotIndex,item=container.getItem(slot),loaded=block.permutation.getState("bvc:loaded")===true;
  if(player.isSneaking){if(loaded)unload(block,player,container);return;}
  if(item?.typeId===ROUND_ITEM){if(!loaded)load(block,player,container,slot,item);return;}
  openConfiguration(block,player).catch(error=>player.sendMessage(`§cBreech configuration failed: ${error}.`));
 }});
 system.runInterval(()=>{
  for(const [key,entry] of tracked){
   try{
    const block=entry.dimension.getBlock(entry.location);if(!block||block.typeId!=="bvc:steel_sliding_breech"){tracked.delete(key);redstoneState.delete(key);continue;}
    if(readConfig(block).trigger!=="redstone"){redstoneState.set(key,false);continue;}
    const power=block.getRedstonePower()>0,previous=redstoneState.get(key)===true;redstoneState.set(key,power);
    if(power&&!previous)fireFromRedstone(block);
   }catch{tracked.delete(key);redstoneState.delete(key);}
  }
 },2);
}
