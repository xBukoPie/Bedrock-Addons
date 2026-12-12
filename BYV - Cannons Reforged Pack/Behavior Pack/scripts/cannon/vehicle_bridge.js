import {ItemStack,world,system,EquipmentSlot,InputButton,ButtonState,InputPermissionCategory} from "@minecraft/server";
import {ActionFormData,ModalFormData} from "@minecraft/server-ui";
import {inspectCannon,getCannonPartIds} from "./assembly.js";
import {getCannonProfile} from "./range.js";
import {spawnProjectile} from "./projectiles.js";
const SEAT="rc_bv:controller_seat_entity",CHASSIS="rc_bv:vehicle_chassis",MOVABLE="rc_bv:movable_block";
const ROUND_ITEM="bvc:cannon_round",WRENCH="rc_bv:wrench",WIRELESS="bvc:cannon_controller";
const CONFIG_KEY="bvc:mobile_config",LINK_KEY="bvc:cannon_links";
const BYV_BYPASS=new Set(["rc_bv:glue","rc_bv:honey_glue"]);
const PARTS=getCannonPartIds(),PART_IDS=new Set(Object.values(PARTS));
const DIRS={north:{x:0,y:0,z:-1},south:{x:0,y:0,z:1},east:{x:1,y:0,z:0},west:{x:-1,y:0,z:0},up:{x:0,y:1,z:0},down:{x:0,y:-1,z:0}};
const ORIENT={north:[0,-90],south:[180,-90],east:[90,-90],west:[-90,-90],up:[0,0],down:[0,180]};
const locks=new Set(),cooldowns=new Map(),seatInput=new Map(),wirelessSessions=new Map(),wirelessInput=new Map(),pairTicks=new Map();
function valid(e){try{const s=e?.isValid;return typeof s==="function"?s.call(e):s===true;}catch{return false;}}
function prop(e,k){try{return Number(e.getProperty("rc_bv:"+k))||0;}catch{return 0;}}
function key(p){return `${Math.round(p.x)},${Math.round(p.y)},${Math.round(p.z)}`;}
function add(a,b){return {x:a.x+b.x,y:a.y+b.y,z:a.z+b.z};}
function sub(a,b){return {x:a.x-b.x,y:a.y-b.y,z:a.z-b.z};}
function dot(a,b){return a.x*b.x+a.y*b.y+a.z*b.z;}
function length(v){return Math.hypot(v.x,v.y,v.z);}
function normalize(v){const n=length(v);return n>1e-8?{x:v.x/n,y:v.y/n,z:v.z/n}:undefined;}
function partType(e){
 try{const id=e.getComponent("minecraft:inventory")?.container?.getItem(0)?.typeId;if(PART_IDS.has(id))return id;}catch{}
 try{const id=e.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand)?.typeId;if(PART_IDS.has(id))return id;}catch{}
 try{const id=e.getDynamicProperty("rc_bv:original_type");if(PART_IDS.has(id))return id;}catch{}
}
function riders(e){try{return e.getComponent("minecraft:rideable")?.getRiders()??[];}catch{return [];}}
function collectParts(seat){
 const queue=riders(seat).slice(),seen=new Set(),parts=[];
 for(let i=0;i<queue.length&&i<4096;i++){const e=queue[i];if(!valid(e)||seen.has(e.id))continue;seen.add(e.id);
  if(e.typeId===CHASSIS){queue.push(...riders(e));continue;}if(e.typeId!==MOVABLE)continue;
  queue.push(...riders(e).filter(x=>x.typeId===MOVABLE));const typeId=partType(e);if(typeId)parts.push({entity:e,typeId,offset:{x:prop(e,"offset_x"),y:prop(e,"offset_y"),z:prop(e,"offset_z")}});
 }return parts;
}
function rotatePose(v,yaw,pitch,roll){
 const y=yaw*Math.PI/180,p=pitch*Math.PI/180,r=-roll*Math.PI/180;
 const x1=v.x,y1=v.y*Math.cos(p)-v.z*Math.sin(p),z1=v.y*Math.sin(p)+v.z*Math.cos(p);
 const x2=x1*Math.cos(r)-y1*Math.sin(r),y2=x1*Math.sin(r)+y1*Math.cos(r);
 return {x:x2*Math.cos(y)-z1*Math.sin(y),y:y2,z:x2*Math.sin(y)+z1*Math.cos(y)};
}
function jointTransform(code,packed,p,vector=false){
 const axis=Math.floor(code/1000),a=(code%1000-500)*Math.PI/180,k=packed-1;
 const center=vector?{x:0,y:0,z:0}:{x:k%129-64,y:Math.floor(k/129)%129-64,z:Math.floor(k/16641)-64};
 const q=sub(p,center),c=Math.cos(a),t=Math.sin(a);
 const r=axis===1?{x:q.x,y:q.y*c-q.z*t,z:q.y*t+q.z*c}:axis===2?{x:q.x*c+q.z*t,y:q.y,z:q.z*c-q.x*t}:{x:q.x*c-q.y*t,y:q.x*t+q.y*c,z:q.z};
 return add(center,r);
}
function servoPoint(e,p,vector=false){
 const j=prop(e,"joint");if(!j)return p;const j2=prop(e,"piv_z"),p2=prop(e,"piv_y");
 if(p2>0&&j2>=1000&&j2<4000&&!prop(e,"jpiv"))p=jointTransform(j2,p2,p,vector);
 return jointTransform(j,prop(e,"piv_x"),p,vector);
}
function poseProp(e,k){
 const v=prop(e,k);if(k!=="rot_y"||v<=500)return v;
 try{const c=e.getComponent("minecraft:riding")?.entityRidingOn;if(c?.typeId===CHASSIS){const r=c.getRotation(),x=((r.x+540)%360+360)%360-180;return ((r.y+x/128+v-100)%360+360)%360-180;}}catch{}
 return v;
}
function partPose(seat,part,local=part.offset){
 const e=part.entity;if(prop(e,"spin_axis")||prop(e,"jpiv")||Math.abs(prop(e,"spin"))>.01)return;
 const j=prop(e,"joint");if(j&&(![1,2,3].includes(Math.floor(j/1000))||prop(e,"piv_x")<1))return;
 if(!j&&["piv_x","piv_y","piv_z"].some(k=>Math.abs(prop(e,k))>.01))return;
 const rotation=v=>rotatePose(servoPoint(e,v),poseProp(e,"rot_y"),prop(e,"pitch"),prop(e,"roll"));
 const vector=v=>rotatePose(servoPoint(e,v,true),poseProp(e,"rot_y"),prop(e,"pitch"),prop(e,"roll"));
 const center=add(seat.location,rotation(local)),basis=[vector({x:1,y:0,z:0}),vector({x:0,y:1,z:0}),vector({x:0,y:0,z:1})];
 if(![center,...basis].every(q=>[q.x,q.y,q.z].every(Number.isFinite)))return;
 return {center,basis};
}
function worldDirection(seat,part,local){
 const p=partPose(seat,part);if(!p)return;
 return normalize({x:p.basis[0].x*local.x+p.basis[1].x*local.y+p.basis[2].x*local.z,y:p.basis[0].y*local.x+p.basis[1].y*local.y+p.basis[2].y*local.z,z:p.basis[0].z*local.x+p.basis[1].z*local.y+p.basis[2].z*local.z});
}
function restorationPosition(seat,offset){const yaw=prop(seat,"rot_y")*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw),p=seat.location;return {x:Math.floor(p.x+offset.x*c-offset.z*s),y:Math.round(p.y-.5)+Math.round(offset.y),z:Math.floor(p.z+offset.x*s+offset.z*c)};}
function loadKey(dim,pos){return `bvc:load:${dim}:${pos.x},${pos.y},${pos.z}`;}
function syncLoad(seat,breech){
 const e=breech.entity,pos=restorationPosition(seat,breech.offset),next=loadKey(seat.dimension.id,pos);let loaded,old;
 try{loaded=e.getDynamicProperty("bvc:mobile_loaded");old=e.getDynamicProperty("bvc:mobile_load_key");}catch{}
 if(typeof loaded!=="boolean"){try{const stored=world.getDynamicProperty(next);loaded=stored===true||stored==="true";if(stored!==undefined){e.setDynamicProperty("bvc:mobile_loaded",loaded);e.setDynamicProperty("bvc:mobile_load_key",next);world.setDynamicProperty(next,undefined);}}catch{loaded=false;}}
 else if(old!==next){try{if(typeof old==="string")world.setDynamicProperty(old,undefined);world.setDynamicProperty(next,loaded);e.setDynamicProperty("bvc:mobile_load_key",next);}catch{}}
 return loaded===true;
}
function saveLoad(seat,breech,loaded){
 const e=breech.entity,pos=restorationPosition(seat,breech.offset),next=loadKey(seat.dimension.id,pos),old=e.getDynamicProperty("bvc:mobile_load_key");
 if(typeof old==="string"&&old!==next)world.setDynamicProperty(old,undefined);
 e.setDynamicProperty("bvc:mobile_loaded",loaded);e.setDynamicProperty("bvc:mobile_load_key",next);world.setDynamicProperty(next,loaded);
}
function align(parts,facing){const a=ORIENT[facing];if(!a)return;for(const p of parts)try{if(Math.abs(prop(p.entity,"block_yaw")-a[0])>.01)p.entity.setProperty("rc_bv:block_yaw",a[0]);if(Math.abs(prop(p.entity,"block_tilt")-a[1])>.01)p.entity.setProperty("rc_bv:block_tilt",a[1]);}catch{}}
function scanSeat(seat){
 if(!valid(seat)||seat.typeId!==SEAT)return [];
 const parts=collectParts(seat),cells=new Map(),duplicates=new Set();
 for(const p of parts){const k=key(p.offset);if(cells.has(k)){cells.delete(k);duplicates.add(k);}else if(!duplicates.has(k))cells.set(k,p);}
 const result=[];
 for(const breech of parts.filter(p=>p.typeId===PARTS.breech)){
  const scans=[];for(const facing of Object.keys(DIRS)){const scan=inspectCannon({breechPosition:breech.offset,facing,readTypeId:p=>cells.get(key(p))?.typeId??"minecraft:air"});if(scan.valid)scans.push({...scan,facing});}
  if(scans.length!==1)continue;const scan=scans[0],dir=DIRS[scan.facing],total=scan.chambers+scan.barrels+(scan.muzzlePosition?1:0),chain=[];
  for(let i=0;i<=total;i++){const p={x:breech.offset.x+dir.x*i,y:breech.offset.y+dir.y*i,z:breech.offset.z+dir.z*i},part=cells.get(key(p));if(part)chain.push(part);}
  if(chain.length<2)continue;const endPart=chain[chain.length-1],muzzle=partPose(seat,endPart)?.center,direction=worldDirection(seat,breech,dir);
  if(!muzzle||!direction)continue;align(chain,scan.facing);syncLoad(seat,breech);syncConfig(seat,breech);result.push({seat,breech,scan,chain,muzzle,direction});
 }return result;
}
function seatsNear(player){
 const found=new Map();try{const mount=player.getComponent("minecraft:riding")?.entityRidingOn;if(valid(mount)&&mount.typeId===SEAT)found.set(mount.id,mount);}catch{}
 try{for(const seat of player.dimension.getEntities({type:SEAT,location:player.location,maxDistance:48}))if(valid(seat))found.set(seat.id,seat);}catch{}return [...found.values()];
}
function findCannon(player,targetBlock,targetEntity){
 let eye,view;try{eye=player.getHeadLocation();view=player.getViewDirection();}catch{return;}
 const max=targetBlock?length(sub({x:targetBlock.x+.5,y:targetBlock.y+.5,z:targetBlock.z+.5},eye))+.6:8;let best;
 for(const seat of seatsNear(player))for(const cannon of scanSeat(seat))for(const part of cannon.chain){
  if(targetEntity&&part.entity.id===targetEntity.id)return cannon;const pose=partPose(seat,part);if(!pose)continue;
  const rel=sub(pose.center,eye),along=dot(rel,view);if(along<0||along>max||along>8)continue;
  const off=length(sub(rel,{x:view.x*along,y:view.y*along,z:view.z*along}));if(off>1.25)continue;
  const score=off*4+along*.02;if(!best||score<best.score)best={...cannon,score};
 }return best;
}
function mobileConfigKey(seat,breech){const p=restorationPosition(seat,breech.offset);return `bvc:breech:${seat.dimension.id}:${p.x},${p.y},${p.z}:config`;}
const KEY_OPTIONS=[["forward","⇧ W · Forward"],["back","⇩ S · Backward"],["left","⇦ A · Left"],["right","⇨ D · Right"],["jump","⇡ Space · Jump"]];
const COLOR_OPTIONS=["White","Orange","Magenta","Light Blue","Yellow","Lime","Pink","Gray","Light Gray","Cyan","Purple","Blue","Brown","Green","Red","Black"];

