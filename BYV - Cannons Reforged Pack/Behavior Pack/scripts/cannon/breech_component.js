import {ItemStack,system,world} from "@minecraft/server";
import * as ui from "@minecraft/server-ui";
import {inspectCannon} from "./assembly.js";
import {fireCannon} from "./fire.js";
const ROUND_ITEM="bvc:cannon_round";
const tracked=new Map(),redstoneState=new Map(),locks=new Set();
function positionKey(block){const p=block.location;return `bvc:breech:${block.dimension.id}:${p.x},${p.y},${p.z}`;}
function configKey(block){return positionKey(block)+":config";}
function loadKey(block){return positionKey(block)+":loaded";}
function readConfig(block){try{const v=world.getDynamicProperty(configKey(block));if(typeof v==="string"){const c=JSON.parse(v);if(c&&["manual","redstone"].includes(c.trigger))return {...c,actions:c.actions??{}};if(c&&["seat","wireless"].includes(c.mode))return {...c,trigger:"manual",actions:c.actions??{}};}}catch{}return {trigger:"manual",actions:{jump:"fire"}};}
function writeConfig(block,cfg){
 let current={};try{current=JSON.parse(world.getDynamicProperty(configKey(block))??"{}");}catch{}
 const actions={};for(const [key] of KEY_OPTIONS)if(cfg.actions?.[key]==="fire")actions[key]="fire";
 world.setDynamicProperty(configKey(block),JSON.stringify({...current,mode:cfg.trigger==="redstone"?"redstone":"manual",trigger:cfg.trigger==="redstone"?"redstone":"manual",actions}));
}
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
const KEY_OPTIONS=[["forward","Forward"],["back","Backward"],["left","Left"],["right","Right"],["jump","Jump"]];
async function openConfiguration(block,player){
 const loaded=block.permutation.getState("bvc:loaded")===true;
 if(!ui.CustomForm||!ui.ObservableBoolean||!ui.ObservableString){
  const current=readConfig(block),form=new ui.ModalFormData().title("Steel Sliding Breech - Settings")
   .dropdown("Trigger source",["Manual interaction","Redstone"],{defaultValueIndex:current.trigger==="redstone"?1:0})
   .toggle("Forward",{defaultValue:current.actions?.forward==="fire"})
   .toggle("Backward",{defaultValue:current.actions?.back==="fire"})
   .toggle("Left",{defaultValue:current.actions?.left==="fire"})
   .toggle("Right",{defaultValue:current.actions?.right==="fire"})
   .toggle("Jump",{defaultValue:current.actions?.jump==="fire"});
  const result=await form.show(player);if(result.canceled)return;
  const [trigger,...values]=result.formValues,actions={};KEY_OPTIONS.forEach(([key],i)=>{if(values[i]===true)actions[key]="fire";});
  writeConfig(block,{trigger:trigger===1?"redstone":"manual",actions});return;
 }
 let cfg=readConfig(block);
 const title=new ui.ObservableString("Steel Sliding Breech - Settings"),form=new ui.CustomForm(player,title);
 const pages=Object.fromEntries(["main","keys","action","source"].map(key=>[key,{visible:new ui.ObservableBoolean(key==="main")}]));
 const status=new ui.ObservableString(""),keySummary=new ui.ObservableString(""),sourceSummary=new ui.ObservableString("");
 const actionLabels=Object.fromEntries(KEY_OPTIONS.map(([key])=>[key,new ui.ObservableString("")]));
 const actionButtons=Object.fromEntries(KEY_OPTIONS.map(([key])=>[key,new ui.ObservableString("")]));
 const noAction=new ui.ObservableBoolean(true),fireAction=new ui.ObservableBoolean(false);
 const selected={key:"jump"};
 const refresh=()=>{
  keySummary.setData(KEY_OPTIONS.filter(([key])=>cfg.actions?.[key]==="fire").map(([,label])=>label).join(" / ")||"No firing keys assigned");
  sourceSummary.setData(cfg.trigger==="redstone"?"Redstone":"Manual");
  noAction.setData(cfg.actions?.[selected.key]!=="fire");fireAction.setData(cfg.actions?.[selected.key]==="fire");
  for(const [key] of KEY_OPTIONS){const active=cfg.actions?.[key]==="fire";actionLabels[key].setData(active?"§aFire":"§8No action");actionButtons[key].setData(active?"Change action":"Assign action");}
 };
 const save=patch=>{try{writeConfig(block,{...cfg,...patch});cfg=readConfig(block);status.setData("§aSettings saved");refresh();}catch(error){status.setData("§c"+String(error));}};
 const go=page=>{for(const key in pages)pages[key].visible.setData(key===page);title.setData("Steel Sliding Breech - "+({main:"Settings",keys:"Controls",action:KEY_OPTIONS.find(x=>x[0]===selected.key)?.[1]??"Action",source:"Trigger"}[page]));refresh();};
 const section=(page,heading,description)=>{const visible=pages[page];form.spacer(visible);form.header(heading,visible);if(description)form.label(description,visible);form.spacer(visible);return visible;};
 const back=page=>{form.divider(pages[page]);form.button("Back",()=>go(page==="action"?"keys":"main"),pages[page]);};
 const main=pages.main;form.spacer(main);form.label("Configure the breech controls using the same directional mapping as the BYV controller.",main);form.divider(main);
 form.header("Controls",main);form.label(keySummary,main);form.button("Configure controls",()=>go("keys"),main);form.divider(main);
 form.header("Trigger source",main);form.label(sourceSummary,main);form.button("Change trigger",()=>go("source"),main);
 if(loaded)form.button("Fire cannon",()=>{const assembly=validAssembly(block);if(!assembly.valid){status.setData("§c"+assembly.reason);return;}const shot=fireCannon({block,player,assembly});if(!shot.ok)status.setData("§c"+shot.reason);else form.close();},main);
 form.label(status,main);form.button("Close",()=>form.close(),main);
 const keys=section("keys","Control mapping","Choose a direction and assign its action.");
 for(const [key,label] of KEY_OPTIONS){form.header(label,keys);form.label(actionLabels[key],keys);form.button(actionButtons[key],()=>{selected.key=key;go("action");},keys);form.divider(keys);}back("keys");
 const action=section("action","Assigned action","Choose whether this control fires the cannon.");
 form.button("No action",()=>save({actions:{...cfg.actions,[selected.key]:undefined}}),{visible:action.visible,disabled:noAction});
 form.button("Fire",()=>save({actions:{...cfg.actions,[selected.key]:"fire"}}),{visible:action.visible,disabled:fireAction});form.label(status,action);back("action");
 const source=section("source","Trigger source","Redstone is available for stationary breeches. BYV controller input is handled by the mobile controller bridge.");
 for(const [trigger,label] of [["manual","Manual interaction"],["redstone","Redstone"]])form.button(label,()=>save({trigger}),{visible:source.visible,disabled:cfg.trigger===trigger});form.label(status,source);back("source");
 refresh();await form.show();
}

