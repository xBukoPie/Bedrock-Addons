import { world, system } from '@minecraft/server';
import { detonateNuclear, nuclearStatus } from './bog/nuclearBomb.js';
const BOMB='byvb:nuclear_bomb';
const get=(e,k)=>{try{return Number(e.getProperty('rc_bv:'+k))||0;}catch{return 0;}};
const vadd=(a,b)=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const valid=e=>!!e?.isValid;
function rotate(v,yaw,pitch,roll){
 const y=-yaw*Math.PI/360,p=pitch*Math.PI/360,r=-roll*Math.PI/360;
 const f=Math.cos(y),l=Math.sin(y),u=Math.sin(p),d=Math.cos(p),h=Math.sin(r),c=Math.cos(r);
 const q={x:f*c*u+l*h*d,y:l*c*d+f*h*u,z:f*h*d-l*c*u,w:f*c*d-l*h*u};
 const x=2*(q.y*v.z-q.z*v.y),z=2*(q.x*v.y-q.y*v.x),yy=2*(q.z*v.x-q.x*v.z);
 return {x:v.x+q.w*x+q.y*z-q.z*yy,y:v.y+q.w*yy+q.z*x-q.x*z,z:v.z+q.w*z+q.x*yy-q.y*x};
}
function riders(e){try{return e.getComponent('minecraft:rideable')?.getRiders()??[];}catch{return [];}}
// BYV BF() ejects unknown items at As(seat, rounded offset + .7*facing).
// Match only the public dispenser shape and exact output location, no private data.
const scale=(v,k)=>({x:v.x*k,y:v.y*k,z:v.z*k});
const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
function parent(e){try{return e.getComponent('minecraft:riding')?.entityRidingOn;}catch{}}
function owner(e){let p=e;for(let i=0;i<32&&valid(p);i++){if(p.typeId==='rc_bv:controller_seat_entity')return p;p=parent(p);}}
// Observe only loaded BYV dispenser proxies. A falling inventory item is not armed
// without a known outlet or a recent inventory debit at a matching proxy.
const history=new Map();
const length=v=>Math.hypot(v.x,v.y,v.z);
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const unit=v=>length(v)>.001?scale(v,1/length(v)):undefined;
const query=(dim,opts)=>{try{return dim.getEntities(opts);}catch{return [];}};
function ammoCount(e){try{const inv=e.getComponent('minecraft:inventory')?.container;if(!inv)return;let n=0;for(const i of [3,4,5,12,13,14,21,22,23]){if(i>=inv.size)continue;const item=inv.getItem(i);if(item?.typeId===BOMB)n+=item.amount;}return n;}catch{}}
function sampleProxy(e){
 if(!valid(e)||e.nameTag!=='container.dispenser')return;
 const now=system.currentTick, count=ammoCount(e);if(count===undefined)return;
 let h=history.get(e.id);if(!h)h={count,credits:[],points:[],dim:e.dimension.id};
 if(h.dim!==e.dimension.id){h={count,credits:[],points:[],dim:e.dimension.id};}
 if(count<h.count)for(let i=0;i<Math.min(9,h.count-count);i++)h.credits.push(now);
 h.count=count;h.credits=h.credits.filter(t=>now-t<=8);h.points.push({at:{...e.location},tick:now});h.points=h.points.filter(p=>now-p.tick<=8).slice(-8);h.tick=now;history.set(e.id,h);return h;
}
function sampleNearby(){
 if(typeof world.getAllPlayers!=='function')return;
 const seen=new Set();for(const player of world.getAllPlayers())for(const e of query(player.dimension,{type:'rc_bv:container',location:player.location,maxDistance:128})){
  if(seen.has(e.id)||seen.size>=128)continue;seen.add(e.id);try{sampleProxy(e);}catch{}
 }
 for(const [id,h] of history)if(system.currentTick-h.tick>20)history.delete(id);
}
function outlet(dim,pos,current,velocity){
 const candidates=new Map();const movement=unit(velocity??{x:0,y:0,z:0});
 function consider(seat,e){
  if(!valid(e)||!valid(seat)||e.typeId!=='rc_bv:shape_block')return;
  if(get(e,'sh_model')!==71||get(e,'sh_tex')!==0||get(e,'joint')||get(e,'spin_axis'))return;
  const tilt=get(e,'block_tilt');if(Math.abs(tilt)>1&&Math.abs(Math.abs(tilt)-180)>1)return;
  const sign=Math.abs(tilt)>90?-1:1;
  const off={x:Math.round(get(e,'offset_x')),y:Math.round(get(e,'offset_y'))+.7*sign,z:Math.round(get(e,'offset_z'))};
  const angles=['rot_y','pitch','roll'].map(k=>get(seat,k));
  const dir=rotate({x:0,y:sign,z:0},...angles);
  const at=vadd(seat.location,rotate(off,...angles));
  let error=dist(at,pos);try{const v=seat.getVelocity();if(length(v)<=5)for(const t of [1,2,3])error=Math.min(error,dist(sub(at,scale(v,t)),pos));}catch{}
  if(error<=.58)candidates.set(e.id,{at,dir,error,source:'modelo'});
 }
 for(const seat of query(dim,{type:'rc_bv:controller_seat_entity',location:pos,maxDistance:160})){
  const seen=new Set(),todo=riders(seat).slice();for(let i=0;i<todo.length&&i<4096;i++){
   const e=todo[i];if(!valid(e)||seen.has(e.id))continue;seen.add(e.id);consider(seat,e);if(e.typeId.startsWith('rc_bv:'))todo.push(...riders(e));
  }
 }
 if(!candidates.size)for(const e of query(dim,{type:'rc_bv:shape_block',location:pos,maxDistance:160}))consider(owner(e),e);
 const found=[...candidates.values()].sort((a,b)=>a.error-b.error);
 if(found.length===1||found.length>1&&found[1].error-found[0].error>.22)return found[0];
 if(found.length>1)return;
 // Horizontal dispensers have no model 71. In physics assemblies use the
 // actual inventory proxy and a recent debit, not assumptions about yaw.
 if(!movement||length(velocity)<.06)return;
 const proxies=[];for(const e of query(dim,{type:'rc_bv:container',location:pos,maxDistance:16}))try{
  const h=sampleProxy(e);if(!h?.credits.length)continue;
  let best;for(const p of h.points){const d=sub(pos,p.at),r=length(d);if(r<.18||r>2.1)continue;const dir=unit(d);if(dot(dir,movement)<.18)continue;
   const error=Math.abs(r-.7)+.08*(system.currentTick-p.tick);if(!best||error<best.error)best={at:pos,dir:movement,error,source:'inventario',h};
  }
  if(best)proxies.push(best);
 }catch{}
 proxies.sort((a,b)=>a.error-b.error);if(proxies.length===1||proxies.length>1&&proxies[1].error-proxies[0].error>.35)return proxies[0];
}
const pending=new Map(), tracked=new Map(), finished=new Set();
const stats={items:0,matched:0,converted:0,impacts:0,errors:0,last:'Sin lanzamientos',source:'-',jobs:0};
function note(msg,error=false){stats.last=msg;if(error){stats.errors++;console.warn('[BYVB] '+msg);}}
function track(e){if(!valid(e)||e.typeId!==BOMB||finished.has(e.id)||tracked.has(e.id))return;tracked.set(e.id,{e,born:system.currentTick,previous:{...e.location},falling:false});}
function convert(e,dim,pos,out){
 let bomb;try{
  if(!valid(e)||e.getComponent('minecraft:item')?.itemStack?.typeId!==BOMB||e.getComponent('minecraft:item')?.itemStack?.amount!==1)return;
  bomb=dim.spawnEntity(BOMB,{...e.location});
  const p=bomb.getComponent('minecraft:projectile');if(!p)throw Error('No existe componente de proyectil');
  p.shoot(scale(out.dir,.35),{uncertainty:0});
  e.remove();track(bomb);if(out.h)out.h.credits.shift();stats.converted++;stats.source=out.source;note('Proyectil generado · '+out.source);
 }catch(err){try{if(valid(bomb))bomb.remove();}catch{}note('Error de conversión: '+err,true);}
}
// Some item components are not populated in the first spawn callback. Retry
// for a few ticks and retain the initial world position of the dispensed item.
function observeItem(e){if(!valid(e)||e.typeId!=='minecraft:item'||pending.has(e.id)||pending.size>=256)return;
 let stack;try{stack=e.getComponent('minecraft:item')?.itemStack;}catch{}
 if(stack&&stack.typeId!==BOMB)return;
 pending.set(e.id,{e,dim:e.dimension,pos:{...e.location},born:system.currentTick,seen:false});
}
function inspectPending(){for(const [id,r] of pending)try{
 const e=r.e;if(!valid(e)){pending.delete(id);continue;}
 const stack=e.getComponent('minecraft:item')?.itemStack,age=system.currentTick-r.born;
 if(!stack){if(age>6)pending.delete(id);continue;}
 if(stack.typeId!==BOMB||stack.amount!==1){pending.delete(id);continue;}
 if(!r.seen){r.seen=true;stats.items++;}
 const out=outlet(r.dim,r.pos,e.location,e.getVelocity());
 if(out){pending.delete(id);stats.matched++;convert(e,r.dim,r.pos,out);continue;}
 if(age>=6){pending.delete(id);note('Ítem sin origen BYV confirmado');}
 }catch(err){pending.delete(id);note('Error de detección: '+err,true);}}
