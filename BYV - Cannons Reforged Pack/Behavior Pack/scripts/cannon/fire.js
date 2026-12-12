import {world} from "@minecraft/server";
import {getCannonProfile} from "./range.js";
import {getCannonDirection,getProjectileOrigin} from "./projectile_math.js";
import {spawnProjectile} from "./projectiles.js";
function shakeNearby(dimension,origin){try{for(const player of dimension.getPlayers({location:origin,maxDistance:20})){try{player.runCommand("camerashake add @s 0.7 0.25 positional");}catch{}}}catch{}}
export function fireCannon({block,player,assembly}){
 if(!block||block.typeId!=="bvc:steel_sliding_breech"||block.permutation.getState("bvc:loaded")!==true)return {ok:false,reason:"breech-not-loaded"};
 const facing=block.permutation.getState("minecraft:facing_direction"),direction=getCannonDirection(facing);
 const origin=getProjectileOrigin(assembly.muzzlePosition??assembly.lastPartPosition,facing);
 if(!direction||!origin)return {ok:false,reason:"invalid-cannon-facing"};
 const profile=getCannonProfile(assembly.barrels,assembly.chambers);
 const result=spawnProjectile({dimension:block.dimension,origin,direction,range:profile.range,speed:profile.speed,ownerId:player?.id});
 if(!result.ok)return result;
 block.setPermutation(block.permutation.withState("bvc:loaded",false));
 try{world.setDynamicProperty(`bvc:breech:${block.dimension.id}:${block.location.x},${block.location.y},${block.location.z}:loaded`,false);}catch{}
 shakeNearby(block.dimension,origin);
 return {ok:true,range:profile.range,speed:profile.speed};
}