function readConfig(cannon){
 let raw;try{raw=cannon.breech.entity.getDynamicProperty(CONFIG_KEY);}catch{}
 if(typeof raw!=="string")try{raw=world.getDynamicProperty(mobileConfigKey(cannon.seat,cannon.breech));}catch{}
 try{const v=JSON.parse(raw??"{}");if(v&&["manual","seat","redstone","wireless"].includes(v.mode))return {mode:v.mode,trigger:v.trigger==="redstone"?"redstone":"manual",color:COLOR_OPTIONS.includes(v.color)?v.color:"White",actions:v.actions&&typeof v.actions==="object"?v.actions:{}};}catch{}
 return {mode:"manual",trigger:"manual",color:"White",actions:{jump:"fire"}};
}
function writeConfig(cannon,cfg){
 const clean={mode:["manual","seat","redstone","wireless"].includes(cfg.mode)?cfg.mode:"manual",trigger:cfg.mode==="redstone"?"redstone":"manual",color:COLOR_OPTIONS.includes(cfg.color)?cfg.color:"White",actions:{}};
 for(const [k] of KEY_OPTIONS)if(cfg.actions?.[k]==="fire")clean.actions[k]="fire";
 const raw=JSON.stringify(clean);cannon.breech.entity.setDynamicProperty(CONFIG_KEY,raw);world.setDynamicProperty(mobileConfigKey(cannon.seat,cannon.breech),raw);return clean;
}
function syncConfig(seat,breech){
 const e=breech.entity,key=mobileConfigKey(seat,breech);let raw;
 try{raw=e.getDynamicProperty(CONFIG_KEY);}catch{}
 if(typeof raw!=="string")try{raw=world.getDynamicProperty(key);}catch{}
 if(typeof raw==="string")try{e.setDynamicProperty(CONFIG_KEY,raw);}catch{}
 else try{const fallback=JSON.stringify({mode:"manual",trigger:"manual",color:"White",actions:{jump:"fire"}});e.setDynamicProperty(CONFIG_KEY,fallback);world.setDynamicProperty(key,fallback);}catch{}
 try{world.setDynamicProperty(key,e.getDynamicProperty(CONFIG_KEY));}catch{}
}
async function openSettings(player,cannon){
 if(!valid(player)||!valid(cannon?.breech?.entity))return;
 let cfg=readConfig(cannon);
 if(!ui.CustomForm||!ui.ObservableBoolean||!ui.ObservableString)return fallbackSettings(player,cannon,cfg);
 const title=new ui.ObservableString("Cannon - Settings"),form=new ui.CustomForm(player,title);
 const pages=Object.fromEntries(["main","keys","action","source","color"].map(key=>[key,{visible:new ui.ObservableBoolean(key==="main")}])); 
 const status=new ui.ObservableString(""),keySummary=new ui.ObservableString(""),sourceSummary=new ui.ObservableString(""),colorSummary=new ui.ObservableString("");
 const actionLabels=Object.fromEntries(KEY_OPTIONS.map(([key])=>[key,new ui.ObservableString("")]));
 const actionButtons=Object.fromEntries(KEY_OPTIONS.map(([key])=>[key,new ui.ObservableString("")]));
 const noAction=new ui.ObservableBoolean(true),fireAction=new ui.ObservableBoolean(false),selected={key:"jump"};
 const refresh=()=>{
  keySummary.setData("§e"+(KEY_OPTIONS.filter(([key])=>cfg.actions[key]==="fire").map(([,label])=>label).join(" / ")||"No action"));
  sourceSummary.setData("§e"+({manual:"Manual",seat:"BYV Controller",redstone:"Redstone",wireless:"Cannon Controller"})[cfg.mode]);
  colorSummary.setData("§e"+cfg.color);
  noAction.setData(cfg.actions[selected.key]!=="fire");fireAction.setData(cfg.actions[selected.key]==="fire");
  for(const [key] of KEY_OPTIONS){const active=cfg.actions[key]==="fire";actionLabels[key].setData(active?"§aFire":"§8No action");actionButtons[key].setData(active?"Change action":"Assign action");}
 };
 const save=patch=>{try{cfg=writeConfig(cannon,{...cfg,...patch});status.setData("§aSettings saved");refresh();}catch(error){status.setData("§c"+String(error));}};
 const go=page=>{for(const key in pages)pages[key].visible.setData(key===page);title.setData("Cannon - "+({main:"Settings",keys:"Buttons",action:KEY_OPTIONS.find(x=>x[0]===selected.key)?.[1]??"Action",source:"Control",color:"Color"}[page]));refresh();};
 const section=(page,heading,description)=>{const visible=pages[page];form.spacer(visible);form.header(heading,visible);form.spacer(visible);if(description){form.label(description,visible);form.spacer(visible);}return visible;};
 const back=page=>{form.spacer(pages[page]);form.divider(pages[page]);form.button("Back",()=>go(page==="action"?"keys":"main"),pages[page]);};
 const main=pages.main;form.spacer(main);form.label("§7Configure the controls for this cannon. Manual loading remains available.",main);form.spacer(main);form.divider(main);
 form.header("Button",main);form.spacer(main);form.label(keySummary,main);form.button("Change button",()=>go("keys"),main);form.spacer(main);form.divider(main);
 form.header("Control",main);form.spacer(main);form.label(sourceSummary,main);form.button("Signal source",()=>go("source"),main);form.spacer(main);form.divider(main);
 form.header("Color",main);form.spacer(main);form.label(colorSummary,main);form.button("Change color",()=>go("color"),main);form.spacer(main);form.label(status,main);form.divider(main);form.button("Close",()=>form.close(),main);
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
async function fallbackSettings(player,cannon,cfg){
 const form=new ModalFormData().title("Steel Sliding Breech - Settings")
  .dropdown("Trigger source",["Manual interaction","BYV controller","Cannon Controller","Redstone"],{defaultValueIndex:["manual","seat","wireless","redstone"].indexOf(cfg.mode)})
  .dropdown("Color",COLOR_OPTIONS,{defaultValueIndex:COLOR_OPTIONS.indexOf(cfg.color)})
  .toggle("Forward", {defaultValue:cfg.actions.forward==="fire"})
  .toggle("Backward", {defaultValue:cfg.actions.back==="fire"})
  .toggle("Left", {defaultValue:cfg.actions.left==="fire"})
  .toggle("Right", {defaultValue:cfg.actions.right==="fire"})
  .toggle("Jump", {defaultValue:cfg.actions.jump==="fire"});
 const result=await form.show(player);if(result.canceled)return;
 const [mode,color,...toggles]=result.formValues,actions={};KEY_OPTIONS.forEach(([k],i)=>{if(toggles[i]===true)actions[k]="fire";});
 writeConfig(cannon,{mode:["manual","seat","wireless","redstone"][mode],color:COLOR_OPTIONS[color],actions});
}
function pairWireless(player,cannon){
 const inv=player.getComponent("minecraft:inventory")?.container,slot=player.selectedSlotIndex,item=inv?.getItem(slot);if(item?.typeId!==WIRELESS)return;
 let links=[];try{links=JSON.parse(item.getDynamicProperty(LINK_KEY)??"[]");}catch{}if(!Array.isArray(links))links=[];
 if(!links.includes(cannon.breech.entity.id)){if(links.length>=16){player.sendMessage("§cThis controller already has 16 linked cannons.");return;}links.push(cannon.breech.entity.id);}
 const clean=[...new Set(links)].slice(0,16);item.setDynamicProperty(LINK_KEY,JSON.stringify(clean));
 try{item.setLore(["§7BYV Cannons Reforged","§7Linked cannons: "+clean.length+"/16","§8Interact with a cannon to link it.","§8Use in the air to activate control.","§8Sneak to deactivate control."]);}catch{}
 inv.setItem(slot,item);writeConfig(cannon,{...readConfig(cannon),mode:"wireless"});
 pairTicks.set(player.id,system.currentTick);
 player.sendMessage("§aCannon linked to Cannon Controller.");
}
function readWirelessLinks(item){
 if(item?.typeId!==WIRELESS)return [];
 try{const value=JSON.parse(item.getDynamicProperty(LINK_KEY)??"[]");return Array.isArray(value)?value.filter(x=>typeof x==="string").slice(0,16):[];}catch{return [];}
}
function heldWireless(player){
 const inventory=player.getComponent("minecraft:inventory")?.container,item=inventory?.getItem(player.selectedSlotIndex);
 return item?.typeId===WIRELESS?{inventory,item,slot:player.selectedSlotIndex,links:readWirelessLinks(item)}:undefined;
}
function inputKeys(player){
 const movement=player.inputInfo.getMovementVector();
 return {forward:movement.y>.3,back:movement.y<-.3,left:movement.x>.3,right:movement.x<-.3,jump:player.inputInfo.getButtonState(InputButton.Jump)===ButtonState.Pressed};
}
function restoreWirelessControl(player,announce=false){
 const active=wirelessSessions.get(player.id);wirelessSessions.delete(player.id);wirelessInput.delete(player.id);
 let saved;try{saved=JSON.parse(player.getDynamicProperty("bvc:controller_permissions")??"null");}catch{}
 try{
  if(saved&&typeof saved==="object"){
   if(typeof saved.movement==="boolean")player.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement,saved.movement);
   if(typeof saved.jump==="boolean")player.inputPermissions.setPermissionCategory(InputPermissionCategory.Jump,saved.jump);
  }
  player.setDynamicProperty("bvc:controller_permissions",undefined);
 }catch{}
 if(announce&&active)try{player.onScreenDisplay.setActionBar("§7Cannon Controller deactivated");}catch{}
}
function startWirelessControl(player){
 if(wirelessSessions.has(player.id)){restoreWirelessControl(player,true);return;}
 if(system.currentTick-(pairTicks.get(player.id)??-1000)<8)return;
 const held=heldWireless(player);if(!held||held.links.length===0){player.sendMessage("§eLink the Cannon Controller to a cannon first.");return;}
 const nearby=seatsNear(player).flatMap(seat=>scanSeat(seat));
 const ready=nearby.filter(c=>held.links.includes(c.breech.entity.id)&&readConfig(c).mode==="wireless");
 if(!ready.length){player.sendMessage("§eNo linked cannon is available nearby.");return;}
 const mount=player.getComponent("minecraft:riding")?.entityRidingOn;
 try{
  const movement=player.inputPermissions.isPermissionCategoryEnabled(InputPermissionCategory.Movement);
  const jump=player.inputPermissions.isPermissionCategoryEnabled(InputPermissionCategory.Jump);
  player.setDynamicProperty("bvc:controller_permissions",JSON.stringify({movement,jump}));
  if(mount?.typeId===SEAT)player.inputPermissions.setPermissionCategory(InputPermissionCategory.Jump,false);
  else{player.inputPermissions.setPermissionCategory(InputPermissionCategory.Movement,false);player.inputPermissions.setPermissionCategory(InputPermissionCategory.Jump,false);}
  wirelessSessions.set(player.id,{links:held.links.slice(),dimension:player.dimension.id,mount:mount?.id??null});
  wirelessInput.set(player.id,inputKeys(player));
  player.onScreenDisplay.setActionBar("§aCannon Controller active §7· Move to fire assigned controls · Sneak to stop");
 }catch(error){restoreWirelessControl(player);player.sendMessage("§cUnable to activate Cannon Controller: "+String(error));}
}
function fireWireless(player,keys,links){
 const linked=Array.isArray(links)?links:heldWireless(player)?.links??[];
 if(!linked.length)return;
 for(const seat of seatsNear(player))for(const cannon of scanSeat(seat)){
  if(!linked.includes(cannon.breech.entity.id)||readConfig(cannon).mode!=="wireless")continue;
  const cfg=readConfig(cannon);if(keys.some(key=>cfg.actions[key]==="fire"))queue(player,cannon);
 }
}
function pollWirelessControl(){
 for(const player of world.getAllPlayers())try{
  const active=wirelessSessions.get(player.id);if(!active)continue;
  const held=heldWireless(player),mount=player.getComponent("minecraft:riding")?.entityRidingOn;
  if(player.isSneaking||!held||JSON.stringify(held.links)!==JSON.stringify(active.links)||player.dimension.id!==active.dimension||(mount?.id??null)!==active.mount){restoreWirelessControl(player,true);continue;}
  const next=inputKeys(player),previous=wirelessInput.get(player.id)??next,pressed=[];
  for(const [key] of KEY_OPTIONS)if(next[key]&&!previous[key])pressed.push(key);
  wirelessInput.set(player.id,next);if(pressed.length)fireWireless(player,pressed,active.links);
  try{const activeKeys=KEY_OPTIONS.filter(([key])=>next[key]).map(([,label])=>label).join(" · ");player.onScreenDisplay.setActionBar("§aCannon Controller active§r§7"+(activeKeys?" · "+activeKeys:""));}catch{}
 }catch{restoreWirelessControl(player,true);}
}
function interact(player,cannon){
 if(!cannon?.breech?.entity||!valid(cannon.breech.entity)||!valid(cannon.seat))return;
 const inventory=player.getComponent("minecraft:inventory")?.container;if(!inventory){player.sendMessage("§cPlayer inventory is unavailable.");return;}
 const slot=player.selectedSlotIndex,item=inventory.getItem(slot),loaded=syncLoad(cannon.seat,cannon.breech);
 if(loaded){
  if(player.isSneaking){try{saveLoad(cannon.seat,cannon.breech,false);}catch{player.sendMessage("§cUnable to unload this breech right now.");return;}const leftover=inventory.addItem(new ItemStack(ROUND_ITEM,1));if(leftover){try{saveLoad(cannon.seat,cannon.breech,true);}catch{}player.sendMessage("§cYour inventory is full. Make room before unloading.");return;}player.sendMessage("§eMobile cannon unloaded.");return;}
  const d=cannon.direction,m=cannon.muzzle;if(!d||!m){player.sendMessage("§cThe current muzzle pose could not be resolved.");return;}
  const origin={x:m.x+d.x*.8,y:m.y+d.y*.8,z:m.z+d.z*.8},profile=getCannonProfile(cannon.scan.barrels,cannon.scan.chambers);
  try{saveLoad(cannon.seat,cannon.breech,false);}catch{player.sendMessage("§cUnable to update the breech state; firing was cancelled.");return;}
  const shot=spawnProjectile({dimension:cannon.seat.dimension,origin,direction:d,range:profile.range,speed:profile.speed,ownerId:player.id});if(!shot.ok){try{saveLoad(cannon.seat,cannon.breech,true);}catch{}player.sendMessage(`§cUnable to fire mobile cannon: ${shot.reason}.`);return;}
  try{for(const nearby of cannon.seat.dimension.getPlayers({location:origin,maxDistance:20}))nearby.runCommand("camerashake add @s 0.7 0.25 positional");}catch{}return;
 }
 if(player.isSneaking)return;
 if(item?.typeId!==ROUND_ITEM)return;
 const amount=item.amount-1;try{saveLoad(cannon.seat,cannon.breech,true);inventory.setItem(slot,amount>0?new ItemStack(ROUND_ITEM,amount):undefined);}catch(error){try{saveLoad(cannon.seat,cannon.breech,false);inventory.setItem(slot,item);}catch{}player.sendMessage(`§cUnable to load mobile cannon: ${error}.`);return;}player.sendMessage("§aMobile cannon loaded.");
}
function queue(player,cannon,action="interact"){
 const id=cannon?.breech?.entity?.id;if(!id||locks.has(id)||system.currentTick-(cooldowns.get(id)??-1000)<5)return;
 locks.add(id);system.run(()=>{try{if(!valid(player)||!valid(cannon?.breech?.entity))return;
  if(action==="settings")openSettings(player,cannon).catch(e=>player.sendMessage(`§cCannon settings: ${e}`));
  else if(action==="pair")pairWireless(player,cannon);else interact(player,cannon);
 }catch(e){try{player.sendMessage(`§c[BYV Cannons Reforged] ${e}`);}catch{}}
 finally{locks.delete(id);cooldowns.set(id,system.currentTick);}});
}
function pollSeatControls(){
 for(const player of world.getAllPlayers())try{
  const mount=player.getComponent("minecraft:riding")?.entityRidingOn;if(!valid(mount)||mount.typeId!==SEAT)continue;
  const mv=player.inputInfo.getMovementVector(),next={forward:mv.y>.3,back:mv.y<-.3,left:mv.x>.3,right:mv.x<-.3,jump:player.inputInfo.getButtonState(InputButton.Jump)===ButtonState.Pressed};
  const previous=seatInput.get(player.id)??{};
  for(const cannon of scanSeat(mount)){const cfg=readConfig(cannon);if((cfg.mode==="seat"||cfg.mode==="wireless")&&Object.keys(next).some(k=>next[k]&&!previous[k]&&cfg.actions[k]==="fire"))queue(player,cannon);}
  seatInput.set(player.id,next);
 }catch{}
}
function fireWireless(player,item){
 let links=[];try{links=JSON.parse(item.getDynamicProperty(LINK_KEY)??"[]");}catch{}if(!Array.isArray(links)||!links.length)return;
 for(const seat of seatsNear(player))for(const cannon of scanSeat(seat))if(links.includes(cannon.breech.entity.id)&&readConfig(cannon).mode==="wireless")queue(player,cannon);
}
export function registerVehicleBridge(){
 world.beforeEvents.playerInteractWithBlock.subscribe(event=>{
  try{const {player,block,itemStack}=event,id=itemStack?.typeId;if(!player||!block||![ROUND_ITEM,WRENCH,WIRELESS].includes(id))return;
   if(BYV_BYPASS.has(id)||(PART_IDS.has(block.typeId)&&id!==WIRELESS)||block.typeId==="rc_bv:controller_seat")return;
   const cannon=findCannon(player,block);if(!cannon)return;event.cancel=true;
   if(id===WRENCH)queue(player,cannon,"settings");else if(id===WIRELESS){pairTicks.set(player.id,system.currentTick);queue(player,cannon,"pair");}else queue(player,cannon);
  }catch{}
 });
 world.beforeEvents.playerInteractWithEntity?.subscribe(event=>{
  try{const {player,target,itemStack}=event;if(!player||itemStack?.typeId!==WRENCH||target?.typeId!==MOVABLE)return;
   const cannon=findCannon(player,undefined,target);if(!cannon)return;
   event.cancel=true;queue(player,cannon,"settings");
  }catch{}
 });
 world.afterEvents.playerInteractWithEntity?.subscribe(event=>{
  try{const {player,target,itemStack}=event,id=itemStack?.typeId;if(!player||target?.typeId!==MOVABLE||![ROUND_ITEM,WRENCH,WIRELESS].includes(id))return;
   const cannon=findCannon(player,undefined,target);if(!cannon)return;
   if(id===WRENCH)queue(player,cannon,"settings");else if(id===WIRELESS){pairTicks.set(player.id,system.currentTick);queue(player,cannon,"pair");}else queue(player,cannon);
  }catch{}
 });
 world.afterEvents.itemUse.subscribe(event=>{
  try{const player=event.source,id=event.itemStack?.typeId;if(!player||player.typeId!=="minecraft:player")return;
   if(id===WRENCH){const hit=player.getBlockFromViewDirection({maxDistance:8}),cannon=findCannon(player,hit?.block);if(cannon)queue(player,cannon,"settings");return;}
   if(id===WIRELESS){startWirelessControl(player);return;}
   if(id!==ROUND_ITEM)return;const cannon=findCannon(player);if(cannon)queue(player,cannon);
  }catch{}
 });
 world.afterEvents.entitySpawn?.subscribe(event=>{const seat=event.entity;if(seat?.typeId!==SEAT)return;for(const delay of [1,2,3,5,10])system.runTimeout(()=>{try{if(valid(seat))scanSeat(seat);}catch{}},delay);});
 system.runInterval(()=>{const seen=new Set();for(const player of world.getAllPlayers())for(const seat of seatsNear(player)){if(seen.has(seat.id))continue;seen.add(seat.id);try{scanSeat(seat);}catch{}}pollSeatControls();pollWirelessControl();},1);
 world.beforeEvents.playerLeave?.subscribe(event=>restoreWirelessControl(event.player));
 world.afterEvents.playerSpawn?.subscribe(event=>restoreWirelessControl(event.player));
}
