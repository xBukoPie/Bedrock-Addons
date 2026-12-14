import {createBlackControls,isBlackControl} from './black_controls.js';
import {isBreech,staticIdentity,mobileIdentity,setIdentityCfg,recoverStatic,clearStatic,blockForIdentity,restorationPosition,stableAssemblyOffset,assemblyLocation,getIdentity,staticRecords,setIdentityLoad,loadedMobileRecords} from './cannon_identity.js';
import {fireCannon,makeReader,getLoadAt,setLoadAt,clearLoadAt,syncStaticLoadIndex} from './cbc/world.js';
import {visualRecoil,mobileShotFeedback} from './visual_recoil.js';
import {world,system,EquipmentSlot,ItemStack,InputButton,ButtonState,InputPermissionCategory,BlockVolume} from '@minecraft/server';
import * as ui from '@minecraft/server-ui';
import {scanCannon,dirVec,parsePart,findCannon} from './cbc/multiblock.js';
import {scanTwin} from './cbc/twin_scan.js';
import {ammoKind,applyLoad,emptyLoad,unloadFor,chargeCapacity} from './cbc/loading.js';
import {planShot,flightParams,mortarScatter} from './cbc/fire.js';
import {fuzeFromItem,fuzeLore} from './cbc/fuze.js';
import {spawnProjectile,liveCount} from './cbc/projectiles.js';
import {muzzleBlast} from './cbc/effects.js';
import {AUTOCANNON,LIMITS} from './cbc/config/overrides.js';
import {S} from './cbc/settings.js';

const last=new Map();
const autoItems={'cbc:ap_autocannon_round':'ap_autocannon','cbc:he_autocannon_round':'he_autocannon'};
const norm=p=>Math.hypot(p.x,p.y,p.z);

// Standalone bridge. Only public properties/components on BYV's existing entities.
// No BYV pack override, extra model entities, or edits to BYV's private saved data.
const dirs=['north','south','east','west','up','down'];
const SEAT='rc_bv:controller_seat_entity', CHASSIS='rc_bv:vehicle_chassis', MOV='rc_bv:movable_block';
const TRIGGER='byvc:vehicle_trigger';
const WRENCH='rc_bv:wrench';
const CONTROL_ITEM='byvc:vehicle_trigger';
const CFG_PROP='byvc:cfg';
const valid=e=>!!e?.isValid;
const prop=(e,k)=>{try{return Number(e.getProperty('rc_bv:'+k))||0}catch{return 0}};
const riders=e=>{try{return e.getComponent('minecraft:rideable')?.getRiders()??[]}catch{return []}};
const riding=e=>{try{return e.getComponent('minecraft:riding')?.entityRidingOn}catch{return undefined}};
const key=p=>`${Math.round(p.x)},${Math.round(p.y)},${Math.round(p.z)}`;
const add=(a,b,k=1)=>({x:a.x+b.x*k,y:a.y+b.y*k,z:a.z+b.z*k});
const delta=(a,b)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const cell=e=>({x:prop(e,'offset_x'),y:prop(e,'offset_y'),z:prop(e,'offset_z')});
const isPart=id=>typeof id==='string'&&id.startsWith('cbc:steel_')&&!id.includes('mortar')&&!id.endsWith('_hidden')&&!!parsePart(id);

const KEY_OPTIONS=[
 {id:'forward',label:'⇧ W · Avanzar'}, {id:'back',label:'⇩ S · Retroceder'},
 {id:'left',label:'⇦ A · Izquierda'}, {id:'right',label:'⇨ D · Derecha'},
 {id:'jump',label:'⇡ Espacio · Saltar'}
];
const MODE_OPTIONS=[{id:'manual',label:'Manual'},{id:'control',label:'Mando exclusivo BYVC'}];

function prettyItem(id){
 if(!id)return 'Sin munición';
 const map={
  'cbc:solid_shot':'Bala sólida','shot':'Bala sólida','ap_shot':'Bala perforante','he_shell':'Explosivo','ap_shell':'Perforante','shrapnel_shell':'Metralla','smoke_shell':'Humo','poison_shell':'Veneno','steel':'Acero','cast_iron':'Hierro fundido',
  'cbc:shrapnel_shell':'Metralla',
  'cbc:he_shell':'HE',
  'cbc:ap_shell':'Perforante',
  'cbc:smoke_shell':'Humo',
  'cbc:poison_shell':'Veneno',
  'cbc:powder_charge':'Carga de pólvora',
  'cbc:ap_autocannon_round':'Munición AP',
  'cbc:he_autocannon_round':'Munición HE',
  'ap_autocannon':'Autocañón AP',
  'he_autocannon':'Autocañón HE'
 };
 if(map[id])return map[id];
 const s=String(id).split(':').pop().replace(/_/g,' ');
 return s.charAt(0).toUpperCase()+s.slice(1);
}
function keyLabel(id){return KEY_OPTIONS.find(x=>x.id===id)?.label??'Saltar';}
function modeLabel(id){return MODE_OPTIONS.find(x=>x.id===id)?.label??MODE_OPTIONS[0].label;}
function compactCfg(cfg){return cfg?.mode==='control'?'CTRL':'MAN';}
function defaultCfg(){return {schema:3,mode:'manual',actions:{}};}
function normalizeCfg(raw){
 const base=defaultCfg();
 if(!raw||typeof raw!=='object')return base;
 const mode=MODE_OPTIONS.some(x=>x.id===raw.mode)?raw.mode:base.mode;
 const actions={};
 if(raw.schema===3){for(const k of KEY_OPTIONS)if(raw.actions?.[k.id]==='fire')actions[k.id]='fire';}
 else if(KEY_OPTIONS.some(x=>x.id===raw.key)&&mode!=='manual')actions[raw.key]='fire';
 return {schema:3,mode,actions};
}
function readCfgFromBreech(breech){
 try{return normalizeCfg(JSON.parse(String(breech.getDynamicProperty(CFG_PROP)??'')));}
 catch{return defaultCfg();}
}
function writeCfgToBreech(breech,cfg){
 const clean=normalizeCfg(cfg);
 breech.setDynamicProperty(CFG_PROP,JSON.stringify(clean));
 return clean;
}
function observeBreech(e,seat,type,create=false){const yaw=prop(seat,'rot_y'),offset=stableAssemblyOffset(seat,e,cell,poseProp),pos=offset?restorationPosition(seat.location,offset,yaw):undefined;return mobileIdentity(e,seat,type,pos,create,offset,yaw);}
function resolveIdentity(data,create=false){
 if(data.static){const b=world.getDimension(data.dim).getBlock(data.pos);return staticIdentity(b,create);}
 const e=world.getEntity(data.breech),seat=world.getEntity(data.seatId);if(!valid(e)||!valid(seat))return;
 return observeBreech(e,seat,item(e),create);
}
function getCfgForData(data){
 try{const r=resolveIdentity(data);if(r)return normalizeCfg(r.cfg);if(!data.static){const e=world.getEntity(data.breech);if(valid(e))return readCfgFromBreech(e);}}catch{}
 return defaultCfg();
}
function saveCfgForData(data,cfg){
 const r=resolveIdentity(data,true);if(!r)throw Error('La recámara no está disponible o su identidad es ambigua.');
 const clean=normalizeCfg(cfg);setIdentityCfg(r.id,clean);
 if(!data.static){const e=world.getEntity(data.breech);if(valid(e))writeCfgToBreech(e,clean);}
 return clean;
}
function cfgSummary(cfg){
 return `Modo: ${modeLabel(cfg.mode)}\nDisparar: ${KEY_OPTIONS.filter(k=>cfg.actions[k.id]==='fire').map(k=>k.label).join(', ')||'Sin acción'}`;
}
function showCannonHud(player,status,scan,load,cfg){
 try{
  const charges=Math.max(0, Number(load?.charges) || 0);
  const cap=scan?chargeCapacity(scan):'?';
  const projectile=prettyItem(load?.projectileId);
  const mode=compactCfg(cfg);
  const material=scan?.materialId?prettyItem(scan.materialId):'Cañón';
  const filled=Math.max(0,Math.min(8,Math.round(8*charges/(Number(cap)||1)))); const ready=charges>0&&!!load?.projectileId;
  player.onScreenDisplay.setActionBar(`§l§9CAÑÓN §r§7· §f${material} §7| ${ready?'§aLISTO':status==='¡Disparo!'?'§6DISPARO':'§e'+status}§r\n§7Pólvora §6${'|'.repeat(filled)}§8${'|'.repeat(8-filled)} §f${charges}/${cap} §8· §7Munición §b${projectile}`);
 }catch{}
}
function showCfgSaved(player,cfg){
 player.sendMessage(`§a[BYVC] Ajustes guardados. §7${modeLabel(cfg.mode)} §8| §f${KEY_OPTIONS.filter(k=>cfg.actions[k.id]==='fire').map(k=>k.label).join(', ')||'Sin acción'}`);
}
function item(e){
 let inv,hand;
 try{inv=e.getComponent('minecraft:inventory')?.container?.getItem(0)?.typeId}catch{}
 try{hand=e.getComponent('minecraft:equippable')?.getEquipment(EquipmentSlot.Mainhand)?.typeId}catch{}
 return isPart(inv)||isBlackControl(inv)?inv:isPart(hand)||isBlackControl(hand)?hand:inv??hand;
}
function rigid(e,p){
 return !prop(e,'joint')&&!prop(e,'jpiv')&&!prop(e,'spin_axis')&&Math.abs(prop(e,'spin'))<.01&&['piv_x','piv_y','piv_z'].every(k=>Math.abs(prop(e,k))<.01)&&norm(delta(p,{x:Math.round(p.x),y:Math.round(p.y),z:Math.round(p.z)}))<.05;
}
// BYV's pose convention: local roll -r, local pitch +p, yaw -y in world axes.
// Rotation order follows its rigid body transform; zero tilt is the old horizontal case.
export function rotatePose(v,yaw,pitch,roll){
 const y=yaw*Math.PI/180,p=pitch*Math.PI/180,r=-roll*Math.PI/180;
 const x1=v.x,y1=v.y*Math.cos(p)-v.z*Math.sin(p),z1=v.y*Math.sin(p)+v.z*Math.cos(p);
 const x2=x1*Math.cos(r)-y1*Math.sin(r),y2=x1*Math.sin(r)+y1*Math.cos(r);
 return {x:x2*Math.cos(y)-z1*Math.sin(y),y:y2,z:x2*Math.sin(y)+z1*Math.cos(y)};
}
// Model's default axis is vertical. BYV uses -90 on an upright model for north.
export function localOrientation(dir){
 if(dir==='up')return [0,0];if(dir==='down')return [0,180];
 return [{north:0,south:180,east:90,west:-90}[dir],-90];
}

