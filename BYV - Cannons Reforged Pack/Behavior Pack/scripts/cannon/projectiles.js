import {getProjectileStep} from "./projectile_math.js";
export const PROJECTILE_TYPE="bvc:cannon_projectile";
export const PROJECTILE_SPEED=1.05;
export const PROJECTILE_GRAVITY=0.035;
export const PROJECTILE_EXPLOSION_RADIUS=3;
const PROJECTILE_DAMAGE=8,active=new Map();
function isEntityValid(entity){try{const state=entity?.isValid;return typeof state==="function"?state.call(entity):state===true;}catch{return false;}}
function remove(p){try{p.entity.remove();}catch{}active.delete(p.entityId);}
function solid(dimension,location){try{const b=dimension.getBlock({x:Math.floor(location.x),y:Math.floor(location.y),z:Math.floor(location.z)});return Boolean(b&&![ "minecraft:air","minecraft:cave_air","minecraft:void_air" ].includes(b.typeId));}catch{return true;}}
function hit(p,location){let targets=[];try{targets=p.dimension.getEntities({location,maxDistance:.9,excludeTypes:[PROJECTILE_TYPE]});}catch{return false;}const target=targets.find(e=>e.id!==p.ownerId&&e.id!==p.entityId&&e.getComponent("minecraft:health"));if(!target)return false;try{target.applyDamage(PROJECTILE_DAMAGE);}catch{}return true;}
function explode(dimension,location){try{dimension.createExplosion(location,PROJECTILE_EXPLOSION_RADIUS,{breaksBlocks:true,causesFire:false});}catch{try{dimension.spawnParticle("minecraft:large_explosion",location);}catch{}}}
export function spawnProjectile({dimension,origin,direction,range,speed=PROJECTILE_SPEED,ownerId}){
 if(!dimension||!origin||!direction||!Number.isFinite(range)||range<=0)return {ok:false,reason:"invalid-projectile-data"};
 const magnitude=Math.hypot(direction.x,direction.y,direction.z);if(!Number.isFinite(magnitude)||magnitude<1e-6)return {ok:false,reason:"invalid-projectile-direction"};
 if(!Number.isFinite(speed)||speed<=0)return {ok:false,reason:"invalid-projectile-speed"};
 const velocity={x:direction.x/magnitude*speed,y:direction.y/magnitude*speed,z:direction.z/magnitude*speed};
 let entity;try{entity=dimension.spawnEntity(PROJECTILE_TYPE,origin);active.set(entity.id,{entity,entityId:entity.id,dimension,velocity,remaining:range,ownerId});}
 catch{try{entity?.remove();}catch{}return {ok:false,reason:"projectile-spawn-failed"};}
 return {ok:true,entityId:entity.id};
}
export function tickProjectiles(){
 for(const p of active.values()){
  if(!isEntityValid(p.entity)){remove(p);continue;}
  p.velocity.y-=PROJECTILE_GRAVITY;
  const speed=Math.hypot(p.velocity.x,p.velocity.y,p.velocity.z);if(!Number.isFinite(speed)||speed<1e-5){explode(p.dimension,p.entity.location);remove(p);continue;}
  const step=Math.min(speed,p.remaining),next=getProjectileStep(p.entity.location,{x:p.velocity.x/speed,y:p.velocity.y/speed,z:p.velocity.z/speed},step);
  if(!next){remove(p);continue;}
  if(solid(p.dimension,next)||hit(p,next)){explode(p.dimension,next);remove(p);continue;}
  try{p.entity.teleport(next);}catch{remove(p);continue;}
  p.remaining-=step;if(p.remaining<=0){explode(p.dimension,next);remove(p);}
 }
}
