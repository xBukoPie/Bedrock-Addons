import {getProjectileStep} from "./projectile_math.js";
export const PROJECTILE_TYPE="bvc:cannon_projectile";
export const PROJECTILE_SPEED=1.25;
const PROJECTILE_DAMAGE=6,active=new Map();
function isEntityValid(entity){
 try{const state=entity?.isValid;return typeof state==="function"?state.call(entity):state===true;}catch{return false;}
}
function remove(p){try{p.entity.remove();}catch{}active.delete(p.entityId);}
function impact(dimension,location){try{dimension.spawnParticle("minecraft:basic_smoke_particle",location);}catch{}}
function solid(dimension,location){
 try{const b=dimension.getBlock({x:Math.floor(location.x),y:Math.floor(location.y),z:Math.floor(location.z)});
  return Boolean(b&&![ "minecraft:air","minecraft:cave_air","minecraft:void_air" ].includes(b.typeId));}
 catch{return true;}
}
function hit(p,location){
 let targets=[];try{targets=p.dimension.getEntities({location,maxDistance:.8,excludeTypes:[PROJECTILE_TYPE]});}catch{return false;}
 const target=targets.find(e=>e.id!==p.ownerId&&e.id!==p.entityId&&e.getComponent("minecraft:health"));
 if(!target)return false;try{target.applyDamage(PROJECTILE_DAMAGE);}catch{}return true;
}
export function spawnProjectile({dimension,origin,direction,range,ownerId}){
 if(!dimension||!origin||!direction||!Number.isFinite(range)||range<=0)return {ok:false,reason:"invalid-projectile-data"};
 let entity;try{entity=dimension.spawnEntity(PROJECTILE_TYPE,origin);active.set(entity.id,{entity,entityId:entity.id,dimension,direction:{...direction},remaining:range,ownerId});}
 catch{try{entity?.remove();}catch{}return {ok:false,reason:"projectile-spawn-failed"};}
 return {ok:true,entityId:entity.id};
}
export function tickProjectiles(){
 for(const p of active.values()){
  if(!isEntityValid(p.entity)){remove(p);continue;}
  const step=Math.min(PROJECTILE_SPEED,p.remaining),next=getProjectileStep(p.entity.location,p.direction,step);
  if(!next){remove(p);continue;}
  if(solid(p.dimension,next)||hit(p,next)){impact(p.dimension,next);remove(p);continue;}
  try{p.entity.teleport(next);}catch{remove(p);continue;}
  p.remaining-=step;if(p.remaining<=0)remove(p);
 }
}
