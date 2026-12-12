import {ItemStack,world,system,EquipmentSlot} from "@minecraft/server";
import {inspectCannon,getCannonPartIds} from "./assembly.js";
import {getRangeForBarrelCount} from "./range.js";
import {spawnProjectile} from "./projectiles.js";
const SEAT="rc_bv:controller_seat_entity",CHASSIS="rc_bv:vehicle_chassis",MOVABLE="rc_bv:movable_block";
const ROUND_ITEM="bvc:cannon_round",FLINT="minecraft:flint_and_steel";
const BYV_BYPASS=new Set(["rc_bv:wrench","rc_bv:glue","rc_bv:honey_glue"]);
const PARTS=getCannonPartIds(),PART_IDS=new Set(Object.values(PARTS));
const DIRS={north:{x:0,y:0,z:-1},south:{x:0,y:0,z:1},east:{x:1,y:0,z:0},west:{x:-1,y:0,z:0},up:{x:0,y:1,z:0},down:{x:0,y:-1,z:0}};
const ORIENT={north:[0,-90],south:[180,-90],east:[90,-90],west:[-90,-90],up:[0,0],down:[0,180]};
const lastUse=new Map();
function valid(e){try{const s=e?.isValid;return typeof s==="function"?s.call(e):s===true;}catch{return false;}}
function prop(e,k){try{return Number(e.getProperty(`rc_bv:${k}`))||0;}catch{return 0;}}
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
 for(let i=0;i<queue.length&&i<4096;i++){
  const e=queue[i];if(!valid(e)||seen.has(e.id))continue;seen.add(e.id);
  if(e.typeId===CHASSIS){queue.push(...riders(e));continue;}
  if(e.typeId!==MOVABLE)continue;
  queue.push(...riders(e).filter(x=>x.typeId===MOVABLE));
  const typeId=partType(e);if(typeId)parts.push({entity:e,typeId,offset:{x:prop(e,"offset_x"),y:prop(e,"offset_y"),z:prop(e,"offset_z")}});
 }
 return parts;
}
function rotate(v,yaw,pitch,roll){
 const y=yaw*Math.PI/180,p=pitch*Math.PI/180,r=-roll*Math.PI/180;
 const x1=v.x,y1=v.y*Math.cos(p)-v.z*Math.sin(p),z1=v.y*Math.sin(p)+v.z*Math.cos(p);
 const x2=x1*Math.cos(r)-y1*Math.sin(r),y2=x1*Math.sin(r)+y1*Math.cos(r);
 return {x:x2*Math.cos(y)-z1*Math.sin(y),y:y2,z:x2*Math.sin(y)+z1*Math.cos(y)};
}
function angles(seat){return {yaw:prop(seat,"rot_y"),pitch:prop(seat,"pitch"),roll:prop(seat,"roll")};}
function worldPoint(seat,local){const a=angles(seat);return add(seat.location,rotate(local,a.yaw,a.pitch,a.roll));}
function worldDirection(seat,local){const a=angles(seat);return normalize(rotate(local,a.yaw,a.pitch,a.roll));}
function restorationPosition(seat,offset){
 const yaw=prop(seat,"rot_y")*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw),p=seat.location;
 return {x:Math.floor(p.x+offset.x*c-offset.z*s),y:Math.round(p.y-.5)+Math.round(offset.y),z:Math.floor(p.z+offset.x*s+offset.z*c)};
}
function loadKey(dim,pos){return `bvc:load:${dim}:${pos.x},${pos.y},${pos.z}`;}
function syncLoad(seat,breech){
 const e=breech.entity,pos=restorationPosition(seat,breech.offset),next=loadKey(seat.dimension.id,pos);
 let loaded,old;
 try{loaded=e.getDynamicProperty("bvc:mobile_loaded");old=e.getDynamicProperty("bvc:mobile_load_key");}catch{}
 if(typeof loaded!=="boolean"){
  try{const stored=world.getDynamicProperty(next);loaded=stored===true||stored==="true";
   if(stored!==undefined){e.setDynamicProperty("bvc:mobile_loaded",loaded);e.setDynamicProperty("bvc:mobile_load_key",next);world.setDynamicProperty(next,undefined);}
  }catch{loaded=false;}
 }else if(old!==next){
  try{if(typeof old==="string")world.setDynamicProperty(old,undefined);world.setDynamicProperty(next,loaded);e.setDynamicProperty("bvc:mobile_load_key",next);}catch{}
 }else if(old!==undefined){
  try{if(world.getDynamicProperty(next)!==loaded)world.setDynamicProperty(next,loaded);}catch{}
 }
 return loaded===true;
}
function saveLoad(seat,breech,loaded){
 const e=breech.entity,pos=restorationPosition(seat,breech.offset),next=loadKey(seat.dimension.id,pos),old=e.getDynamicProperty("bvc:mobile_load_key");
 if(typeof old==="string"&&old!==next)world.setDynamicProperty(old,undefined);
 e.setDynamicProperty("bvc:mobile_loaded",loaded);e.setDynamicProperty("bvc:mobile_load_key",next);world.setDynamicProperty(next,loaded);
}
function align(parts,facing){
 const a=ORIENT[facing];if(!a)return;
 for(const part of parts)try{
  if(Math.abs(prop(part.entity,"block_yaw")-a[0])>.01)part.entity.setProperty("rc_bv:block_yaw",a[0]);
  if(Math.abs(prop(part.entity,"block_tilt")-a[1])>.01)part.entity.setProperty("rc_bv:block_tilt",a[1]);
 }catch{}
}
function scanSeat(seat){
 if(!valid(seat)||seat.typeId!==SEAT)return [];
 const parts=collectParts(seat),cells=new Map(),duplicates=new Set();
 for(const p of parts){const k=key(p.offset);if(cells.has(k)){cells.delete(k);duplicates.add(k);}else if(!duplicates.has(k))cells.set(k,p);}
 const result=[];
 for(const breech of parts.filter(p=>p.typeId===PARTS.breech)){
  const scans=[];
  for(const facing of Object.keys(DIRS)){
   const scan=inspectCannon({breechPosition:breech.offset,facing,readTypeId:p=>cells.get(key(p))?.typeId??"minecraft:air"});
   if(scan.valid)scans.push({...scan,facing});
  }
  if(scans.length!==1)continue;
  const scan=scans[0],dir=DIRS[scan.facing],end=scan.muzzlePosition??scan.lastPartPosition;
  const total=scan.chambers+scan.barrels+(scan.muzzlePosition?1:0),chain=[];
  for(let i=0;i<=total;i++){const p={x:breech.offset.x+dir.x*i,y:breech.offset.y+dir.y*i,z:breech.offset.z+dir.z*i};const part=cells.get(key(p));if(part)chain.push(part);}
  if(chain.length<2)continue;
  align(chain,scan.facing);syncLoad(seat,breech);
  result.push({seat,breech,scan,chain,end});
 }
 return result;
}
function seatsNear(player){
 const found=new Map();
 try{const mount=player.getComponent("minecraft:riding")?.entityRidingOn;if(valid(mount)&&mount.typeId===SEAT)found.set(mount.id,mount);}catch{}
 try{for(const seat of player.dimension.getEntities({type:SEAT,location:player.location,maxDistance:48}))if(valid(seat))found.set(seat.id,seat);}catch{}
 return [...found.values()];
}
function findCannon(player,targetBlock,targetEntity){
 let eye,view;try{eye=player.getHeadLocation();view=player.getViewDirection();}catch{return;}
 const max=targetBlock?length(sub({x:targetBlock.x+.5,y:targetBlock.y+.5,z:targetBlock.z+.5},eye))+.6:8;
 let best;
 for(const seat of seatsNear(player))for(const cannon of scanSeat(seat))for(const part of cannon.chain){
  if(targetEntity&&part.entity.id===targetEntity.id)return cannon;
  const rel=sub(worldPoint(seat,part.offset),eye),along=dot(rel,view);
  if(along<0||along>max||along>8)continue;
  const off=length(sub(rel,{x:view.x*along,y:view.y*along,z:view.z*along}));if(off>1.25)continue;
  const score=off*4+along*.02;if(!best||score<best.score)best={...cannon,score};
 }
 return best;
}
function setState(seat,cannon,value){saveLoad(seat,cannon.breech,value);}
function interact(player,cannon){
 const inventory=player.getComponent("minecraft:inventory")?.container;if(!inventory){player.sendMessage("§cPlayer inventory is unavailable.");return;}
 const slot=player.selectedSlotIndex,item=inventory.getItem(slot),loaded=syncLoad(cannon.seat,cannon.breech);
 if(loaded){
  if(player.isSneaking){
   if(inventory.addItem(new ItemStack(ROUND_ITEM,1))){player.sendMessage("§cYour inventory is full. Make room before unloading.");return;}
   setState(cannon.seat,cannon.breech,false);player.sendMessage("§eCannon unloaded from the physics assembly.");return;
  }
  const d=worldDirection(cannon.seat,DIRS[cannon.scan.facing]);if(!d){player.sendMessage("§cThe cannon's moving orientation could not be resolved.");return;}
  const m=worldPoint(cannon.seat,cannon.end),origin={x:m.x+d.x*.8,y:m.y+d.y*.8,z:m.z+d.z*.8},range=getRangeForBarrelCount(cannon.scan.barrels);
  const shot=spawnProjectile({dimension:cannon.seat.dimension,origin,direction:d,range,ownerId:player.id});
  if(!shot.ok){player.sendMessage(`§cUnable to fire mobile cannon: ${shot.reason}.`);return;}
  setState(cannon.seat,cannon.breech,false);player.sendMessage(`§aCannon fired. Maximum travel budget: ${range} blocks.`);return;
 }
 if(player.isSneaking){player.sendMessage("§eHold a Cannon Round and interact normally to load this breech.");return;}
 if(item?.typeId!==ROUND_ITEM){player.sendMessage("§eHold a Cannon Round and interact with the mobile breech to load it.");return;}
 try{
  const amount=item.amount-1;setState(cannon.seat,cannon.breech,true);
  inventory.setItem(slot,amount>0?new ItemStack(ROUND_ITEM,amount):undefined);player.sendMessage("§aMobile cannon loaded.");
 }catch(error){player.sendMessage(`§cUnable to load mobile cannon: ${error}.`);}
}
function queue(player,cannon){
 const now=system.currentTick;if(now-(lastUse.get(player.id)??-1000)<2)return;lastUse.set(player.id,now);
 system.run(()=>{try{if(valid(player))interact(player,cannon);}catch(error){try{player.sendMessage(`§c[BYV Cannons Reforged] ${error}`);}catch{}}});
}
export function registerVehicleBridge(){
 world.beforeEvents.playerInteractWithBlock.subscribe(event=>{
  try{const {player,block}=event;if(!player||!block||PART_IDS.has(block.typeId)||block.typeId==="rc_bv:controller_seat"||BYV_BYPASS.has(event.itemStack?.typeId))return;
   const cannon=findCannon(player,block);if(!cannon)return;event.cancel=true;queue(player,cannon);
  }catch{}
 });
 world.afterEvents.playerInteractWithEntity?.subscribe(event=>{
  try{const {player,target}=event;if(!player||target?.typeId!==MOVABLE||BYV_BYPASS.has(event.itemStack?.typeId))return;
   const cannon=findCannon(player,undefined,target);if(cannon)queue(player,cannon);
  }catch{}
 });
 world.afterEvents.itemUse.subscribe(event=>{
  try{const player=event.source,id=event.itemStack?.typeId;
   if(!player||player.typeId!=="minecraft:player"||![ROUND_ITEM,FLINT].includes(id))return;
   const cannon=findCannon(player);if(cannon)queue(player,cannon);
  }catch{}
 });
 world.afterEvents.entitySpawn?.subscribe(event=>{
  const seat=event.entity;if(seat?.typeId!==SEAT)return;
  for(const delay of [1,2,3,5,10])system.runTimeout(()=>{try{if(valid(seat))scanSeat(seat);}catch{}},delay);
 });
 system.runInterval(()=>{
  const seen=new Set();for(const player of world.getAllPlayers())for(const seat of seatsNear(player)){
   if(seen.has(seat.id))continue;seen.add(seat.id);try{scanSeat(seat);}catch{}
  }
 },5);
}