function fire(d,action="fire",heldId){
 const player=world.getEntity(d.player);if(!player?.isValid||player.typeId!=='minecraft:player')return;
 const say=t=>player.onScreenDisplay.setActionBar('§e[BYVC] '+t);
 if(action==="fire"&&(S.frozen||liveCount()>=LIMITS.maxProjectilesAlive))return say('Disparo no disponible.');
 if(player.dimension.id!==d.dim||!Array.isArray(d.parts)||d.parts.length<2||d.parts.length>41||!d.p||!d.v||!Number.isFinite(norm(d.p))||Math.abs(norm(d.v)-1)>.01)return;
 const dim=player.dimension,dir=dirVec(d.dir);if(!dir)return;
 const reader=p=>{const i=p.x*dir.x+p.y*dir.y+p.z*dir.z;if(p.x!==dir.x*i||p.y!==dir.y*i||p.z!==dir.z*i)return {typeId:'minecraft:air'};const t=i===-1&&d.twin?'bronze_vt_breech':d.parts[i];return {typeId:t?'cbc:'+t:'minecraft:air',facing:d.dir}};
 const scan=d.twin?scanTwin({x:0,y:0,z:0},d.dir,reader):scanCannon({x:0,y:0,z:0},reader,d.dir);
 if(!scan.valid)return say('Revisa la cámara, cierre y cañones de la misma familia.');
 const now=system.currentTick;if(action==="fire"&&now-(last.get(d.key)??-10000)<(d.twin?8:LIMITS.fireCooldownTicks))return say('Recargando...');
 const inv=player.getComponent('minecraft:inventory')?.container;if(!inv)return;
 const creative=String(player.getGameMode()).toLowerCase()==='creative';
 const slots=[player.selectedSlotIndex,...Array.from({length:inv.size},(_,i)=>i).filter(i=>i!==player.selectedSlotIndex)];
 let ammo,charge,munition,speed,load;
 const breech=world.getEntity(d.breech);if(!valid(breech)||breech.typeId!==MOV)return say('Cañón no disponible.');
 const identity=d.twin?undefined:resolveIdentity(d,true);if(!d.twin&&(!identity||identity.state!=='mobile'))return say('Recámara en transición. Intenta de nuevo.');
 const cfg=identity?normalizeCfg(identity.cfg):readCfgFromBreech(breech);
 const saveLoad=ld=>setIdentityLoad(identity.id,ld,'mobile');
 if(d.twin){
  if(action!=="fire")return say('El autocañón de bronce usa cartuchos completos desde el inventario.');
  ammo=slots.find(i=>autoItems[inv.getItem(i)?.typeId]);munition=autoItems[inv.getItem(ammo??player.selectedSlotIndex)?.typeId]??(creative?'ap_autocannon':undefined);
  if(!munition)return say('Necesitas munición de autocañón.');speed=AUTOCANNON[munition].speed*(.92+.08*Math.min(5,scan.barrels-1)/5);
 }else{
  load=identity.load;
  if(!load||!Number.isInteger(load.charges)||load.charges<0)return say('Carga inválida.');
  if(action!=="fire"){
   if(action==='load'&&!identity.restoreKnown)return say('No se pudo confirmar el anclaje de esta recámara.');
   const slot=player.selectedSlotIndex,held=inv.getItem(slot);if(held?.typeId!==heldId)return;
   if(action==="unload"){
    const r=unloadFor(load,heldId);if(!r.ok)return say('No hay munición de ese tipo cargada.');
    try{const out=new ItemStack(r.itemId,1);if(r.fuze)out.setLore(fuzeLore(r.fuze));saveLoad(r.load);try{dim.spawnItem(out,player.location);}catch(e){saveLoad(load);throw e;}}catch(e){return say('Error al descargar: '+String(e));}
    supplyCooldown.set(breech.id,system.currentTick);showCannonHud(player,'Descargado',scan,r.load,cfg);
    return;
   }
   const r=applyLoad(scan,load,heldId,fuzeFromItem(held));if(!r.ok)return say(r.message);
   try{if(!creative){const next=held.clone();if(next.amount===1)inv.setItem(slot,undefined);else{next.amount--;inv.setItem(slot,next);}}try{saveLoad(r.load);}catch(e){if(!creative)inv.setItem(slot,held);throw e;}}catch(e){return say('Error al cargar: '+String(e));}
   showCannonHud(player,r.load.projectileId&&r.load.charges?'Listo':ammoKind(heldId)?.kind==='charge'?'Pólvora añadida':'Munición añadida',scan,r.load,cfg);
   return;
  }
  const plan=planShot(scan,load);if(!plan.ok)return say(plan.reason??'Introduce una carga y un proyectil.');munition=plan.munitionId;speed=norm(plan.velocity);d.fuze=load.fuze??0;
 }
 if(!Number.isFinite(speed)||speed<=0)return;
 // Inventory transaction: consume only after validation, restore on spawn error.
 const saved=[];try{
  if(d.twin&&!creative){for(const i of [ammo,charge].filter(i=>i!==undefined)){const item=inv.getItem(i);if(!item)throw Error('Falta munición');saved.push([i,item.clone()]);if(item.amount===1)inv.setItem(i,undefined);else{item.amount--;inv.setItem(i,item)}}}
  let vel={x:d.v.x*speed,y:d.v.y*speed,z:d.v.z*speed};
  if(!d.twin&&scan.mortars)vel=mortarScatter(vel,scan.mortars,0,flightParams(munition),Math.abs(d.v.y)>.99);
  if(!d.twin)saveLoad(emptyLoad());
  try{spawnProjectile(dim,d.p,vel,munition,d.fuze??0);}catch(e){if(!d.twin)saveLoad(load);throw e;}
 }catch(e){for(const [i,item] of saved)try{inv.setItem(i,item)}catch{}return say('Error de disparo: '+String(e))}
 try{visualRecoil(d.memberIds?.slice(1),d.dir);}catch{}
 try{mobileShotFeedback(dim,d.base??add(d.p,d.v,-(d.parts.length+.1)),load?.charges??1);}catch{}
 last.set(d.key,now);if(last.size>1024)for(const [k,t] of last)if(now-t>1200)last.delete(k);
 try{muzzleBlast(dim,d.p,d.v,load?.charges??1,d.twin);dim.playSound(d.twin?'cbc.fire_autocannon':'cbc.fire_big_cannon',d.p,{volume:1,pitch:1})}catch{}
 showCannonHud(player,'¡Disparo!',scan,emptyLoad(),cfg);
 return true;
}

