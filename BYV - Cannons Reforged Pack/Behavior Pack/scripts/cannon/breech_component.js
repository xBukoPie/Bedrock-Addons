import {ItemStack,system,world} from "@minecraft/server";
import * as ui from "@minecraft/server-ui";
import {inspectCannon} from "./assembly.js";
import {fireCannon} from "./fire.js";
const ROUND_ITEM="bvc:cannon_round";
const tracked=new Map(),redstoneState=new Map(),locks=new Set();
function positionKey(block){const p=block.location;return `bvc:breech:${block.dimension.id}:${p.x},${p.y},${p.z}`;}
function configKey(block){return positionKey(block)+":config";}
function loadKey(block){return positionKey(block)+":loaded";}
function readConfig(block){try{const v=world.getDynamicProperty(configKey(block));if(typeof v==="string"){const c=JSON.parse(v);if(c&&["manual","redstone"].includes(c.trigger))return {...c,actions:c.actions??{}};if(c&&["seat","wireless"].includes(c.mode))return {...c,trigger:"manual",actions:c.actions??{}};}}catch{}return {mode:"manual",trigger:"manual",color:"White",actions:{jump:"fire"}};}
function writeConfig(block,cfg){
 let current={};try{current=JSON.parse(world.getDynamicProperty(configKey(block))??"{}");}catch{}
 const actions={};for(const [key] of KEY_OPTIONS)if(cfg.actions?.[key]==="fire")actions[key]="fire";
 const mode=["manual","seat","wireless","redstone"].includes(cfg.mode)?cfg.mode:(cfg.trigger==="redstone"?"redstone":"manual");
 const color=COLOR_OPTIONS.includes(cfg.color)?cfg.color:"White";
 world.setDynamicProperty(configKey(block),JSON.stringify({...current,mode,trigger:mode==="redstone"?"redstone":"manual",color,actions}));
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
const KEY_OPTIONS=[["forward","⇧ W · Forward"],["back","⇩ S · Backward"],["left","⇦ A · Left"],["right","⇨ D · Right"],["jump","⇡ Space · Jump"]];
const COLOR_OPTIONS=["White","Orange","Magenta","Light Blue","Yellow","Lime","Pink","Gray","Light Gray","Cyan","Purple","Blue","Brown","Green","Red","Black"];
async function openConfiguration(block,player){
 const loaded=block.permutation.getState("bvc:loaded")===true;
 const current=readConfig(block);
 if(!ui.CustomForm||!ui.ObservableBoolean||!ui.ObservableString){
  const result=await new ui.ModalFormData().title("Cannon - Settings")
   .dropdown("Signal source",["Manual","BYV Controller","Cannon Controller","Redstone"],{defaultValueIndex:["manual","seat","wireless","redstone"].indexOf(current.mode??current.trigger)})
   .dropdown("Color",COLOR_OPTIONS,{defaultValueIndex:COLOR_OPTIONS.indexOf(current.color??"White")})
   .toggle("⇧ W · Forward",{defaultValue:current.actions?.forward==="fire"})
   .toggle("⇩ S · Backward",{defaultValue:current.actions?.back==="fire"})
   .toggle("⇦ A · Left",{defaultValue:current.actions?.left==="fire"})
   .toggle("⇨ D · Right",{defaultValue:current.actions?.right==="fire"})
   .toggle("⇡ Space · Jump",{defaultValue:current.actions?.jump==="fire"}).show(player);
  if(result.canceled)return;
  const [mode,color,...values]=result.formValues,actions={};KEY_OPTIONS.forEach(([key],i)=>{if(values[i]===true)actions[key]="fire";});
  writeConfig(block,{mode:["manual","seat","wireless","redstone"][mode],color:COLOR_OPTIONS[color],actions});return;
 }
 let cfg={mode:current.mode??(current.trigger==="redstone"?"redstone":"manual"),color:current.color??"White",actions:{...(current.actions??{})}};
 const title=new ui.ObservableString("Cannon - Settings"),form=new ui.CustomForm(player,title);
 const pages=Object.fromEntries(["main","keys","action","source","color"].map(key=>[key,{visible:new ui.ObservableBoolean(key==="main")}])); 
 const status=new ui.ObservableString(""),keySummary=new ui.ObservableString(""),sourceSummary=new ui.ObservableString(""),colorSummary=new ui.ObservableString("");
 const actionLabels=Object.fromEntries(KEY_OPTIONS.map(([key])=>[key,new ui.ObservableString("")]));
 const actionButtons=Object.fromEntries(KEY_OPTIONS.map(([key])=>[key,new ui.ObservableString("")]));
 const noAction=new ui.ObservableBoolean(true),fireAction=new ui.ObservableBoolean(false),fireDisabled=new ui.ObservableBoolean(!loaded);
 const selected={key:"jump"};
 const refresh=()=>{
  keySummary.setData("§e"+(KEY_OPTIONS.filter(([key])=>cfg.actions?.[key]==="fire").map(([,label])=>label).join(" / ")||"No action"));
  sourceSummary.setData("§e"+({manual:"Manual",seat:"BYV Controller",redstone:"Redstone",wireless:"Cannon Controller"}[cfg.mode]??"Manual"));
  colorSummary.setData("§e"+cfg.color);
  noAction.setData(cfg.actions?.[selected.key]!=="fire");fireAction.setData(cfg.actions?.[selected.key]==="fire");
  for(const [key] of KEY_OPTIONS){const active=cfg.actions?.[key]==="fire";actionLabels[key].setData(active?"§aFire":"§8No action");actionButtons[key].setData(active?"Change action":"Assign action");}
 };
 const save=patch=>{try{writeConfig(block,{...cfg,...patch});cfg={...cfg,...patch};status.setData("§aSettings saved");refresh();}catch(error){status.setData("§c"+String(error));}};
 const go=page=>{for(const key in pages)pages[key].visible.setData(key===page);title.setData("Cannon - "+({main:"Settings",keys:"Buttons",action:KEY_OPTIONS.find(x=>x[0]===selected.key)?.[1]??"Action",source:"Control",color:"Color"}[page]));refresh();};
 const section=(page,heading,description)=>{const visible=pages[page];form.spacer(visible);form.header(heading,visible);form.spacer(visible);if(description){form.label(description,visible);form.spacer(visible);}return visible;};
 const back=page=>{form.spacer(pages[page]);form.divider(pages[page]);form.button("Back",()=>go(page==="action"?"keys":"main"),pages[page]);};
 const main=pages.main;form.spacer(main);form.label("§7Configure the controls for this cannon. Manual loading remains available.",main);form.spacer(main);form.divider(main);
 form.header("Button",main);form.spacer(main);form.label(keySummary,main);form.button("Change button",()=>go("keys"),main);form.spacer(main);form.divider(main);
 form.header("Control",main);form.spacer(main);form.label(sourceSummary,main);form.button("Signal source",()=>go("source"),main);form.spacer(main);form.divider(main);
 form.header("Color",main);form.spacer(main);form.label(colorSummary,main);form.button("Change color",()=>go("color"),main);form.spacer(main);
 if(loaded)form.button("Fire cannon",()=>{
  if(block.permutation.getState("bvc:loaded")!==true){fireDisabled.setData(true);status.setData("§eLoad a Cannon Round before firing.");return;}
  const assembly=validAssembly(block);if(!assembly.valid){status.setData("§c"+assembly.reason);return;}
  const shot=fireCannon({block,player,assembly});if(!shot.ok){status.setData("§c"+shot.reason);return;}
  fireDisabled.setData(true);status.setData("§aFired. Reload the breech to fire again.");
 },{visible:main.visible,disabled:fireDisabled});
 form.label(status,main);form.divider(main);form.button("Close",()=>form.close(),main);
 const keys=section("keys","What each button does","§7Select a key and assign its action.");
 for(const [key,label] of KEY_OPTIONS){form.label("§l§e"+label,keys);form.spacer(keys);form.label(actionLabels[key],keys);form.spacer(keys);form.button(actionButtons[key],()=>{selected.key=key;go("action");},keys);form.divider(keys);form.spacer(keys);}back("keys");
 const actions=section("action","Action for button","§7Fire uses the cannon's manual load. One shot per press. It does not fire when this option is selected.");
 form.button("No action",()=>save({actions:{...cfg.actions,[selected.key]:undefined}}),{visible:actions.visible,disabled:noAction});
 form.button("Fire",()=>save({actions:{...cfg.actions,[selected.key]:"fire"}}),{visible:actions.visible,disabled:fireAction});form.spacer(actions);form.label(status,actions);back("action");
 const source=section("source","Signal source","§7Choose how this cannon receives its firing input.");
 for(const [mode,label] of [["manual","Manual"],["seat","BYV Controller"],["wireless","Cannon Controller"],["redstone","Redstone"]])form.button(label,()=>save({mode}),{visible:source.visible,disabled:cfg.mode===mode});form.label(status,source);back("source");
 const color=section("color","Cannon color","§7Choose the display color for this cannon.");
 for(const value of COLOR_OPTIONS)form.button(value,()=>save({color:value}),{visible:color.visible,disabled:cfg.color===value});form.label(status,color);back("color");
 refresh();const outcome=await form.show();if(outcome?.canceled&&String(outcome.cancelationReason)==="UserBusy")throw Error("Close the other interface and interact again.");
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
 if(item?.typeId===ROUND_ITEM){load(block,player,container,slot,item);return;}
 openConfiguration(block,player).catch(error=>player.sendMessage(`§cBreech settings failed: ${error}`));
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
