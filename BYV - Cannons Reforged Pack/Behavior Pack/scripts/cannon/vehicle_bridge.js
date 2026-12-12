import {ItemStack,world,system,EquipmentSlot,InputButton,ButtonState} from "@minecraft/server";
import {ActionFormData,ModalFormData} from "@minecraft/server-ui";
import {inspectCannon,getCannonPartIds} from "./assembly.js";
import {getRangeForBarrelCount} from "./range.js";
import {spawnProjectile} from "./projectiles.js";
const SEAT="rc_bv:controller_seat_entity",CHASSIS="rc_bv:vehicle_chassis",MOVABLE="rc_bv:movable_block";
const ROUND_ITEM="bvc:cannon_round",WRENCH="rc_bv:wrench",WIRELESS="rc_bv:wireless_control";
const CONFIG_KEY="bvc:mobile_config",LINK_KEY="bvc:cannon_links";
const BYV_BYPASS=new Set(["rc_bv:glue","rc_bv:honey_glue"]);
const PARTS=getCannonPartIds(),PART_IDS=new Set(Object.values(PARTS));
const DIRS={north:{x:0,y:0,z:-1},south:{x:0,y:0,z:1},east:{x:1,y:0,z:0},west:{x:-1,y:0,z:0},up:{x:0,y:1,z:0},down:{x:0,y:-1,z:0}};
const ORIENT={north:[0,-90],south:[180,-90],east:[90,-90],west:[-90,-90],up:[0,0],down:[0,180]};
const locks=new Set(),cooldowns=new Map(),seatInput=new Map();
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
const KEY_OPTIONS=[["forward","Forward"],["back","Backward"],["left","Left"],["right","Right"],["jump","Jump"]];
const COLOR_OPTIONS=["White","Orange","Magenta","Light Blue","Yellow","Lime","Pink","Gray","Light Gray","Cyan","Purple","Blue","Brown","Green","Red","Black"];
function mobileConfigKey(seat,breech){const p=restorationPosition(seat,breech.offset);return `bvc:breech:${seat.dimension.id}:${p.x},${p.y},${p.z}:config`;}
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
 const title=new ui.ObservableString("Steel Sliding Breech - Settings"),form=new ui.CustomForm(player,title);
 const pages=Object.fromEntries(["main","keys","action","source","color"].map(x=>[x,{visible:new ui.ObservableBoolean(x==="main")}])); 
 const status=new ui.ObservableString(""),keySummary=new ui.ObservableString(""),sourceSummary=new ui.ObservableString(""),colorSummary=new ui.ObservableString("");
 const actionLabels=Object.fromEntries(KEY_OPTIONS.map(([k])=>[k,new ui.ObservableString("")]));
 const actionButtons=Object.fromEntries(KEY_OPTIONS.map(([k])=>[k,new ui.ObservableString("")]));
 const noAction=new ui.ObservableBoolean(true),fireAction=new ui.ObservableBoolean(false);
 const selected= {key:"jump"};
 const refresh=()=>{
  keySummary.setData(KEY_OPTIONS.filter(([k])=>cfg.actions[k]==="fire").map(([,v])=>v).join(" / ")||"No firing keys assigned");
  sourceSummary.setData(({manual:"Manual",seat:"BYV Controller",redstone:"Redstone",wireless:"BYV Wireless Controller"})[cfg.mode]??"Manual");
  colorSummary.setData(cfg.color);
  noAction.setData(cfg.actions[selected.key]!=="fire");fireAction.setData(cfg.actions[selected.key]==="fire");
  for(const [k] of KEY_OPTIONS){const active=cfg.actions[k]==="fire";actionLabels[k].setData(active?"§aFire":"§8No action");actionButtons[k].setData(active?"Change action":"Assign action");}
 };
 const save=patch=>{try{cfg=writeConfig(cannon,{...cfg,...patch});status.setData("§aSettings saved");refresh();}catch(e){status.setData("§c"+String(e));}};
 const go=page=>{for(const k in pages)pages[k].visible.setData(k===page);title.setData("Steel Sliding Breech - "+({main:"Settings",keys:"Controls",action:KEY_OPTIONS.find(x=>x[0]===selected.key)?.[1]??"Action",source:"Trigger",color:"Color"}[page]));refresh();};
 const section=(page,heading,desc)=>{const v=pages[page];form.spacer(v);form.header(heading,v);if(desc)form.label(desc,v);form.spacer(v);return v;};
 const back=page=>{form.divider(pages[page]);form.button("Back",()=>go(page==="action"?"keys":"main"),pages[page]);};
 const main=pages.main;
 form.spacer(main);form.label("Configure the breech controls. Assign firing to Forward, Backward, Left, Right, or Jump.",main);form.divider(main);
 form.header("Controls",main);form.label(keySummary,main);form.button("Configure controls",()=>go("keys"),main);form.divider(main);
 form.header("Trigger source",main);form.label(sourceSummary,main);form.button("Change trigger",()=>go("source"),main);form.divider(main);
 form.header("Color",main);form.label(colorSummary,main);form.button("Change color",()=>go("color"),main);form.label(status,main);form.button("Close",()=>form.close(),main);
 const keys=section("keys","Control mapping","Choose a direction and assign its action.");
 for(const [k,label] of KEY_OPTIONS){form.header(label,keys);form.label(actionLabels[k],keys);form.button(actionButtons[k],()=>{selected.key=k;go("action");},keys);form.divider(keys);}back("keys");
 const actions=section("action","Assigned action","Choose whether this control fires the cannon.");
 form.button("No action",()=>save({actions:{...cfg.actions,[selected.key]:undefined}}),{visible:actions.visible,disabled:noAction});
 form.button("Fire",()=>save({actions:{...cfg.actions,[selected.key]:"fire"}}),{visible:actions.visible,disabled:fireAction});form.label(status,actions);back("action");
 const source=section("source","Trigger source","Redstone works on stationary breeches. Use the BYV controller input for breeches mounted on physics objects.");
 for(const [mode,label] of [["manual","Manual interaction"],["seat","BYV controller"],["wireless","BYV wireless controller"],["redstone","Redstone"]])form.button(label,()=>save({mode}),{visible:source.visible,disabled:cfg.mode===mode});form.label(status,source);back("source");
 const color=section("color","Breech color","Saved with this breech configuration.");
 const colorIndex=COLOR_OPTIONS.indexOf(cfg.color);
 form.dropdown("Color",COLOR_OPTIONS,{defaultValueIndex:Math.max(0,colorIndex),callback:value=>save({color:COLOR_OPTIONS[value]})},{visible:color.visible});
 form.label(status,color);back("color");
 refresh();await form.show();
}
async function fallbackSettings(player,cannon,cfg){
 const form=new ModalFormData().title("Steel Sliding Breech - Settings")
  .dropdown("Trigger source",["Manual interaction","BYV controller","BYV wireless controller","Redstone"],{defaultValueIndex:["manual","seat","wireless","redstone"].indexOf(cfg.mode)})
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
 if(!links.includes(cannon.breech.entity.id))links.push(cannon.breech.entity.id);
 item.setDynamicProperty(LINK_KEY,JSON.stringify([...new Set(links)].slice(0,16)));inv.setItem(slot,item);player.sendMessage("§aCannon linked to BYV Wireless Control.");
}
function interact(player,cannon){
 if(!cannon?.breech?.entity||!valid(cannon.breech.entity)||!valid(cannon.seat))return;
 const inventory=player.getComponent("minecraft:inventory")?.container;if(!inventory){player.sendMessage("§cPlayer inventory is unavailable.");return;}
 const slot=player.selectedSlotIndex,item=inventory.getItem(slot),loaded=syncLoad(cannon.seat,cannon.breech);
 if(loaded){
  if(player.isSneaking){try{saveLoad(cannon.seat,cannon.breech,false);}catch{player.sendMessage("§cUnable to unload this breech right now.");return;}const leftover=inventory.addItem(new ItemStack(ROUND_ITEM,1));if(leftover){try{saveLoad(cannon.seat,cannon.breech,true);}catch{}player.sendMessage("§cYour inventory is full. Make room before unloading.");return;}player.sendMessage("§eMobile cannon unloaded.");return;}
  const d=cannon.direction,m=cannon.muzzle;if(!d||!m){player.sendMessage("§cThe current muzzle pose could not be resolved.");return;}
  const origin={x:m.x+d.x*.8,y:m.y+d.y*.8,z:m.z+d.z*.8},range=getRangeForBarrelCount(cannon.scan.barrels);
  try{saveLoad(cannon.seat,cannon.breech,false);}catch{player.sendMessage("§cUnable to update the breech state; firing was cancelled.");return;}
  const shot=spawnProjectile({dimension:cannon.seat.dimension,origin,direction:d,range,ownerId:player.id});if(!shot.ok){try{saveLoad(cannon.seat,cannon.breech,true);}catch{}player.sendMessage(`§cUnable to fire mobile cannon: ${shot.reason}.`);return;}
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
   if(BYV_BYPASS.has(id)||PART_IDS.has(block.typeId)||block.typeId==="rc_bv:controller_seat")return;
   const cannon=findCannon(player,block);if(!cannon)return;event.cancel=true;
   if(id===WRENCH)queue(player,cannon,"settings");else if(id===WIRELESS)queue(player,cannon,"pair");else queue(player,cannon);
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
   if(id===WRENCH)queue(player,cannon,"settings");else if(id===WIRELESS)queue(player,cannon,"pair");else queue(player,cannon);
  }catch{}
 });
 world.afterEvents.itemUse.subscribe(event=>{
  try{const player=event.source,id=event.itemStack?.typeId;if(!player||player.typeId!=="minecraft:player")return;
   if(id===WRENCH){const hit=player.getBlockFromViewDirection({maxDistance:8}),cannon=findCannon(player,hit?.block);if(cannon)queue(player,cannon,"settings");return;}
   if(id===WIRELESS){fireWireless(player,event.itemStack);return;}
   if(id!==ROUND_ITEM)return;const cannon=findCannon(player);if(cannon)queue(player,cannon);
  }catch{}
 });
 world.afterEvents.entitySpawn?.subscribe(event=>{const seat=event.entity;if(seat?.typeId!==SEAT)return;for(const delay of [1,2,3,5,10])system.runTimeout(()=>{try{if(valid(seat))scanSeat(seat);}catch{}},delay);});
 system.runInterval(()=>{const seen=new Set();for(const player of world.getAllPlayers())for(const seat of seatsNear(player)){if(seen.has(seat.id))continue;seen.add(seat.id);try{scanSeat(seat);}catch{}}pollSeatControls();},5);
}