function jointGroup(e){
 const j=prop(e,'joint'),axis=Math.floor(j/1000),pk=prop(e,'piv_x');
 if(!j)return rigid(e,cell(e))?'rigid':null;
 if(axis<1||axis>3||prop(e,'spin_axis'))return null;
 const jp=prop(e,'jpiv'),p2=prop(e,'piv_y'),j2=Math.floor(prop(e,'piv_z')/1000);
 if(jp>0)return `complex:rotor:${axis}:${jp}`;
 if(pk<1)return null;
 if(p2||j2)return p2>0&&j2>=1&&j2<=3?`servo2:${axis}:${pk}:${j2}:${p2}`:null;
 return `servo:${axis}:${pk}`;
}
// Joint encoding and pivot order from BYV's movable-block render pose.
function jointTransform(code,packed,p,vector=false){
 const axis=Math.floor(code/1000),a=(code%1000-500)*Math.PI/180,k=packed-1;
 const center=vector?{x:0,y:0,z:0}:{x:k%129-64,y:Math.floor(k/129)%129-64,z:Math.floor(k/16641)-64};
 const q=delta(p,center),c=Math.cos(a),t=Math.sin(a);
 const r=axis===1?{x:q.x,y:q.y*c-q.z*t,z:q.y*t+q.z*c}:axis===2?{x:q.x*c+q.z*t,y:q.y,z:q.z*c-q.x*t}:{x:q.x*c-q.y*t,y:q.x*t+q.y*c,z:q.z};
 return add(center,r);
}
export function servoPoint(e,p,vector=false){
 const j=prop(e,'joint');if(!j)return p;
 const j2=prop(e,'piv_z'),p2=prop(e,'piv_y');
 if(p2>0&&j2>=1000&&j2<4000&&!prop(e,'jpiv'))p=jointTransform(j2,p2,p,vector);
 return jointTransform(j,prop(e,'piv_x'),p,vector);
}
// Server-side copy of the public render pose. A servo may use encoded pivots
// OR publish its final Euler orientation and rotated local offset on each part.
// BYV can encode yaw in the chassis ride rotation instead of rot_y on fast rigid vehicles.
function poseProp(e,k){
 const v=prop(e,k);if(k!=='rot_y'||v<=500)return v;
 try{const c=riding(e);if(c?.typeId===CHASSIS){const r=c.getRotation();const x=((r.x+540)%360+360)%360-180;return ((r.y+x/128+v-100)%360+360)%360-180;}}catch{}
 return v;
}
function partPose(seat,e,p=cell(e)){
 if(prop(e,'spin_axis')||prop(e,'jpiv')||Math.abs(prop(e,'spin'))>.01)return;
 const j=prop(e,'joint');if(j&&!jointGroup(e))return;
 if(!j&&['piv_x','piv_y','piv_z'].some(k=>Math.abs(prop(e,k))>.01))return;
 const rotation=v=>rotatePose(v,poseProp(e,'rot_y'),prop(e,'pitch'),prop(e,'roll'));
 const vector=v=>rotation(servoPoint(e,v,true));
 const center=add(seat.location,rotation(servoPoint(e,p)));
 const basis=[vector({x:1,y:0,z:0}),vector({x:0,y:1,z:0}),vector({x:0,y:0,z:1})];
 if(![center,...basis].every(q=>[q.x,q.y,q.z].every(Number.isFinite)))return;
 return {center,basis,group:j?jointGroup(e):null};
}
function compatiblePose(a,b){return !!a&&!!b&&(!a.group&&!b.group||a.group===b.group)&&a.basis.every((u,i)=>dot(u,b.basis[i])>.9998);}
function relativeCell(a,b){
 if(!compatiblePose(a,b))return;
 const v=delta(b.center,a.center),raw={x:dot(v,a.basis[0]),y:dot(v,a.basis[1]),z:dot(v,a.basis[2])},p={x:Math.round(raw.x),y:Math.round(raw.y),z:Math.round(raw.z)};
 if(norm(delta(raw,p))<=.12)return p;
}
function poseVector(p,v){return add(add(add({x:0,y:0,z:0},p.basis[0],v.x),p.basis[1],v.y),p.basis[2],v.z);}
function chainsOf(v){
 // Preserve the existing grid grouping for ordinary and encoded servo poses.
 // Reconstruct only unmatched cannon chains in the per-piece local frame.
 const direct=[...v.groups.values()].flatMap(scanCells),result=[],poses=new Map();
 const poseOf=e=>{if(!poses.has(e.id))poses.set(e.id,partPose(v.seat,e));return poses.get(e.id);};
 for(const c of direct){const pose=poseOf(c.b.e);if(!pose)continue;
  if(c.members.every((m,i)=>{const q=relativeCell(pose,poseOf(m.e));return q&&key(q)===key(add({x:0,y:0,z:0},c.d,i));}))result.push({...c,pose,worldEnd:poseOf(c.members.at(-1).e).center});
 }
 const claimed=new Set(result.flatMap(c=>c.members.map(m=>m.e.id)));
 for(const b of v.bases){if(claimed.has(b.e.id))continue;const pose=poseOf(b.e);if(!pose)continue;
  const cells=new Map(),dupes=new Set();
  for(const m of v.parts){if(claimed.has(m.e.id))continue;const q=relativeCell(pose,poseOf(m.e));if(!q||norm(q)>41)continue;const k=key(q);if(cells.has(k)||dupes.has(k)){cells.delete(k);dupes.add(k);continue;}cells.set(k,{...m,p:q});}
  for(const c of scanCells(cells)){if(c.b.e.id!==b.e.id)continue;result.push({...c,pose,worldEnd:poseOf(c.members.at(-1).e).center,fallback:true});}
 }
 const claims=new Map();for(const c of result)for(const m of c.members)claims.set(m.e.id,(claims.get(m.e.id)??0)+1);
 return result.filter(c=>c.members.every(m=>claims.get(m.e.id)===1));
}
function readVehicle(seat){
 const groups=new Map(),duplicates=new Set(),seen=new Set(),bases=[],chests=[],parts=[],controls=[];let count=0,unsupported=0,movable=0,chassis=0;
 // Normal and anchor assemblies use the seat -> chassis -> movable block hierarchy.
 // Traverse nested rideable nodes too, without following other vehicles or players.
 const todo=riders(seat).slice();
 for(let i=0;i<todo.length&&i<4096;i++){
  const e=todo[i];if(!valid(e)||seen.has(e.id))continue;seen.add(e.id);
  if(e.typeId===CHASSIS){chassis++;todo.push(...riders(e));continue;}
  if(e.typeId!==MOV)continue;movable++;todo.push(...riders(e).filter(r=>r.typeId===MOV));
  const id=item(e);if(isBlackControl(id)){controls.push({e,id,p:cell(e)});continue;}if(isChest(id)||(prop(e,'model')===12&&prop(e,'pane_tex')!==2))chests.push({e,p:cell(e),group:jointGroup(e)});if(!isPart(id))continue;count++;const part={e,id,p:cell(e)};parts.push(part);if(isBreech(id))bases.push(part);
  const p=cell(e),g=jointGroup(e);if(!g||norm(delta(p,{x:Math.round(p.x),y:Math.round(p.y),z:Math.round(p.z)}))>.05){unsupported++;continue;}
  if(!groups.has(g))groups.set(g,new Map());const cells=groups.get(g),k=key(p),dk=g+':'+k;if(cells.has(k)||duplicates.has(dk)){if(cells.delete(k))unsupported++;duplicates.add(dk);unsupported++;continue;}
  cells.set(k,{id,p:{x:Math.round(p.x),y:Math.round(p.y),z:Math.round(p.z)},e});
 }
 return {seat,groups,bases,chests,parts,controls,count,unsupported,movable,chassis};
}
// Build only unambiguous, contiguous chains using original CBC scan rules.
export function scanCells(cells){
 const read=p=>({typeId:cells.get(key(p))?.id??'minecraft:air'});
 const result=[];
 for(const b of cells.values()){
  if(!b.id.endsWith('_breech'))continue;
  const twin=b.id==='cbc:bronze_vt_breech';
  for(const dir of dirs){
   if(twin&&(dir==='up'||dir==='down'))continue;
   const d=dirVec(dir),scan=twin?scanTwin(b.p,dir,read):scanCannon(b.p,read,dir);
   if(!scan.valid||key(scan.breechPos)!==key(b.p))continue;
   const end=twin?scan.cells[scan.cells.length-2]?.pos:scan.muzzlePos;if(!end)continue;
   const length=Math.round(norm(delta(end,b.p)));
   const parts=[],members=[];
   for(let i=0;i<=length;i++){const c=cells.get(key(add(b.p,d,i)));if(c){parts.push(c.id.slice(4));members.push(c);}}
   if(parts.length!==length+1||parts.length<2)continue;
   if(twin){const rear=cells.get(key(scan.rearPos));if(rear)members.push(rear);}
   result.push({b,twin,dir,d,end,parts,members});
  }
 }
 // If two valid chains share a block, don't arbitrarily rotate or fire either.
 const claims=new Map();for(const c of result)for(const m of c.members)claims.set(key(m.p),(claims.get(key(m.p))??0)+1);
 return result.filter(c=>c.members.every(m=>claims.get(key(m.p))===1));
}
function align(chains){
 let changed=0,errors=0;
 for(const c of chains){const [yaw,tilt]=localOrientation(c.dir);
  for(const m of c.members){try{
   if(prop(m.e,'model')!==0)continue;
   let n=0;
   if(Math.abs(prop(m.e,'block_yaw')-yaw)>.01){m.e.setProperty('rc_bv:block_yaw',yaw);n++;}
   if(Math.abs(prop(m.e,'block_tilt')-tilt)>.01){m.e.setProperty('rc_bv:block_tilt',tilt);n++;}
   if(n)changed++;
  }catch{errors++;}}
 }
 return {changed,errors};
}
function candidates(v,chains,player){
 const seat=v.seat,result=[],eye=player.getHeadLocation(),view=player.getViewDirection();
 for(const c of chains){
  const pose=c.pose;if(!pose||!c.worldEnd)continue;
  const vector=poseVector(pose,c.d),muzzle=add(c.worldEnd,vector,1.1);
  let distance=Infinity,aim=Infinity,aimAlong=Infinity;
  for(const m of c.members){const mp=partPose(seat,m.e);if(!mp)continue;const rel=delta(mp.center,eye),along=dot(rel,view);distance=Math.min(distance,norm(rel));if(along>=0){const off=norm(add(rel,view,-along));if(off<aim){aim=off;aimAlong=along;}}}
  if(distance>40)continue;
  result.push({score:Math.min(aim,20)*2+distance*.25,distance,aim,aimAlong,memberIds:c.members.map(m=>m.e.id),base:pose.center,seatId:seat.id,data:{seatId:seat.id,breech:c.b.e.id,player:player.id,dim:seat.dimension.id,key:seat.id+':'+c.b.e.id,parts:c.parts,memberIds:c.members.map(m=>m.e.id),twin:c.twin,dir:c.dir,p:muzzle,v:vector,base:pose.center}});
 }return result;
}
function nearby(player,range=40){
 const found=new Map();let mount=riding(player);if(mount?.typeId===SEAT&&valid(mount))found.set(mount.id,mount);
 for(const e of player.dimension.getEntities({type:SEAT,location:player.location,maxDistance:range}))if(valid(e))found.set(e.id,e);
 return [...found.values()].sort((a,b)=>norm(delta(a.location,player.location))-norm(delta(b.location,player.location))).slice(0,12);
}
function scanCandidates(player,range=40,doAlign=false){
 const list=[];
 for(const seat of nearby(player,range)){
  const v=readVehicle(seat),chains=chainsOf(v);
  if(doAlign)align(chains);
  list.push(...candidates(v,chains,player));
 }
 return list;
}
function run(player,check=false,requireAim=false,action="fire",heldId,expectedKey){
 if(!valid(player)||player.typeId!=='minecraft:player')return;
 const say=t=>player.onScreenDisplay.setActionBar('§e[BYVC] '+t);
 const seats=nearby(player);let count=0,unsupported=0,movable=0,chassis=0,changed=0,errors=0,list=[];
 for(const seat of seats){const v=readVehicle(seat),chains=chainsOf(v),a=align(chains);count+=v.count;unsupported+=v.unsupported;movable+=v.movable;chassis+=v.chassis;changed+=a.changed;errors+=a.errors;list.push(...candidates(v,chains,player));}
 if(check){player.sendMessage(`§e[BYVC 0.4.9] Vehículos/anclas: ${seats.length}; chasis: ${chassis}; bloques móviles: ${movable}; piezas CBC: ${count}; fuera de cuadrícula inicial: ${unsupported}; cañones válidos cerca: ${list.length}; orientación corregida: ${changed}; errores de rotación: ${errors}.`);return;}
 if(requireAim)list=list.filter(c=>c.aim<=2.5);
 if(expectedKey)list=list.filter(c=>c.data.key===expectedKey);
 if(!list.length)return say(count?'Apunta a un cañón válido de la estructura. Usa /scriptevent byvc:check.':'No se encontraron piezas móviles CBC. Ensambla primero.');
 list.sort((a,b)=>a.score-b.score);fire(list[0].data,action,heldId);
}
function safeRun(p,check=false,aim=false){try{run(p,check,aim)}catch(e){try{p.sendMessage('§c[BYVC] '+String(e))}catch{}}}
const triggerTick=new Map();
const FLINT='minecraft:flint_and_steel';
function isManual(id){return id===FLINT||!!ammoKind(id);}
function aimed(p,block,target){
 const list=scanCandidates(p,18,false);
 let limit=6;
 if(block){const loc=block.location;limit=Math.min(limit,norm(delta({x:loc.x+.5,y:loc.y+.5,z:loc.z+.5},p.getHeadLocation()))+.5);}
 const direct=target&&list.find(c=>c.memberIds.includes(target.id)&&c.distance<=6.5);if(direct)return direct;
 return list.filter(c=>c.aim<=.85&&c.aimAlong<=limit&&c.distance<=6.5).sort((a,b)=>a.score-b.score)[0];
}
function manual(p,id,c){
 const now=system.currentTick;if(now-(triggerTick.get(p.id)??-1000)<5)return;triggerTick.set(p.id,now);
 const action=id===FLINT?'fire':p.isSneaking?'unload':'load';
 system.run(()=>{try{if(!valid(p))return;const held=p.getComponent('minecraft:inventory')?.container?.getItem(p.selectedSlotIndex);if(held?.typeId!==id)return;run(p,false,false,action,id,c.data.key);}catch(e){try{p.sendMessage('§c[BYVC] '+String(e))}catch{}}});
}
function trigger(p){if(!valid(p)||p.typeId!=='minecraft:player')return;const now=system.currentTick;if(now-(triggerTick.get(p.id)??-1000)<5)return;triggerTick.set(p.id,now);safeRun(p,false,true);}

