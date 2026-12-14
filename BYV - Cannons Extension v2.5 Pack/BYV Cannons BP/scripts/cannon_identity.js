// Extension-owned registry. No BYV private properties. Keep one identity per recámara.
import {world} from '@minecraft/server';
export const isBreech=id=>id==='cbc:steel_sliding_breech'||id==='cbc:steel_screw_breech';
const PREFIX='byvc:identity:', ID='byvc:identity';
const loadKey=(dim,pos)=>`cbc:load:${dim}:${pos.x},${pos.y},${pos.z}`;
const projectiles=new Set(['he_shell','ap_shell','shrapnel_shell','smoke_shell','poison_shell']);
function normalizeLoad(raw){if(typeof raw==='string')try{raw=JSON.parse(raw);}catch{raw=null;}const charges=Number(raw?.charges),fuze=Number(raw?.fuze);return {charges:Number.isInteger(charges)&&charges>=0?charges:0,...(projectiles.has(raw?.projectileId)?{projectileId:raw.projectileId,fuze:Number.isFinite(fuze)?Math.max(0,Math.round(fuze)):0}:{})};}
function oldStaticLoad(dim,pos){return normalizeLoad(world.getDynamicProperty(loadKey(dim,pos)));}
function oldMobileLoad(e){return normalizeLoad(e.getDynamicProperty('byvc:manual_load'));}
function hasLoad(ld){return !!(ld?.charges||ld?.projectileId);}
function forgetIndex(dim,pos){try{world.setDynamicProperty(loadKey(dim,pos),undefined);}catch{}}
const records=new Map();let loaded=false;
const posKey=(dim,p)=>`${dim}|${p.x},${p.y},${p.z}`;
const same=(a,b)=>a&&b&&posKey(a.dim,a.pos)===posKey(b.dim,b.pos);
function init(){if(loaded)return;for(const k of world.getDynamicPropertyIds())if(k.startsWith(PREFIX))try{const r=JSON.parse(world.getDynamicProperty(k));if(r?.id&&isBreech(r.type)&&r.pos)records.set(r.id,r);}catch{}loaded=true;}
function store(r){const previous=records.get(r.id);if(JSON.stringify(previous)===JSON.stringify(r))return r;world.setDynamicProperty(PREFIX+r.id,JSON.stringify(r));records.set(r.id,r);return r;}
function remove(r){world.setDynamicProperty(PREFIX+r.id,undefined);records.delete(r.id);}
function blockAt(r){try{return world.getDimension(r.dim).getBlock(r.pos);}catch{}}
function entity(id){try{return world.getEntity(id);}catch{}}
function alive(id){return !!entity(id)?.isValid;}
function newId(){let id;do{id='c'+Date.now().toString(36)+Math.random().toString(36).slice(2,10);}while(records.has(id));return id;}
export function getIdentity(id){init();return records.get(id);}
export function staticRecords(){init();return [...records.values()].filter(r=>r.state==='block');}
export function loadedMobileRecords(){init();return [...records.values()].filter(r=>r.state==='mobile'&&hasLoad(r.load));}
function staticMatches(loc){return [...records.values()].filter(r=>same(r,loc)&&r.type===loc.type&&(r.state==='block'||(r.restoreKnown!==false&&!alive(r.entity)&&!alive(r.seat))));}
// Read-only: safe for before-events. Ambiguous positions never authorize consumption.
export function readStaticLoad(dim,pos){init();const b=blockAt({dim,pos});if(!isBreech(b?.typeId))return oldStaticLoad(dim,pos);const matches=staticMatches({dim,pos,type:b.typeId});if(matches.length>1)return {charges:0};const r=matches[0];return r?.load!==undefined?normalizeLoad(r.load):oldStaticLoad(dim,pos);}
export function setIdentityLoad(id,load,state){init();const r=records.get(id);if(!r||r.state!==state)throw Error('La recámara cambió de estado.');return store({...r,load:normalizeLoad(load)}).load;}
export function dischargeIdentityLoads(){init();let n=0;for(const r of records.values())if(r.load!==undefined&&hasLoad(r.load)){store({...r,load:{charges:0}});n++;}return n;}
export function staticIdentity(block,create=false){
 init();if(!isBreech(block?.typeId))return;
 const loc={dim:block.dimension.id,pos:{...block.location},type:block.typeId};
 const matches=staticMatches(loc);
 if(matches.length!==1){if(matches.length||!create)return;return store({id:newId(),...loc,state:'block',cfg:null,load:oldStaticLoad(loc.dim,loc.pos)});}
 const r=matches[0];const load=r.load!==undefined?normalizeLoad(r.load):oldStaticLoad(loc.dim,loc.pos);return store({...r,load,state:'block',entity:undefined,seat:undefined,restOffset:undefined,restoreKnown:undefined});
}
// Original BYV restores blocks with yaw only, not the current servo angle/pitch/roll.
export function restorationPosition(seat,offset,yaw){const a=yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);return {x:Math.floor(seat.x+offset.x*c-offset.z*s),y:Math.round(seat.y-.5)+Math.round(offset.y),z:Math.floor(seat.z+offset.x*s+offset.z*c)};}
// The original BYV restores the unrotated assembly cell, not the displayed servo pose.
// Keep it for the lifetime of an entity. An unrecognized pose must not migrate an identity.
export function stableAssemblyOffset(seat,e,cell,prop){
 const p=cell(e),rounded={x:Math.round(p.x),y:Math.round(p.y),z:Math.round(p.z)};
 if(![p.x,p.y,p.z].every(Number.isFinite)||Math.hypot(p.x-rounded.x,p.y-rounded.y,p.z-rounded.z)>.05)return;
 if(prop(e,'spin_axis')||prop(e,'jpiv')||Math.abs(prop(e,'spin'))>.01)return;
 const j=prop(e,'joint'),axis=Math.floor(j/1000);
 if(j){if(axis<1||axis>3||prop(e,'piv_x')<1)return;return rounded;}
 if(['piv_x','piv_y','piv_z'].some(k=>Math.abs(prop(e,k))>.01))return;
 const diff=(a,b)=>Math.abs(((a-b+180)%360+360)%360-180);
 if(['rot_y','pitch','roll'].some(k=>diff(prop(e,k),prop(seat,k))>.05))return;
 return rounded;
}
export function assemblyLocation(r,seat,offset,yaw){
 const saved=r?.state==='mobile'?r.restOffset:undefined,stable=saved??offset;
 return {dim:seat.dimension.id,pos:stable?restorationPosition(seat.location,stable,yaw):r?.pos??restorationPosition(seat.location,{x:0,y:0,z:0},yaw),restOffset:stable,restoreKnown:!!stable};
}
export function mobileIdentity(e,seat,type,pos,create=false,offset,yaw=0){
 init();if(!e?.isValid||!seat?.isValid||!isBreech(type))return;
 // pos is undefined for a transformed pose with no known original cell.
 let id=e.getDynamicProperty(ID),r=typeof id==='string'?records.get(id):undefined;
 if(r&&(r.type!==type||r.state==='block'||r.entity!==e.id))r=undefined;
 if(!r){const existing=[...records.values()].filter(a=>a.state==='mobile'&&a.entity===e.id&&a.seat===seat.id&&a.type===type);if(existing.length===1)r=existing[0];else if(existing.length>1)return;}
 if(!r&&pos){const loc={dim:seat.dimension.id,pos};const matches=[...records.values()].filter(x=>x.state==='block'&&x.type===type&&same(x,loc)&&blockAt(x)?.isAir);if(matches.length===1)r=matches[0];else if(matches.length>1)return;}
 const legacy=e.getDynamicProperty('byvc:cfg');
 if(!r&&(create||typeof legacy==='string')){
  // No new ammo identity at an ambiguous/unknown origin: refuse rather than consume twice.
  if(!pos)return;
  const b=blockAt({dim:seat.dimension.id,pos});if(!b?.isAir)return;
  if([...records.values()].some(x=>x.state==='block'&&same(x,{dim:seat.dimension.id,pos})))return;
  let cfg=null;try{cfg=JSON.parse(legacy);}catch{}
  const local=oldMobileLoad(e),old=oldStaticLoad(seat.dimension.id,pos);
  r={id:e.id,type,cfg,load:hasLoad(local)?local:old};
 }
 if(!r)return;
 if(r.state==='mobile'&&r.entity&&r.entity!==e.id)return;
 const loc=assemblyLocation(r,seat,offset,yaw);
 const wasBlock=r.state==='block';
 const load=r.load!==undefined?normalizeLoad(r.load):wasBlock?oldStaticLoad(r.dim,r.pos):oldMobileLoad(e);
 // Commit one persistent copy before removing the old coordinate index. Never add the two copies together.
 const next=store({...r,...loc,type,load,state:'mobile',entity:e.id,seat:seat.id});
 if(wasBlock)forgetIndex(r.dim,r.pos);else if(!r.state&&pos)forgetIndex(seat.dimension.id,pos);
 try{if(id!==next.id)e.setDynamicProperty(ID,next.id);}catch{}
 return next;
}
export function setIdentityCfg(id,cfg){init();const r=records.get(id);if(!r)throw Error('No se encontró la identidad de la recámara.');return store({...r,cfg});}
export function recoverStatic(refresh,onRestore){init();for(const r of records.values())if(r.state==='mobile'){const e=entity(r.entity),seat=entity(r.seat);if(e?.isValid&&seat?.isValid){try{refresh?.(e,seat,r.type);}catch{};continue;}if(r.restoreKnown!==false&&!e?.isValid&&!seat?.isValid){const b=blockAt(r);if(b?.typeId===r.type){const next=staticIdentity(b);if(next?.id===r.id&&next.state==='block')onRestore?.(next);}}}}
export function clearStatic(dim,pos){init();for(const r of records.values())if(r.state==='block'&&same(r,{dim,pos}))remove(r);}
export function blockForIdentity(id){const r=getIdentity(id);if(r?.state!=='block')return;const b=blockAt(r);if(b?.typeId===r.type)return b;}
