import {world,system} from '@minecraft/server';
const dirs=new Set(['north','south','east','west','up','down']);
const last=new Map();
export function visualRecoil(ids,dir){
 if(!Array.isArray(ids)||!dirs.has(dir))return 0;
 let count=0;const now=system.currentTick;
 for(const id of new Set(ids))try{const e=world.getEntity(id);if(!e?.isValid||e.typeId!=='rc_bv:movable_block'||now-(last.get(id)??-1000)<2)continue;
 e.playAnimation(`animation.byvc.recoil.cannon.${dir}`,{controller:'controller.animation.byvc.cannon_recoil',blendOutTime:.05,stopExpression:'query.all_animations_finished'});last.set(id,now);count++;
 }catch{}
 if(last.size>256)for(const [id,t] of last)if(now-t>100)last.delete(id);
 return count;
}

// Feedback only: no change to BYV position, velocity, joints or private data.
const lastShake=new Map();
export function mobileShotFeedback(dim,base,charges=1){
 if(!dim||!base||![base.x,base.y,base.z].every(Number.isFinite))return 0;
 const power=Math.max(1,Math.min(8,Number(charges)||1));
 try{dim.playSound('byvc.cannon_rumble',base,{volume:Math.min(1.3,.55+power*.09),pitch:.65});}catch{}
 const now=system.currentTick;let count=0;
 try{for(const player of dim.getPlayers({location:base,maxDistance:24}))try{
  if(!player.isValid||String(player.getGameMode()).toLowerCase()==='spectator'||now-(lastShake.get(player.id)??-1000)<6)continue;
  const p=player.location,distance=Math.hypot(p.x-base.x,p.y-base.y,p.z-base.z);
  if(distance>=24)continue;
  const intensity=Math.max(.03,(.22+power*.045)*(1-distance/24)).toFixed(2);
  // Stable command; failure or disabled camera shake never affects firing.
  player.runCommand(`camerashake add @s ${intensity} 0.25 positional`);
  lastShake.set(player.id,now);count++;
 }catch{}}catch{}
 if(lastShake.size>128)for(const [id,t] of lastShake)if(now-t>200)lastShake.delete(id);
 return count;
}