// Use the same native CustomForm controls as BYV. Page visibility is reactive.
const openMenus=new Set();
function rawBases(player,range=18){
 const result=[];for(const seat of nearby(player,range)){
  const v=readVehicle(seat);for(const b of v.bases){
   const pose=partPose(seat,b.e);if(!pose)continue;const base=pose.center;
   result.push({base,data:{breech:b.e.id,seatId:seat.id,dim:seat.dimension.id,player:player.id}});
  }
 }return result;
}
function staticCandidate(p,b){if(!isBreech(b?.typeId))return;return {base:add(b.location,{x:.5,y:.5,z:.5}),data:{static:true,pos:{...b.location},dim:b.dimension.id,player:p.id}};}
function aimedBase(p,block,target){
 if(!block&&!target)try{block=p.getBlockFromViewDirection({maxDistance:7})?.block;}catch{}
 const eye=p.getHeadLocation(),view=p.getViewDirection();
 const limit=block?Math.min(7,norm(delta(add(block.location,{x:.5,y:.5,z:.5}),eye))+.35):7;
 const list=rawBases(p,20);
 const direct=target&&list.find(c=>c.data.breech===target.id&&norm(delta(c.base,eye))<=9);if(direct)return direct;
 const hits=list.filter(c=>{const r=delta(c.base,eye),along=dot(r,view);return along>=0&&along<=limit&&norm(add(r,view,-along))<=.95;}).sort((a,b)=>dot(delta(a.base,eye),view)-dot(delta(b.base,eye),view));
 const stat=staticCandidate(p,block);if(stat&&(!hits.length||dot(delta(stat.base,eye),view)<dot(delta(hits[0].base,eye),view)))return stat;
 if(hits[0])return hits[0];
 // If the player hits a visible barrel rather than the invisible base, resolve its unique chain.
 const chain=aimed(p,block,target);if(chain){return list.find(c=>c.data.breech===chain.data.breech&&norm(delta(c.base,eye))<=9);}
}
const menuTick=new Map();
function openConfigFromCandidate(player,c){
 if(!c?.data||openMenus.has(player.id))return;
 const now=system.currentTick;if(now-(menuTick.get(player.id)??-1000)<8)return;menuTick.set(player.id,now);
 openMenus.add(player.id);
 system.runTimeout(async()=>{try{if(!valid(player))return;saveNear(player,c.data,{});try{await openCannonConfig(player,c.data);}catch{await fallbackConfig(player,c.data);}}catch(e){try{player.sendMessage('§c[BYVC] Menú: '+String(e)+' · /scriptevent byvc:config')}catch{}}finally{openMenus.delete(player.id);}},3);
}
function saveNear(player,data,patch){
 if(player.dimension.id!==data.dim)throw Error('Acércate a la recámara.');
 const c=data.static?staticCandidate(player,player.dimension.getBlock(data.pos)):rawBases(player,22).find(c=>c.data.breech===data.breech);
 if(!c||norm(delta(c.base,player.getHeadLocation()))>10)throw Error('Acércate de nuevo a la base del cañón.');
 return saveCfgForData(data,{...getCfgForData(data),...patch});
}
async function openCannonConfig(player,data){
 if(!valid(player))return;
 if(!ui.CustomForm||!ui.ObservableBoolean||!ui.ObservableString)return fallbackConfig(player,data);
 let cfg=getCfgForData(data);
 const title=new ui.ObservableString('Cañón - Ajustes');
 const form=new ui.CustomForm(player,title);
 const pages=Object.fromEntries(['main','keys','action','source'].map(x=>[x,{visible:new ui.ObservableBoolean(x==='main')}]));
 const text=new ui.ObservableString(''),keyText=new ui.ObservableString(''),srcText=new ui.ObservableString('');
 const actionLabels=Object.fromEntries(KEY_OPTIONS.map(x=>[x.id,new ui.ObservableString('')]));
 const actionButtonLabels=Object.fromEntries(KEY_OPTIONS.map(x=>[x.id,new ui.ObservableString('')]));
 const noAction=new ui.ObservableBoolean(true),fireAction=new ui.ObservableBoolean(false);
 let selectedKey='jump';
 const modeChosen=Object.fromEntries(MODE_OPTIONS.map(x=>[x.id,new ui.ObservableBoolean(false)]));
 const refresh=()=>{keyText.setData('§e'+(KEY_OPTIONS.filter(k=>cfg.actions[k.id]==='fire').map(k=>k.label).join(' / ')||'Sin acción'));noAction.setData(cfg.actions[selectedKey]!=='fire');fireAction.setData(cfg.actions[selectedKey]==='fire');srcText.setData('§e'+modeLabel(cfg.mode));for(const k of KEY_OPTIONS){const on=cfg.actions[k.id]==='fire';actionLabels[k.id].setData(on?'§aDisparar':'§8Sin acción');actionButtonLabels[k.id].setData(on?'Cambiar acción':'Asignar acción');}for(const m of MODE_OPTIONS)modeChosen[m.id].setData(m.id===cfg.mode);};
 const write=patch=>{try{cfg=saveNear(player,data,patch);text.setData('§aAjustes guardados');refresh();}catch(e){text.setData('§c'+String(e));}};
 const go=page=>{for(const k in pages)pages[k].visible.setData(k===page);title.setData('Cañón - '+({main:'Ajustes',keys:'Botones',action:keyLabel(selectedKey),source:'Control'}[page]));refresh();};
 const section=(page,header,desc)=>{const v=pages[page];form.spacer(v);form.header(header,v);form.spacer(v);if(desc){form.label(desc,v);form.spacer(v);}return v;};
 const back=page=>{const v=pages[page];form.spacer(v);form.divider(v);form.button('Atrás',()=>go(page==='action'?'keys':'main'),v);};
 const main=pages.main;form.spacer(main);form.label('§7Configura los controles de este cañón. La carga manual y el pedernal siguen disponibles.',main);form.spacer(main);form.divider(main);
 form.header('Botón',main);form.spacer(main);form.label(keyText,main);form.button('Cambiar botón',()=>go('keys'),main);form.spacer(main);form.divider(main);
 form.header('Control',main);form.spacer(main);form.label(srcText,main);form.button('Fuente de señal',()=>go('source'),main);form.spacer(main);form.label(text,main);form.divider(main);form.button('Cerrar',()=>form.close(),main);
 const keys=section('keys','Qué hace cada botón','§7Selecciona una tecla y asigna su acción.');
 for(const k of KEY_OPTIONS){form.label('§l§e'+k.label,keys);form.spacer(keys);form.label(actionLabels[k.id],keys);form.spacer(keys);form.button(actionButtonLabels[k.id],()=>{selectedKey=k.id;go('action');},keys);form.divider(keys);form.spacer(keys);}back('keys');
 const actions=section('action','Acción del botón','§7Disparar utiliza la carga manual del cañón, igual que el pedernal y acero. Una vez por pulsación. No dispara al seleccionar esta opción.');
 const assign=on=>{const next={...cfg.actions};if(on)next[selectedKey]='fire';else delete next[selectedKey];write({actions:next});};
 form.button('Sin acción',()=>assign(false),{visible:actions.visible,disabled:noAction});
 form.button('Disparar',()=>assign(true),{visible:actions.visible,disabled:fireAction});form.spacer(actions);form.label(text,actions);back('action');
 const source=section('source','Fuente de señal','§7Elige desde dónde se activa el cañón. Tocar la base con el mando BYVC guarda su identidad exclusiva en el mando.');for(const m of MODE_OPTIONS)form.button(m.label,()=>write({mode:m.id}),{visible:source.visible,disabled:modeChosen[m.id]});form.label(text,source);back('source');
 refresh();const outcome=await form.show();if(outcome?.canceled&&String(outcome.cancelationReason)==='UserBusy')throw Error('Interfaz ocupada');
}
async function fallbackConfig(player,data){
 while(valid(player)){
  const cfg=getCfgForData(data),r=await new ui.ActionFormData().title('Cañón - Ajustes').body(cfgSummary(cfg)).button('Botón').button('Control').button('Cerrar').show(player);
  if(r.canceled&&String(r.cancelationReason)==='UserBusy'){player.sendMessage('§e[BYVC] Cierra la otra interfaz y vuelve a tocar la recámara.');return;}if(r.canceled||r.selection===2)return;
  if(r.selection===0){const f=new ui.ActionFormData().title('Qué hace cada botón');for(const k of KEY_OPTIONS)f.button(k.label+' · '+(cfg.actions[k.id]==='fire'?'Disparar':'Sin acción'));const v=await f.show(player);if(!v.canceled&&KEY_OPTIONS[v.selection]){const k=KEY_OPTIONS[v.selection].id;const a=await new ui.ActionFormData().title(keyLabel(k)).body('Selecciona una acción').button('Sin acción').button('Disparar').show(player);if(!a.canceled){const next={...getCfgForData(data).actions};if(a.selection===1)next[k]='fire';else delete next[k];saveNear(player,data,{actions:next});}}}
  else if(r.selection===1){const v=await new ui.ModalFormData().title('Control').dropdown('Fuente',MODE_OPTIONS.map(m=>m.label),{defaultValueIndex:Math.max(0,MODE_OPTIONS.findIndex(m=>m.id===cfg.mode))}).show(player);if(!v.canceled)saveNear(player,data,{mode:MODE_OPTIONS[v.formValues[0]].id});}
 }
}
const pairTick=new Map();
const LINK='byvc:handset_link', MAX_LINKS=16;
function isControl(id){return id===CONTROL_ITEM;}
function normalizeLinks(raw){
 if(!raw||typeof raw!=='object')return {schema:3,id:'',links:[]};
 const links=[],seen=new Set();
 for(const l of (Array.isArray(raw.links)?raw.links:[raw])){
  if(!l||typeof l.target!=='string'||!l.target||l.target.length>128||seen.has(l.target))continue;
  // The handset no longer has an assignment menu. The cannon's saved buttons are authoritative.
  seen.add(l.target);links.push({target:l.target,keys:null});if(links.length>=MAX_LINKS)break;
 }
 return {schema:3,id:typeof raw.id==='string'?raw.id.slice(0,128):'',links};
}
function readControl(held){
 if(!isControl(held?.typeId))return;
 try{return normalizeLinks(JSON.parse(held.getDynamicProperty(LINK)??'null'));}catch{return normalizeLinks(null);}
}
function linkCfg(l){const r=getIdentity(l.target),cfg=normalizeCfg(r?.cfg);return r?cfg:null;}
function linkKeys(l){const cfg=linkCfg(l);return l.keys??KEY_OPTIONS.filter(k=>cfg?.actions[k.id]==='fire').map(k=>k.id);}
function controlItem(p){const inv=p.getComponent('minecraft:inventory')?.container,slot=p.selectedSlotIndex,held=inv?.getItem(slot);return {inv,slot,held,ctx:readControl(held)};}
function writeControl(p,next,expected){
 const {inv,slot,held,ctx}=controlItem(p);if(!ctx||!sameLink(ctx,expected))throw Error('El mando ha cambiado de mano.');
 const n=normalizeLinks(next);if(!n.id)n.id='h'+Date.now().toString(36)+Math.random().toString(36).slice(2,12);
 held.setDynamicProperty(LINK,JSON.stringify(n));held.setLore(['§7Control inalámbrico BYVC',`§7Conexiones: ${n.links.length}/${MAX_LINKS}`,'§8Toca una recámara para vincular.','§8Usa al aire para entrar al control.']);inv.setItem(slot,held);return n;
}
function pairControl(player,c){
 if(!c||sessions.has(player.id)||player.isSneaking||player.hasTag('rc_bv:remote_locked')||!controlMountAllowed(player)||openMenus.has(player.id))return;
 const now=system.currentTick;if(now-(pairTick.get(player.id)??-1000)<8)return;pairTick.set(player.id,now);
 const initial=controlItem(player);if(!initial.ctx)return;
 system.run(()=>{try{
  if(!valid(player)||!sameLink(controlItem(player).ctx,initial.ctx)||player.selectedSlotIndex!==initial.slot)return;
  const r=resolveIdentity(c.data,true);if(!r)throw Error('Identidad no disponible');
  const previous=initial.ctx.links.find(l=>l.target===r.id);if(!previous&&initial.ctx.links.length>=MAX_LINKS)throw Error('Mando lleno. Elimina una conexión en el menú.');
  saveNear(player,c.data,{mode:'control'});
  const link={target:r.id,keys:previous?.keys??null};
  const links=previous?initial.ctx.links.map(l=>l.target===r.id?link:l):[...initial.ctx.links,link];
  writeControl(player,{...initial.ctx,links},initial.ctx);inputState.delete(player.id);
  player.onScreenDisplay.setActionBar(`§a${previous?'VÍNCULO ACTUALIZADO':'CAÑÓN VINCULADO'} §7· ${links.length}/${MAX_LINKS} · Usa al aire para controlar`);
  try{player.playSound('random.click',{volume:.6,pitch:1.2});}catch{}
 }catch(e){try{player.sendMessage('§c[BYVC] '+String(e))}catch{}}});
}
function linkStatus(p,l){
 const r=getIdentity(l.target);if(!r)return 'Identidad no disponible';if(!linkCfg(l))return 'Control inalámbrico desactivado';if(r.dim!==p.dimension.id)return 'Otra dimensión';
 try{let ld,at;const b=blockForIdentity(l.target);if(b){at=b.location;ld=getLoadAt(r.dim,r.pos);}else{const e=world.getEntity(r.entity),seat=world.getEntity(r.seat);if(!valid(e)||!valid(seat)||seat.dimension.id!==p.dimension.id)return 'No disponible';at=partPose(seat,e)?.center;if(!at)return 'Pose no reconocida';ld=observeBreech(e,seat,item(e),true)?.load;}if(norm(delta(at,p.location))>40)return 'Fuera de alcance';return `${ld?.charges??0} carga(s) · ${prettyItem(ld?.projectileId)}`;}catch{return 'Estado no disponible';}
}
function openHandsetMenu(p){
 if(!valid(p)||openMenus.has(p.id)||p.hasTag('rc_bv:remote_locked'))return;
 const now=system.currentTick;if(now-(menuTick.get(p.id)??-1000)<8)return;menuTick.set(p.id,now);
 restoreControl(p);openMenus.add(p.id);
 system.runTimeout(async()=>{try{
  let ctx=controlItem(p).ctx;if(!ctx)return;if(!ctx.id)ctx=writeControl(p,ctx,ctx);
  const check=()=>{if(!valid(p)||!sameLink(controlItem(p).ctx,ctx))throw Error('El mando ha cambiado.');};
  const save=links=>{check();ctx=writeControl(p,{...ctx,links},ctx);};
  const label=(l,i)=>`Cañón ${i+1} · ${l.target.slice(-6)}`;
  const choose=async(title,body,buttons)=>{check();const f=new ui.ActionFormData().title(title).body(body);for(const b of buttons)f.button(b);const r=await f.show(p);check();return r.canceled?-1:r.selection;};
  for(let turn=0;turn<60;turn++){
   const page=await choose('BYVC · Mando inalámbrico',`${ctx.links.length}/${MAX_LINKS} conexiones · Toca una recámara para añadir o actualizar.`,['Conexiones','Botones','Restablecer botones','Estado','Cerrar']);if(page<0||page===4)return;
   if(page===0){const i=await choose('Conexiones','Selecciona un vínculo para eliminarlo.',[...ctx.links.map(label),'Atrás']);if(i<0||i>=ctx.links.length)continue;const c=await choose('Eliminar conexión',label(ctx.links[i],i),['Eliminar','Cancelar']);if(c===0)save(ctx.links.filter((_,j)=>j!==i));}
   if(page===1){const k=await choose('Botones','Selecciona una tecla. Puedes asignar varios cañones.',[...KEY_OPTIONS.map(k=>k.label),'Atrás']);if(k<0||k>=KEY_OPTIONS.length||!ctx.links.length)continue;const key=KEY_OPTIONS[k].id;const form=new ui.ModalFormData().title(KEY_OPTIONS[k].label);for(let i=0;i<ctx.links.length;i++)form.toggle(label(ctx.links[i],i),{defaultValue:linkKeys(ctx.links[i]).includes(key)});const r=await form.show(p);check();if(!r.canceled&&r.formValues?.length===ctx.links.length)save(ctx.links.map((l,i)=>{const keys=linkKeys(l).filter(x=>x!==key);if(r.formValues[i]===true)keys.push(key);return {...l,keys};}));}
   if(page===2){const i=await choose('Restablecer botones','Selecciona un cañón para volver a utilizar los botones configurados en su recámara.',[...ctx.links.map(label),'Atrás']);if(i<0||i>=ctx.links.length)continue;const c=await choose('Botones heredados',`${label(ctx.links[i],i)} · ${linkCfg(ctx.links[i])?'Control activo':'Control no disponible'}`,['Heredar botones de recámara','Atrás']);if(c===0)save(ctx.links.map((l,j)=>j===i?{...l,keys:null}:l));}
   if(page===3){await choose('Estado de conexiones',ctx.links.map((l,i)=>`${label(l,i)}\n§7${linkStatus(p,l)}\n§rBotones: ${linkKeys(l).map(keyLabel).join(', ')||'Ninguno'}`).join('\n\n')||'No hay conexiones.',['Atrás']);}
  }
 }catch(e){try{p.sendMessage('§c[BYVC] Menú: '+String(e));}catch{}}finally{openMenus.delete(p.id);}},3);
}
const sessions=new Map(), useTick=new Map();
const LOCK='byvc:control_permissions';
const PERMS=[InputPermissionCategory.Movement,InputPermissionCategory.Jump];
const KEYS=['forward','back','left','right','jump'];
const ANIM_KEYS=['w','s','a','d','j'];
function heldControl(p){return readControl(p.getComponent('minecraft:equippable')?.getEquipment(EquipmentSlot.Mainhand));}
function sameLink(a,b){return !!a&&!!b&&JSON.stringify(a)===JSON.stringify(b);}
function inputKeys(p){const mv=p.inputInfo.getMovementVector();return {forward:mv.y>.3,back:mv.y<-.3,left:mv.x>.3,right:mv.x<-.3,jump:p.inputInfo.getButtonState(InputButton.Jump)===ButtonState.Pressed};}
function buttonPose(p,i,on){try{p.playAnimation(`animation.byvc.player.wc_rc_${ANIM_KEYS[i]}_${on?'on':'off'}`,{controller:'byvc.button_'+ANIM_KEYS[i]});}catch{}}
function restoreControl(p,announce=false){
 sessions.delete(p.id);inputState.delete(p.id);
 let saved;try{saved=JSON.parse(p.getDynamicProperty(LOCK)??'null');}catch{}
 if(!Array.isArray(saved)||saved.length!==2)return;
 try{for(let i=0;i<2;i++)if(typeof saved[i]==='boolean')p.inputPermissions.setPermissionCategory(PERMS[i],saved[i]&& !p.hasTag('rc_bv:remote_locked') && !(i===1&&p.hasTag('rc_bv:jump_locked')));p.setDynamicProperty(LOCK,undefined);}catch{return;}
 try{p.playAnimation('animation.byvc.player.wc_stop',{controller:'byvc.hold',blendOutTime:.2});for(let i=0;i<5;i++)buttonPose(p,i,false);}catch{}
 if(announce)try{p.onScreenDisplay.setActionBar('§8[§fBYV§8] §7Control del cañón desactivado');}catch{}
}
function controlMountAllowed(p){const m=riding(p);return !m||m.typeId===SEAT;}
function startControl(p,ctx){
 if(!ctx||!valid(p)||p.isSneaking||!controlMountAllowed(p)||p.hasTag('rc_bv:remote_locked')||openMenus.has(p.id))return;
 if(!sameLink(ctx,heldControl(p)))return;
 if(!ctx.links.some(linkCfg))return p.onScreenDisplay.setActionBar('§eNo hay vínculos válidos. Toca una recámara.');
 try{restoreControl(p);const saved=PERMS.map(k=>p.inputPermissions.isPermissionCategoryEnabled(k));p.setDynamicProperty(LOCK,JSON.stringify(saved));for(const k of (riding(p)?[InputPermissionCategory.Jump]:PERMS))p.inputPermissions.setPermissionCategory(k,false);
 sessions.set(p.id,{ctx,dim:p.dimension.id,since:system.currentTick,mount:riding(p)?.id??null});inputState.set(p.id,{signature:JSON.stringify(ctx),next:inputKeys(p)});
 p.playAnimation('animation.byvc.player.wc_hold',{controller:'byvc.hold',blendOutTime:.2});p.onScreenDisplay.setActionBar(riding(p)?'§8[§fBYV§8] §aControl remoto activo §7· Asiento BYV':'§8[§fBYV§8] §aControl remoto activo');
 }catch(e){restoreControl(p);try{p.sendMessage('§c[BYVC] No se pudo iniciar el control: '+String(e));}catch{}}
}
function controlContext(player){
 const active=sessions.get(player.id);if(!active)return;
 const ctx=heldControl(player);if(player.isSneaking||player.inputInfo.getButtonState(InputButton.Sneak)===ButtonState.Pressed||!controlMountAllowed(player)||(riding(player)?.id??null)!==active.mount||openMenus.has(player.id)||player.hasTag('rc_bv:remote_locked')||player.dimension.id!==active.dim||!sameLink(ctx,active.ctx)){restoreControl(player,true);return;}
 // Individual invalid links are skipped; they do not disconnect the other links.
 return ctx;
}
function useControl(p){
 if(system.currentTick-(pairTick.get(p.id)??-1000)<8||system.currentTick-(useTick.get(p.id)??-1000)<5)return;
 useTick.set(p.id,system.currentTick);
 if(sessions.has(p.id)){restoreControl(p,true);return;}
 if(p.hasTag('rc_bv:remote_locked'))return;
 let hit;try{hit=p.getBlockFromViewDirection({maxDistance:6});}catch{}const c=aimedBase(p,hit?.block);if(c){pairControl(p,c);return;}
 const ctx=heldControl(p);
 if(ctx?.links.length){startControl(p,ctx);return;}
 try{p.sendMessage('§e[BYVC] Vincula primero el mando tocando una recámara.');}catch{}
}
// Resolve the complete salvo before any projectile, recoil or HUD changes. One tick, one attempt per identity.
function fireConfiguredForPlayer(player,fireKeys,ctx,origin=player.location){
 const links=ctx?.links??[],keys=Array.isArray(fireKeys)?fireKeys:[fireKeys];
 const jobs=[],seen=new Set(),cache=new Map();let fallback;
 const scanSeat=seat=>{if(!cache.has(seat.id)){const v=readVehicle(seat);for(const b of v.bases)try{observeBreech(b.e,seat,b.id,true);}catch{}cache.set(seat.id,candidates(v,chainsOf(v),player));}return cache.get(seat.id);};
 // Refresh known live seats first, and nearby seats if an assembly transition has not yet been observed.
 for(const l of links)try{const r=getIdentity(l.target),seat=r?.seat?world.getEntity(r.seat):undefined;if(valid(seat)&&seat.dimension.id===player.dimension.id)scanSeat(seat);}catch{}
 if(links.some(l=>{const r=getIdentity(l.target);return !r||r.state==='block'||!r.seat||!validSafe(r.seat);}))for(const seat of (fallback=nearby(player,40)))try{scanSeat(seat);}catch{}
 for(const l of links){if(seen.has(l.target))continue;seen.add(l.target);try{
  const r=getIdentity(l.target),cfg=linkCfg(l);if(!r||!cfg||r.dim!==player.dimension.id||!keys.some(k=>l.keys===null?cfg.actions[k]==='fire':l.keys.includes(k)))continue;
  const block=blockForIdentity(l.target);if(block){if(block.dimension.id===player.dimension.id&&norm(delta(block.location,origin))<=40)jobs.push({block,id:l.target});continue;}
  let seat;try{seat=world.getEntity(r.seat);}catch{}
  const seats=valid(seat)&&seat.dimension.id===player.dimension.id?[seat]:(fallback??=nearby(player,40));
  let found=false;for(const vs of seats){for(const c of scanSeat(vs)){if(resolveIdentity(c.data)?.id!==l.target||norm(delta(c.base,origin))>40)continue;jobs.push({data:c.data,id:l.target});found=true;break;}if(found)break;}
 }catch{}}
 let fired=0;for(const j of jobs)try{if(j.block?fireCannon(j.block,player)===true:fire(j.data,'fire')===true)fired++;}catch{}
 if(links.length>1)try{player.onScreenDisplay.setActionBar(`§aSalva: ${fired}/${links.length} cañones disparados${fired<links.length?' §7· Revisa carga, alcance o vínculo':''}`);}catch{}
 return {fired,linked:links.length,ready:jobs.length};
}
function validSafe(id){try{return valid(world.getEntity(id));}catch{return false;}}
const inputState=new Map();
function controlPoll(){
 for(const p of world.getAllPlayers())try{
  const ctx=controlContext(p);if(!ctx){inputState.delete(p.id);continue;}
  const next=inputKeys(p);
  if(system.currentTick%10===0)for(const k of (riding(p)?[InputPermissionCategory.Jump]:PERMS))p.inputPermissions.setPermissionCategory(k,false);
  const signature=JSON.stringify(ctx),prev=inputState.get(p.id);inputState.set(p.id,{signature,next});if(!prev||prev.signature!==signature)continue;
  const pressed=[];for(let i=0;i<KEYS.length;i++){const k=KEYS[i];if(next[k]!==prev.next[k])buttonPose(p,i,next[k]);if(next[k]&&!prev.next[k])pressed.push(k);}if(pressed.length)fireConfiguredForPlayer(p,pressed,ctx);
  try{const active=KEYS.filter(k=>next[k]).map(keyLabel).join(' · ');p.onScreenDisplay.setActionBar(`§8[§fBYV§8] §aControl remoto activo§r§7${active?` · ${active}`:''}`);}catch{}
 }catch{try{restoreControl(p,true);}catch{}}
}

