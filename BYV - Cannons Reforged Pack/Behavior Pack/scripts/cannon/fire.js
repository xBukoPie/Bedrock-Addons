import {getRangeForBarrelCount} from "./range.js";
import {getCannonDirection,getProjectileOrigin} from "./projectile_math.js";
import {spawnProjectile} from "./projectiles.js";
export function fireCannon({block,player,assembly}){
 const facing=block.permutation.getState("minecraft:facing_direction"),direction=getCannonDirection(facing);
 const origin=getProjectileOrigin(assembly.muzzlePosition??assembly.lastPartPosition,facing);
 if(!direction||!origin)return {ok:false,reason:"invalid-cannon-facing"};
 const range=getRangeForBarrelCount(assembly.barrels);
 const result=spawnProjectile({dimension:block.dimension,origin,direction,range,ownerId:player.id});
 if(!result.ok)return result;
 block.setPermutation(block.permutation.withState("bvc:loaded",false));
 return {ok:true,range};
}