world.afterEvents.entitySpawn.subscribe(ev=>{try{const e=ev.entity;if(e.typeId===BOMB)track(e);else observeItem(e);}catch(err){note('Error de aparición: '+err,true);}});
// Each impact starts independently. The terrain scheduler limits shared work.
function startBlast(dim,loc){
 stats.jobs++;note('Explosión Hydrogen iniciada');
 void detonateNuclear(dim,loc).catch(e=>note('Error de explosión: '+e,true));
}
function detonate(e,dim,loc){
 if(!valid(e)||e.typeId!==BOMB||finished.has(e.id))return;
 const id=e.id;finished.add(id);tracked.delete(id);
 try{e.remove();}catch(err){finished.delete(id);note('No se pudo retirar proyectil: '+err,true);return;}
 system.runTimeout(()=>finished.delete(id),100);
 if(!world.gameRules.tntExplodes){note('Impacto sin explosión: tntExplodes desactivado');return;}
 stats.impacts++;note('Impacto reconocido');startBlast(dim,loc);
}
function impact(ev){try{detonate(ev.projectile,ev.dimension,{...ev.location});}catch(err){note('Error de impacto: '+err,true);}}
world.afterEvents.projectileHitBlock.subscribe(impact);
// Secondary contact detection for projectiles that settle without emitting a hit event.
// Only actual bomb entities qualify, never dropped inventory items.
function solidBelow(dim,pos){try{const b=dim.getBlock({x:Math.floor(pos.x),y:Math.floor(pos.y-.08),z:Math.floor(pos.z)});return !!b&&b.isSolid;}catch{return false;}}
function poll(){try{sampleNearby();inspectPending();}catch(err){note("Error de detección: "+err,true);}for(const [id,r] of tracked)try{
 const e=r.e;if(!valid(e)){tracked.delete(id);continue;}
 const pos={...e.location},v=e.getVelocity(),age=system.currentTick-r.born;
 if(v.y<-.025||pos.y<r.previous.y-.025)r.falling=true;
 if(age>=3&&r.falling){
  // Native event is preferred; swept block ray covers fast falls and missed events.
  const travel=sub(pos,r.previous),n=length(travel);
  let hit;try{if(n>.001&&travel.y<0)hit=e.dimension.getBlockFromRay(r.previous,scale(travel,1/n),{maxDistance:n+.15,includeLiquidBlocks:false,includePassableBlocks:false});}catch{}
  if(hit?.block?.isSolid){detonate(e,e.dimension,hit.block.location);continue;}
  if(solidBelow(e.dimension,pos)&&(e.isOnGround||Math.abs(v.y)<.03)){detonate(e,e.dimension,pos);continue;}
 }
 r.previous=pos;
 }catch(err){note('Error de seguimiento: '+err,true);}}
system.runInterval(poll,1);
// Recover a bomb when its chunk is loaded again.
world.afterEvents.entityLoad?.subscribe(ev=>{try{track(ev.entity);}catch{}});
// Diagnostics only: no spawning and no detonation from the command.
system.afterEvents.scriptEventReceive.subscribe(ev=>{if(ev.id!=='byvb:status'||ev.sourceEntity?.typeId!=='minecraft:player')return;const p=ev.sourceEntity;try{p.sendMessage(`§e[BYVB] Ítems: ${stats.items} | Dispensadores: ${stats.matched} | Proyectiles: ${stats.converted} | Impactos: ${stats.impacts} | Explosiones: ${stats.jobs} | Errores: ${stats.errors}\n§7${stats.last} | Origen: ${stats.source} | Pendientes: ${pending.size} | TNT: ${world.gameRules.tntExplodes}\n§7Explosiones activas: ${nuclearStatus().active} | Regiones: ${nuclearStatus().regions}/2 | En espera: ${nuclearStatus().waiting} | Trabajos compartidos: ${nuclearStatus().merged} | Terminadas: ${nuclearStatus().completed}`);}catch{}});