const supplyBlocks=new Map(), supplyCooldown=new Map();
const isChest=id=>id==='minecraft:chest'||id==='minecraft:trapped_chest'||(typeof id==='string'&&id.endsWith('copper_chest'));
const faceAdjacent=(a,b)=>Math.abs(a.x-b.x)+Math.abs(a.y-b.y)+Math.abs(a.z-b.z)===1;
function supplyOne(scan,load,containers,save){
 if(!scan?.valid||scan.materialId!=='steel'||!load||!Number.isInteger(load.charges)||load.charges<0||load.charges>chargeCapacity(scan))return;
 // One powder charge and one compatible shell by default. Manual extra charges stay intact.
 const need=load.charges<1?'charge':!load.projectileId?'projectile':null;if(!need)return;
 for(const inv of containers){if(!inv)continue;for(let i=0;i<inv.size;i++){
  const held=inv.getItem(i);if(ammoKind(held?.typeId)?.kind!==need)continue;
  const r=applyLoad(scan,load,held.typeId,fuzeFromItem(held));if(!r.ok)continue;
  const old=held.clone(),next=held.clone();if(next.amount===1)inv.setItem(i,undefined);else{next.amount--;inv.setItem(i,next);}
  try{save(r.load);}catch(e){inv.setItem(i,old);throw e;}return r.load;
 }}
}
function rememberSupplyBlock(b){if(isBreech(b?.typeId)){staticIdentity(b,true);const k=b.dimension.id+'|'+key(b.location);if(!supplyBlocks.has(k))supplyBlocks.set(k,{dim:b.dimension.id,pos:{...b.location},since:system.currentTick});}}
// Discover old builds without walking every individual block every tick.
function discoverSupply(p){
 const at=p.location,lo={x:Math.floor(at.x)-20,y:Math.max(p.dimension.heightRange.min,Math.floor(at.y)-12),z:Math.floor(at.z)-20},hi={x:Math.floor(at.x)+20,y:Math.min(p.dimension.heightRange.max-1,Math.floor(at.y)+12),z:Math.floor(at.z)+20};
 try{const found=p.dimension.getBlocks(new BlockVolume(lo,hi),{includeTypes:['cbc:steel_sliding_breech','cbc:steel_screw_breech']},true);for(const pos of found.getBlockLocationIterator())rememberSupplyBlock(p.dimension.getBlock(pos));}catch{}
}
function staticSupply(players){
 for(const r of staticRecords())try{rememberSupplyBlock(world.getDimension(r.dim).getBlock(r.pos));}catch{}
 for(const [k,r] of supplyBlocks)try{
  if(!players.some(p=>p.dimension.id===r.dim&&norm(delta(p.location,r.pos))<=40)){if(system.currentTick-r.since>1200)supplyBlocks.delete(k);continue;}
  const dim=world.getDimension(r.dim),b=dim.getBlock(r.pos);if(!b)continue;
  if(!isBreech(b.typeId)){supplyBlocks.delete(k);continue;}
  const identity=staticIdentity(b,true);if(!identity||identity.state!=='block')continue;
  syncStaticLoadIndex(r.dim,r.pos,identity.load);
  if(system.currentTick-r.since<30||system.currentTick-(supplyCooldown.get(k)??-1000)<30)continue;
  if(identity.load?.charges>0&&identity.load?.projectileId)continue;
  const found=findCannon(r.pos,makeReader(b));if(!found?.scan.valid)continue;
  const containers=[];for(const d of dirs){const chest=dim.getBlock(add(r.pos,dirVec(d)));if(isChest(chest?.typeId))containers.push(chest.getComponent('minecraft:inventory')?.container);}
  if(!containers.length)continue;
  supplyOne(found.scan,getLoadAt(r.dim,r.pos),containers,ld=>setLoadAt(r.dim,r.pos,ld));
 }catch{}
}
function proxyContainers(v,c){
 const pose=c.pose;if(!pose)return [];
 const adjacent=v.chests.filter(ch=>{const q=relativeCell(pose,partPose(v.seat,ch.e));return q&&faceAdjacent(q,{x:0,y:0,z:0});});if(!adjacent.length)return [];
 const result=[];let proxies=[];
 try{const ids=JSON.parse(v.seat.getDynamicProperty('rc_bv:container_ids')??'[]');if(Array.isArray(ids))proxies=ids.slice(0,256).map(id=>world.getEntity(id)).filter(e=>valid(e)&&e.typeId==='rc_bv:container');}catch{}
 // Cross-pack private data may be inaccessible; only use an exact, unique physical match to a known chest on this vehicle in that case.
 for(const ch of adjacent)try{
  let matches=proxies.filter(e=>{try{return e.getDynamicProperty('rc_bv:vehicle_seat_id')===v.seat.id&&faceSame(ch.p,{x:e.getDynamicProperty('rc_bv:p_ox'),y:e.getDynamicProperty('rc_bv:p_oy'),z:e.getDynamicProperty('rc_bv:p_oz')});}catch{return false;}});
  if(!matches.length&&!proxies.length){const at=partPose(v.seat,ch.e)?.center;if(!at)continue;matches=v.seat.dimension.getEntities({type:'rc_bv:container',location:at,maxDistance:.6}).filter(e=>{try{const owner=e.getDynamicProperty('rc_bv:vehicle_seat_id');return (!owner||owner===v.seat.id)&&['container.chest','container.chestCopper'].includes(e.nameTag);}catch{return false;}});}
  if(matches.length!==1)continue;const inv=matches[0].getComponent('minecraft:inventory')?.container;if(inv&&!result.includes(inv))result.push(inv);
 }catch{}return result;
}
function faceSame(a,b){return ['x','y','z'].every(k=>Number.isFinite(b[k])&&Math.abs(a[k]-b[k])<.05);}
function mobileSupply(players){
 const seen=new Set();for(const p of players)for(const seat of nearby(p,40))try{
  if(seen.has(seat.id))continue;seen.add(seat.id);const v=readVehicle(seat);if(!v.chests.length||!v.count)continue;
  for(const c of chainsOf(v))try{
   if(c.twin||!c.pose||system.currentTick-(last.get(seat.id+':'+c.b.e.id)??-1000)<24||system.currentTick-(supplyCooldown.get(c.b.e.id)??-1000)<30)continue;
   const origin={x:0,y:0,z:0};const scan=scanCannon(origin,pos=>{const i=dot(pos,c.d);return {typeId:Number.isInteger(i)&&key(pos)===key(add(origin,c.d,i))&&c.parts[i]?'cbc:'+c.parts[i]:'minecraft:air'};},c.dir);
   const identity=observeBreech(c.b.e,seat,c.b.id,true);if(!identity||identity.state!=='mobile'||!identity.restoreKnown)continue;
   const load=identity.load;if(!load||load.charges>0&&load.projectileId)continue;
   const containers=proxyContainers(v,c);if(!containers.length)continue;
   supplyOne(scan,load,containers,ld=>setIdentityLoad(identity.id,ld,'mobile'));
  }catch{}
 }catch{}
}
let supplyCycle=0;
function supplyPoll(){if(S.frozen)return;const players=world.getAllPlayers();if(++supplyCycle%10===0)for(const p of players)discoverSupply(p);staticSupply(players);mobileSupply(players);if(supplyCooldown.size>512)for(const [k,t] of supplyCooldown)if(system.currentTick-t>100)supplyCooldown.delete(k);}