function trackBlock(block){
 if(!block||block.typeId!=="bvc:steel_sliding_breech")return;
 const p=block.location,key=`${block.dimension.id}:${p.x},${p.y},${p.z}`;
 tracked.set(key,{dimension:block.dimension,position:{x:p.x,y:p.y,z:p.z}});
}
function interactBreech(block,player,itemStack){
 if(!block||!player||block.typeId!=="bvc:steel_sliding_breech")return;
 syncLoadedState(block);
 const container=getInventory(player);if(!container){player.sendMessage("§cPlayer inventory is unavailable.");return;}
 const slot=player.selectedSlotIndex,item=container.getItem(slot)??itemStack;
 const loaded=block.permutation.getState("bvc:loaded")===true;
 if(loaded){
  if(player.isSneaking){unload(block,player,container);return;}
  openConfiguration(block,player).catch(error=>player.sendMessage(`§cBreech settings failed: ${error}`));
  return;
 }
 if(player.isSneaking){player.sendMessage("§eHold a Cannon Round and interact to load this breech.");return;}
 if(item?.typeId!==ROUND_ITEM){player.sendMessage("§eHold a Cannon Round and interact to load this breech.");return;}
 load(block,player,container,slot,item);
}
function pollRedstone(){
 for(const [key,entry] of tracked){
  try{
   const block=entry.dimension.getBlock(entry.position);
   if(!block||block.typeId!=="bvc:steel_sliding_breech"){tracked.delete(key);redstoneState.delete(key);continue;}
   const power=typeof block.getRedstonePower==="function"?block.getRedstonePower():0;
   const powered=Number.isFinite(power)&&power>0,previous=redstoneState.get(key)===true;
   redstoneState.set(key,powered);
   if(powered&&!previous&&readConfig(block).trigger==="redstone"&&block.permutation.getState("bvc:loaded")===true){
    const assembly=validAssembly(block);
    if(assembly.valid){const result=fireCannon({block,assembly});if(!result.ok)console.warn(`[BYV Cannons Reforged] Redstone firing failed: ${result.reason}`);}
   }
  }catch{}
 }
}
export function registerBreechComponent(registry){
 registry.registerCustomComponent("bvc:cannon_breech",{
  onPlace(event){trackBlock(event.block);},
 });
 world.beforeEvents.playerInteractWithBlock.subscribe(event=>{
  try{
   if(event.block?.typeId!=="bvc:steel_sliding_breech")return;
   event.cancel=true;
   const {block,player,itemStack}=event;
   system.run(()=>{try{interactBreech(block,player,itemStack);}catch(error){try{player.sendMessage(`§cBreech interaction failed: ${error}`);}catch{}}});
  }catch{}
 });
 world.afterEvents.playerPlaceBlock.subscribe(event=>trackBlock(event.block));
 system.runInterval(pollRedstone,2);
}
