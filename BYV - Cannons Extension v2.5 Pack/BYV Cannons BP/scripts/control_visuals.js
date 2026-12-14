// Visual passengers use the exact same native chassis translation as the original blocks.
// Do not teleport independent replicas after the vehicle moves. No BYV data or model override.
import {world,system} from '@minecraft/server';
const TYPES={'byvc:black_button':'byvc:mobile_black_button','byvc:black_lever':'byvc:mobile_black_lever'};
const PROPS=['block_tilt','block_yaw','joint','jpiv','leg_fast','offset_x','offset_y','offset_z','pitch','piv_x','piv_y','piv_z','roll','rot_y','spin'];
const OWNER='byvc:visual_owner',MAX=64,TTL=100;
const valid=e=>!!e?.isValid;
const get=id=>{try{return world.getEntity(id)}catch{}};
const mount=e=>{try{return e.getComponent('minecraft:riding')?.entityRidingOn}catch{}};
const rideable=e=>{try{return e.getComponent('minecraft:rideable')}catch{}};
export function createControlVisuals(h){
 const active=new Map();
 function parent(e,seat,type){
  if(!valid(e)||!valid(seat)||!TYPES[type]||h.item(e)!==type||h.prop(e,'model')!==0||!h.partPose(seat,e))return;
  const c=mount(e);if(c?.typeId!=='rc_bv:vehicle_chassis'||mount(c)?.id!==seat.id)return;
  return c;
 }
 function hide(e,on){e.playAnimation('animation.byvc.mobile_control.'+(on?'hide':'show'),{controller:'controller.animation.byvc.mobile_control_item',stopExpression:on?'0':'query.all_animations_finished',blendOutTime:0});}
 function drop(id,r){try{if(valid(r.visual))r.visual.remove();}catch{}try{const e=get(id);if(valid(e)&&r.hidden)hide(e,false);}catch{}active.delete(id);}
 function sync(e,seat,type,on){
  if(!parent(e,seat,type))return false;
  let r=active.get(e.id);if(!r){if(active.size>=MAX)return false;r={type,seat:seat.id,lastSeen:system.currentTick,on,props:{},hidden:false};active.set(e.id,r);}
  r.lastSeen=system.currentTick;r.on=!!on;r.seat=seat.id;return update(e,r);
 }
 function update(e,r){
  const seat=get(r.seat),c=parent(e,seat,r.type);if(!c){drop(e.id,r);return false;}
  try{
   if(!valid(r.visual)){
    const rr=rideable(c);if(!rr)throw Error('No chassis rideable');
    // Recover a previously mounted replica after a script reload; never keep two.
    const old=rr.getRiders().filter(v=>v.typeId===TYPES[r.type]&&v.getDynamicProperty(OWNER)===e.id);
    let v=old.shift();for(const extra of old)extra.remove();
    if(!valid(v)){v=e.dimension.spawnEntity(TYPES[r.type],e.location);r.visual=v;v.setDynamicProperty(OWNER,e.id);v.setRotation({x:0,y:0});if(rr.addRider(v)!==true)throw Error('Chassis full');}
    r.visual=v;r.props={};r.hidden=false;
   }
   const v=r.visual;
   if(mount(v)?.id!==c.id){drop(e.id,r);return false;}
   // Both entities are riders of the same chassis, in its identical zero-offset seats.
   // Copy only the block-local visual pose and action state; never teleport the rider.
   for(const k of PROPS){const value=e.getProperty('rc_bv:'+k);if(value!==undefined&&r.props[k]!==value){v.setProperty('byvc:'+k,value);r.props[k]=value;}}
   if(r.props.active!==r.on){v.setProperty('byvc:active',r.on);r.props.active=r.on;}
   if(!r.hidden||system.currentTick-r.hideAt>=40){hide(e,true);r.hidden=true;r.hideAt=system.currentTick;}
   return true;
  }catch{drop(e.id,r);return false;}
 }
 function tick(){for(const [id,r] of active){const e=get(id);if(!valid(e)||system.currentTick-r.lastSeen>TTL){drop(id,r);continue;}update(e,r);}
  if(system.currentTick%40===0)for(const p of world.getAllPlayers())for(const type of Object.values(TYPES))try{for(const v of p.dimension.getEntities({type,location:p.location,maxDistance:48})){const owner=v.getDynamicProperty(OWNER);if(active.get(owner)?.visual?.id!==v.id){v.remove();const e=get(owner);if(valid(e)&&!active.has(owner))try{hide(e,false)}catch{}}}}catch{}
 }
 return {sync,tick};
}