const blackControls=createBlackControls({nearby,readVehicle,partPose,item,restorationPosition,stableAssemblyOffset,assemblyLocation,cell,prop,poseProp,isBreech,resolveIdentity,aimedBase,saveNear,openMenus,sessions,dispatch:(p,links,keyId,origin)=>fireConfiguredForPlayer(p,[keyId],{links:links.map(target=>({target,keys:[keyId]}))},origin)});
system.afterEvents.scriptEventReceive.subscribe(ev=>{
 if(!['byvc:fire','byvc:check','byvc:load','byvc:config','byvc:pair','byvc:stop','byvc:control','byvc:wireless'].includes(ev.id)||ev.sourceEntity?.typeId!=='minecraft:player')return;
 const p=ev.sourceEntity;system.run(()=>{if(ev.id==='byvc:wireless')return openHandsetMenu(p);if(ev.id==='byvc:stop')return restoreControl(p,true);if(ev.id==='byvc:control'){const ctx=heldControl(p);if(ctx)startControl(p,ctx);else p.sendMessage('§eSostén el mando negro vinculado.');return;}if(ev.id==='byvc:pair'){const c=aimedBase(p);if(c)pairControl(p,c);else p.sendMessage('§e[BYVC] Apunta a la base del cañón, fijo o ensamblado.');return;}if(ev.id==='byvc:config'){const c=aimedBase(p);if(c)openConfigFromCandidate(p,c);else p.sendMessage('§eApunta a la base del cañón.');return;}if(ev.id!=='byvc:load')return safeRun(p,ev.id==='byvc:check');try{const id=p.getComponent('minecraft:inventory')?.container?.getItem(p.selectedSlotIndex)?.typeId;if(!ammoKind(id))return p.sendMessage('§e[BYVC] Sostén una carga o un proyectil.');const c=aimed(p);if(!c)return p.sendMessage('§e[BYVC] Acércate y apunta al cañón móvil.');manual(p,id,c);}catch(e){p.sendMessage('§c[BYVC] '+String(e));}});
});
world.afterEvents.worldLoad.subscribe(()=>{
 // Nearby only. No scan of the entire world and no repeated property writes when correct.
 system.runInterval(()=>{const visited=new Set();for(const p of world.getAllPlayers())try{for(const seat of nearby(p)){if(visited.has(seat.id))continue;visited.add(seat.id);try{const v=readVehicle(seat);blackControls.observe(v);if(v.count)align(chainsOf(v));for(const b of v.bases)try{observeBreech(b.e,seat,b.id,true);}catch{}}catch{}}}catch{}try{recoverStatic((e,seat,type)=>{if(item(e)===type)observeBreech(e,seat,type,true);},r=>syncStaticLoadIndex(r.dim,r.pos,r.load));}catch{}},5);
 // Follow only loaded recámaras every tick, so their final restoration cell stays current.
 system.runInterval(()=>{for(const r of loadedMobileRecords())try{const e=world.getEntity(r.entity),seat=world.getEntity(r.seat);if(valid(e)&&valid(seat)&&item(e)===r.type)observeBreech(e,seat,r.type,true);}catch{}},1);
 system.runInterval(()=>{try{blackControls.recover();}catch{}},5);
 system.runInterval(()=>{try{blackControls.visualTick();}catch{}},1);
 // Capture the original cells promptly after BYV creates its assembly seat.
 world.afterEvents.entitySpawn?.subscribe(ev=>{const seat=ev.entity;if(seat?.typeId!==SEAT)return;for(const delay of [1,2,3,5,10])system.runTimeout(()=>{try{if(!valid(seat))return;const v=readVehicle(seat);blackControls.observe(v);for(const b of v.bases)try{observeBreech(b.e,seat,b.id,true);}catch{}}catch{}},delay);});
 system.runInterval(()=>{try{controlPoll();}catch{}},1);
 system.runInterval(()=>{try{supplyPoll();}catch{}},10);
 system.runTimeout(()=>{for(const p of world.getAllPlayers())discoverSupply(p);},40);
 // BYV visual entities have zero collision; use block ray and aim fallback as well as direct entity interaction.
 world.beforeEvents.playerInteractWithBlock.subscribe(ev=>{try{const id=ev.itemStack?.typeId;if(blackControls.route(ev.player,id,ev.block,undefined,ev.isFirstEvent!==false)){ev.cancel=true;return;}if(isControl(id)){if(sessions.has(ev.player.id)){ev.cancel=true;if(ev.isFirstEvent!==false)system.run(()=>useControl(ev.player));return;}if(ev.player.hasTag('rc_bv:remote_locked'))return;if(ev.player.isSneaking){ev.cancel=true;if(ev.isFirstEvent!==false)system.run(()=>useControl(ev.player));return;}const c=aimedBase(ev.player,ev.block);if(c){ev.cancel=true;if(ev.isFirstEvent!==false)pairControl(ev.player,c);}return;}if(id===WRENCH){if(ev.player.isSneaking)return;const c=aimedBase(ev.player,ev.block);if(c){ev.cancel=true;if(ev.isFirstEvent!==false)openConfigFromCandidate(ev.player,c);}return;}if(!isManual(id)||parsePart(ev.block.typeId))return;const c=aimed(ev.player,ev.block);if(!c)return;ev.cancel=true;if(ev.isFirstEvent)manual(ev.player,id,c);}catch{}});
 world.beforeEvents.playerInteractWithEntity?.subscribe(ev=>{try{const id=ev.itemStack?.typeId;if(blackControls.route(ev.player,id,undefined,ev.target,ev.isFirstEvent!==false)){ev.cancel=true;return;}if(isControl(id)){if(sessions.has(ev.player.id)){ev.cancel=true;if(ev.isFirstEvent!==false)system.run(()=>useControl(ev.player));return;}if(ev.player.hasTag('rc_bv:remote_locked'))return;if(ev.player.isSneaking){ev.cancel=true;if(ev.isFirstEvent!==false)system.run(()=>useControl(ev.player));return;}const c=aimedBase(ev.player,undefined,ev.target);if(c){ev.cancel=true;pairControl(ev.player,c);}return;}if(id===WRENCH&&ev.target?.typeId?.startsWith('rc_bv:')){if(ev.player.isSneaking)return;const c=aimedBase(ev.player,undefined,ev.target);if(c){ev.cancel=true;openConfigFromCandidate(ev.player,c);}return;}if(!isManual(id)||!ev.target?.typeId?.startsWith('rc_bv:'))return;const c=aimed(ev.player,undefined,ev.target);if(!c)return;ev.cancel=true;manual(ev.player,id,c);}catch{}});
 world.afterEvents.itemUse.subscribe(ev=>{const id=ev.itemStack?.typeId;if(isControl(id)){try{useControl(ev.source);}catch{}return;}if(id===WRENCH){try{const hit=ev.source.getBlockFromViewDirection({maxDistance:6});if(blackControls.route(ev.source,id,hit?.block))return;if(ev.source.isSneaking)return;const c=aimedBase(ev.source,hit?.block);if(c)openConfigFromCandidate(ev.source,c);}catch{}return;}if(!isManual(id))return;try{const hit=ev.source.getBlockFromViewDirection({maxDistance:6});if(hit&&parsePart(hit.block.typeId))return;const c=aimed(ev.source,hit?.block);if(c)manual(ev.source,id,c);}catch{}});
 world.beforeEvents.playerLeave?.subscribe(ev=>{try{restoreControl(ev.player);}catch{}});
 world.afterEvents.playerSpawn.subscribe(ev=>{try{restoreControl(ev.player);}catch{}});
 for(const p of world.getAllPlayers())try{restoreControl(p);}catch{}
 world.afterEvents.playerLeave.subscribe(ev=>{blackControls.leave(ev.playerId);sessions.delete(ev.playerId);useTick.delete(ev.playerId);triggerTick.delete(ev.playerId);inputState.delete(ev.playerId);pairTick.delete(ev.playerId);menuTick.delete(ev.playerId);openMenus.delete(ev.playerId);});
 world.afterEvents.playerBreakBlock.subscribe(ev=>{try{if(isBlackControl(ev.brokenBlockPermutation.type.id))blackControls.clearAt(ev.dimension.id,ev.block.location);if(isBreech(ev.brokenBlockPermutation.type.id)){clearStatic(ev.dimension.id,ev.block.location);supplyBlocks.delete(ev.dimension.id+'|'+key(ev.block.location));}}catch{}});
 world.afterEvents.blockExplode?.subscribe(ev=>{try{if(isBlackControl(ev.explodedBlockPermutation?.type?.id))blackControls.clearAt(ev.block.dimension.id,ev.block.location);clearStatic(ev.block.dimension.id,ev.block.location);}catch{}});
 world.afterEvents.playerPlaceBlock.subscribe(ev=>{try{if(isBlackControl(ev.block.typeId))blackControls.clearAt(ev.block.dimension.id,ev.block.location);if(isBreech(ev.block.typeId)){clearStatic(ev.block.dimension.id,ev.block.location);clearLoadAt(ev.block.dimension.id,ev.block.location);staticIdentity(ev.block,true);rememberSupplyBlock(ev.block);}}catch{}});
 // Right-click may be swallowed by BYV's invisible hitboxes. Its after-event is a second chance.
 world.afterEvents.playerInteractWithEntity?.subscribe(ev=>{try{const id=ev.itemStack?.typeId;if(blackControls.route(ev.player,id,undefined,ev.target,ev.isFirstEvent!==false))return;if(!ev.player.isSneaking&&(id===WRENCH||isControl(id))){const c=aimedBase(ev.player,undefined,ev.target);if(c){if(id===WRENCH)openConfigFromCandidate(ev.player,c);else if(!sessions.has(ev.player.id))pairControl(ev.player,c);}}}catch{}});

});
