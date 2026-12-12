import {ItemStack,system,world} from "@minecraft/server";
import {showBYVSettings} from "./settings_ui.js";
import {inspectCannon} from "./assembly.js";
import {fireCannon} from "./fire.js";
const ROUND_ITEM="bvc:cannon_round",WRENCH="rc_bv:wrench";
const tracked=new Map(),redstoneState=new Map(),interactionTicks=new Map(),loadedNoticeTicks=new Map();
const COLORS=["Undefined","White","Orange","Magenta","Light Blue","Yellow","Lime","Pink","Gray","Light Gray","Cyan","Purple","Blue","Brown","Green","Red","Black"];
function posKey(b){const p=b.location;return `bvc:breech:${b.dimension.id}:${p.x},${p.y},${p.z}`;}
function readConfig(b){try{const c=JSON.parse(world.getDynamicProperty(posKey(b)+":config")??"{}");return {mode:c.mode==="redstone"||c.trigger==="redstone"?"redstone":"controller",color:COLORS.includes(c.color)?c.color:"Undefined"};}catch{return {mode:"controller",color:"Undefined"};}}
function writeConfig(b,c){world.setDynamicProperty(posKey(b)+":config",JSON.stringify({mode:c.mode==="redstone"?"redstone":"controller",color:COLORS.includes(c.color)?c.color:"Undefined"}));}
function setLoaded(b,v){b.setPermutation(b.permutation.withState("bvc:loaded",v));world.setDynamicProperty(posKey(b)+":loaded",v);}
function syncLoaded(b){try{const v=world.getDynamicProperty(posKey(b)+":loaded");if(typeof v==="boolean"&&v!==(b.permutation.getState("bvc:loaded")===true))b.setPermutation(b.permutation.withState("bvc:loaded",v));}catch{}}
function typeAt(d,p){try{return d.getBlock(p)?.typeId??"minecraft:air";}catch{return "bvc:unavailable";}}
function assembly(b){return inspectCannon({breechPosition:b.location,facing:b.permutation.getState("minecraft:facing_direction"),readTypeId:p=>typeAt(b.dimension,p)});}
function track(b){if(b?.typeId!=="bvc:steel_sliding_breech")return;const p=b.location;tracked.set(`${b.dimension.id}:${p.x},${p.y},${p.z}`,{dimension:b.dimension,position:{x:p.x,y:p.y,z:p.z}});}
function load(b,p,container,slot,item){
 if(b.permutation.getState("bvc:loaded")===true){
  const k=p.id+":"+posKey(b);
  if(loadedNoticeTicks.get(k)!==true){loadedNoticeTicks.set(k,true);p.sendMessage("§eThis breech is already Loaded.");}
  return;
 }
 const old=item.amount;try{setLoaded(b,true);loadedNoticeTicks.delete(p.id+":"+posKey(b));container.setItem(slot,old>1?new ItemStack(ROUND_ITEM,old-1):undefined);p.sendMessage("§aCannon loaded.");}
 catch(e){try{setLoaded(b,false);container.setItem(slot,item);}catch{}p.sendMessage("§cUnable to load cannon: "+e);}
}
async function settings(b,p){
 syncLoaded(b);const cfg=readConfig(b),loaded=b.permutation.getState("bvc:loaded")===true;
 await showBYVSettings(p,{title:"Steel Sliding Breech - Settings",status:loaded?"Loaded":"Empty",mode:cfg.mode,color:cfg.color,colors:COLORS,onSave:patch=>writeConfig(b,{...cfg,...patch})});
}
function interact(b,p,item){
 const inv=p.getComponent("minecraft:inventory")?.container;if(!inv)return;
 const slot=p.selectedSlotIndex,held=inv.getItem(slot)??item;
 if(held?.typeId===ROUND_ITEM){load(b,p,inv,slot,held);return;}
 if(held?.typeId===WRENCH)settings(b,p).catch(e=>p.sendMessage("§cBreech settings failed: "+e));
}
function redstone(){
 for(const [k,e] of tracked)try{
  const b=e.dimension.getBlock(e.position);if(!b||b.typeId!=="bvc:steel_sliding_breech"){tracked.delete(k);redstoneState.delete(k);continue;}
  const power=typeof b.getRedstonePower==="function"?b.getRedstonePower():0,now=Number.isFinite(power)&&power>0,was=redstoneState.get(k)===true;redstoneState.set(k,now);
  if(now&&!was&&readConfig(b).mode==="redstone"&&b.permutation.getState("bvc:loaded")===true){const a=assembly(b);if(a.valid){const r=fireCannon({block:b,assembly:a});if(!r.ok)console.warn("[BYV Cannons Reforged] Redstone firing failed: "+r.reason);}}
 }catch{}
}
export function registerBreechComponent(registry){
 registry.registerCustomComponent("bvc:cannon_breech",{onPlace(e){track(e.block);}});
 world.beforeEvents.playerInteractWithBlock.subscribe(e=>{
  try{const {block,player,itemStack}=e;if(block?.typeId!=="bvc:steel_sliding_breech"||!player)return;
   const id=itemStack?.typeId;if(id!==ROUND_ITEM&&id!==WRENCH)return;
   e.cancel=true;
   const k=player.id+":"+posKey(block),now=system.currentTick;
   if(now-(interactionTicks.get(k)??-1000)<4)return;
   interactionTicks.set(k,now);
   system.run(()=>{try{interact(block,player,itemStack);}catch(err){try{player.sendMessage("§cBreech interaction failed: "+err);}catch{}}});
  }catch{}
 });
 world.afterEvents.playerPlaceBlock.subscribe(e=>track(e.block));
 system.runInterval(redstone,2);
}