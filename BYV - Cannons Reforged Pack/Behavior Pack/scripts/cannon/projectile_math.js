const DIRECTIONS = Object.freeze({
 north:{x:0,y:0,z:-1}, south:{x:0,y:0,z:1}, east:{x:1,y:0,z:0},
 west:{x:-1,y:0,z:0}, up:{x:0,y:1,z:0}, down:{x:0,y:-1,z:0}
});
export function getCannonDirection(facing){const d=DIRECTIONS[facing];return d?{...d}:null;}
export function getProjectileOrigin(partPosition,facing,offset=0.8){
 const d=getCannonDirection(facing);if(!partPosition||!d)return null;
 return {x:partPosition.x+0.5+d.x*offset,y:partPosition.y+0.5+d.y*offset,z:partPosition.z+0.5+d.z*offset};
}
export function getProjectileStep(position,direction,speed=1.25){
 if(!position||!direction||!Number.isFinite(speed)||speed<=0)return null;
 return {x:position.x+direction.x*speed,y:position.y+direction.y*speed,z:position.z+direction.z*speed};
}
