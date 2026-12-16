import { world, system, ItemStack } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";

const NS = "xbukopie:";
const TUBE = `${NS}launch_tube`;
const CONTROL = `${NS}launch_control`;
const ORBS = new Set([`${NS}launch_orb`, `${NS}burst_orb`, `${NS}scatter_orb`]);
const PROJECTILE = `${NS}orb_projectile`;
const BYV_MOVABLE = "rc_bv:movable_block";
const BYV_CHASSIS = "rc_bv:vehicle_chassis";
const MAX_ACTIVE = 32;
const MAX_PROJECTILES_PER_TICK = 8;
const MAX_TUBES = 8;
const MAX_RANGE = 64;
const projectiles = new Map();
const knownTubes = new Map();
const vehicleLayouts = new Map();
const matchedVehicleTubes = new Map();
const lastLaunchByGroup = new Map();
let projectileSerial = 0;

const DEFAULTS = { orb: "auto", group: "all", delay: 0, elevation: 0, ignoreVehicle: true };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const valid = (e) => { try { return !!e && e.isValid; } catch { return false; } };
const vec = (x=0,y=0,z=0) => ({x,y,z});
const add = (a,b) => vec(a.x+b.x,a.y+b.y,a.z+b.z);
const mul = (a,s) => vec(a.x*s,a.y*s,a.z*s);
const len = (a) => Math.hypot(a.x,a.y,a.z);
const norm = (a) => { const n=len(a)||1; return mul(a,1/n); };
const log = (s) => console.warn(`[Launchers] ${s}`);

function getSettings(player) {
  const read=(key,fallback)=>{ try { const v=player.getDynamicProperty(`xbukopie:${key}`); return v===undefined?fallback:v; } catch { return fallback; } };
  return {orb:String(read('setting_orb',DEFAULTS.orb)),group:String(read('setting_group',DEFAULTS.group)),delay:clamp(Number(read('setting_delay',DEFAULTS.delay))||0,0,40),elevation:clamp(Number(read('setting_elevation',DEFAULTS.elevation))||0,-10,20),ignoreVehicle:read('setting_ignore_vehicle',true)!==false};
}
function saveSettings(player,s) {
  for (const [k,v] of Object.entries({setting_orb:s.orb,setting_group:s.group,setting_delay:s.delay,setting_elevation:s.elevation,setting_ignore_vehicle:s.ignoreVehicle})) {
    try { player.setDynamicProperty(`xbukopie:${k}`,v); } catch {}
  }
}
function openSettings(player) {
  const s=getSettings(player);
  new ModalFormData().title('Launchers Settings')
    .dropdown('Orb selection', ['Automatic (use loaded orb)','Launch Orb','Burst Orb','Scatter Orb'], ['auto','launch','burst','scatter'].indexOf(s.orb))
    .dropdown('Launch group', ['All nearby launchers','Nearest launcher'], s.group==='nearest'?1:0)
    .slider('Delay between launches (ticks)',0,40,s.delay,1)
    .slider('Elevation adjustment (degrees)',-10,20,s.elevation,1)
    .toggle('Ignore the launching vehicle briefly',s.ignoreVehicle)
    .show(player).then(r=>{
      if (r.canceled || !r.formValues) return;
      const vals=r.formValues;
      saveSettings(player,{orb:['auto','launch','burst','scatter'][vals[0]]??'auto',group:vals[1]===1?'nearest':'all',delay:Number(vals[2])||0,elevation:Number(vals[3])||0,ignoreVehicle:!!vals[4]});
      try { player.sendMessage('§aLaunchers settings saved.'); } catch {}
    }).catch(e=>log(`Settings form failed: ${e}`));
}

function getBlockFacing(block) {
  try {
    const v=block.permutation.getState('minecraft:cardinal_direction');
    if (v==='north') return vec(0,0,-1);
    if (v==='south') return vec(0,0,1);
    if (v==='east') return vec(1,0,0);
    if (v==='west') return vec(-1,0,0);
  } catch {}
  return vec(0,0,1);
}
function facingName(d) {
  if (Math.abs(d.x)>Math.abs(d.z)) return d.x>0?'east':'west';
  return d.z>0?'south':'north';
}
function recordTube(block) {
  const p=block.location, d=getBlockFacing(block);
  knownTubes.set(`${block.dimension.id}:${p.x},${p.y},${p.z}`,{dimension:block.dimension.id,x:p.x,y:p.y,z:p.z,facing:facingName(d)});
}
function tubeCountFrom(dimension, origin, direction) {
  let count=0;
  const step=norm(direction);
  for(let i=1;i<=MAX_TUBES;i++) {
    const p=add(origin,mul(step,i));
    let b; try { b=dimension.getBlock({x:Math.floor(p.x),y:Math.floor(p.y),z:Math.floor(p.z)}); } catch { break; }
    if(!b || b.typeId!==TUBE) break;
    const f=getBlockFacing(b);
    if(f.x!==step.x || f.z!==step.z) break;
    count++;
  }
  return count;
}
function persistVehicleLayouts() {
  try {
    const data=[...vehicleLayouts.values()].slice(-64);
    world.setDynamicProperty('xbukopie:vehicle_layouts',JSON.stringify(data));
  } catch(e) { log(`Could not persist launcher layout metadata: ${e}`); }
}
function captureLayoutNear(dimension, center) {
  // Capture only the relative layout; the base add-on remains the owner of vehicle assembly and physics.
  let seat;
  for(let x=-12;x<=12 && !seat;x++) for(let y=-8;y<=8 && !seat;y++) for(let z=-12;z<=12 && !seat;z++) {
    let b; try { b=dimension.getBlock({x:Math.floor(center.x)+x,y:Math.floor(center.y)+y,z:Math.floor(center.z)+z}); } catch { continue; }
    if(b && (b.typeId==='rc_bv:controller_seat' || b.typeId==='rc_bv:control_seat')) seat=b;
  }
  if(!seat) return;
  const sp=seat.location, tubes=[];
  for(let x=-12;x<=12;x++) for(let y=-8;y<=8;y++) for(let z=-12;z<=12;z++) {
    let b; try { b=dimension.getBlock({x:sp.x+x,y:sp.y+y,z:sp.z+z}); } catch { continue; }
    if(b?.typeId===TUBE) tubes.push({x,y,z,facing:facingName(getBlockFacing(b))});
  }
  if(!tubes.length) return;
  const key=`${dimension.id}:${sp.x},${sp.y},${sp.z}`;
  vehicleLayouts.set(key,{dimension:dimension.id,seat:{x:sp.x,y:sp.y,z:sp.z},tubes,updated:system.currentTick});
  persistVehicleLayouts();
  log(`Captured ${tubes.length} launcher tube(s) relative to BYV seat at ${sp.x}, ${sp.y}, ${sp.z}`);
}
function readVehicleOffset(entity) {
  const read=(name)=>{ try { const v=entity.getProperty(name); return typeof v==='number'?v:undefined; } catch { return undefined; } };
  const x=read('rc_bv:offset_x'), y=read('rc_bv:offset_y'), z=read('rc_bv:offset_z');
  return x===undefined||y===undefined||z===undefined?undefined:{x,y,z};
}
function inspectMovableBlock(entity) {
  if(entity?.typeId!==BYV_MOVABLE) return;
  let storedId='';
  for(const name of ['rc_bv:block_id','rc_bv:block_type','rc_bv:item_id']) {
    try { const v=entity.getProperty(name); if(typeof v==='string' && v.length) { storedId=v; break; } } catch {}
  }
  let itemId='';
  try { itemId=entity.getComponent('minecraft:item')?.itemStack?.typeId??''; } catch {}
  if(storedId===TUBE || itemId===TUBE || storedId.includes(TUBE) || itemId.includes(TUBE)) {
    const offset=readVehicleOffset(entity);
    matchedVehicleTubes.set(entity.id,{entityId:entity.id,offset,position:entity.location,rotation:entity.getRotation?.()});
    log(`Detected BYV movable launcher tube entity ${entity.id}${offset?' with local offset':''}`);
  }
}

function dispenserFacing(block) {
  try {
    const s=block.permutation.getState('facing_direction');
    const map={0:vec(0,-1,0),1:vec(0,1,0),2:vec(0,0,-1),3:vec(0,0,1),4:vec(-1,0,0),5:vec(1,0,0)};
    if(map[s]) return map[s];
  } catch {}
  try {
    const s=block.permutation.getState('minecraft:cardinal_direction');
    if(s==='north') return vec(0,0,-1); if(s==='south') return vec(0,0,1); if(s==='east') return vec(1,0,0); if(s==='west') return vec(-1,0,0);
  } catch {}
  return vec(0,0,1);
}
function findDispenser(dimension, location) {
  for(let x=-2;x<=2;x++) for(let y=-2;y<=2;y++) for(let z=-2;z<=2;z++) {
    let b; try { b=dimension.getBlock({x:Math.floor(location.x)+x,y:Math.floor(location.y)+y,z:Math.floor(location.z)+z}); } catch { continue; }
    if(b?.typeId==='minecraft:dispenser') return b;
  }
  return undefined;
}
function nearestVehicleEntity(dimension, location) {
  let entities=[];
  try { entities=dimension.getEntities({location,maxDistance:6}); } catch { return undefined; }
  const matched=entities.filter(e=>matchedVehicleTubes.has(e.id)).sort((a,b)=>len(add(a.location,mul(location,-1)))-len(add(b.location,mul(location,-1))));
  return matched[0] ?? entities.find(e=>e.typeId===BYV_MOVABLE || e.typeId===BYV_CHASSIS);
}
function nearbyVehicleTubeCount(dimension, location) {
  try { return dimension.getEntities({location,maxDistance:8}).filter(e=>matchedVehicleTubes.has(e.id)).length; } catch { return 0; }
}
function itemStackOf(itemEntity) {
  try { return itemEntity.getComponent('minecraft:item')?.itemStack; } catch { return undefined; }
}
function nearestPlayer(dimension, location, range=24) {
  try { return dimension.getPlayers({location,maxDistance:range}).sort((a,b)=>len(add(a.location,mul(location,-1)))-len(add(b.location,mul(location,-1))))[0]; } catch { return undefined; }
}
function snapHorizontal(v) {
  if(Math.abs(v.x)>Math.abs(v.z)) return vec(Math.sign(v.x)||1,0,0);
  return vec(0,0,Math.sign(v.z)||1);
}
function applyElevation(direction,degrees) {
  const h=snapHorizontal(direction), a=degrees*Math.PI/180;
  return norm(vec(h.x*Math.cos(a),Math.sin(a),h.z*Math.cos(a)));
}
function chooseOrb(typeId,settings) {
  if(settings.orb==='launch') return `${NS}launch_orb`;
  if(settings.orb==='burst') return `${NS}burst_orb`;
  if(settings.orb==='scatter') return `${NS}scatter_orb`;
  return typeId;
}
function launchFromItem(itemEntity) {
  if(!valid(itemEntity)) return;
  const stack=itemStackOf(itemEntity);
  if(!stack || !ORBS.has(stack.typeId)) return;
  const dim=itemEntity.dimension, pos=itemEntity.location;
  const dispenser=findDispenser(dim,pos);
  const vehicle=dispenser?undefined:nearestVehicleEntity(dim,pos);
  const velocity=itemEntity.getVelocity?.() ?? vec(0,0,0);
  // A dropped orb is accepted only beside a dispenser or when it is moving with a BYV vehicle.
  if(!dispenser && (!vehicle || len(velocity)<0.12)) return;
  const player=nearestPlayer(dim,pos);
  const settings=player?getSettings(player):{...DEFAULTS};
  const selected=chooseOrb(stack.typeId,settings);
  let direction, origin, tubes=0, vehicleId;
  if(dispenser) {
    direction=dispenserFacing(dispenser);
    origin=add(vec(dispenser.location.x+0.5,dispenser.location.y+0.5,dispenser.location.z+0.5),mul(direction,0.72));
    tubes=tubeCountFrom(dim,origin,direction);
  } else {
    direction=len(velocity)>0.12?norm(velocity):vec(0,0,1);
    direction=snapHorizontal(direction);
    origin=vec(pos.x,pos.y,pos.z);
    vehicleId=vehicle?.id;
    // Vehicle-side custom blocks are read-only. If the custom block entity is nearby, use its transform as a better origin.
    if(vehicle?.typeId===BYV_MOVABLE) {
      // The movable-block entity already carries a world transform. Never write to BYV physics or transform state.
      origin=vec(vehicle.location.x,vehicle.location.y,vehicle.location.z);
      tubes=nearbyVehicleTubeCount(dim,pos);
      try { const rot=vehicle.getRotation(); const yaw=rot.y*Math.PI/180; direction=vec(-Math.sin(yaw),0,Math.cos(yaw)); } catch {}
    }
  }
  direction=applyElevation(direction,settings.elevation);
  const groupKey=dispenser?`${dim.id}:${dispenser.location.x},${dispenser.location.y},${dispenser.location.z}`:(vehicleId??`${dim.id}:vehicle`);
  const now=system.currentTick;
  const last=lastLaunchByGroup.get(groupKey)??-999;
  if(now-last<settings.delay) return;
  lastLaunchByGroup.set(groupKey,now);
  try { itemEntity.remove(); } catch { return; }
  const speed=Math.min(2.5,0.75+tubes*0.22);
  const range=Math.min(MAX_RANGE,24+tubes*5);
  if(selected===`${NS}scatter_orb`) {
    const dirs=[-12,-6,0,6,12].map(deg=>{
      const a=deg*Math.PI/180;
      return norm(vec(direction.x*Math.cos(a)-direction.z*Math.sin(a),direction.y,direction.x*Math.sin(a)+direction.z*Math.cos(a)));
    });
    for(const d of dirs) spawnProjectile(dim,origin,mul(d,speed),range,'scatter',vehicleId,settings.ignoreVehicle);
  } else {
    const kind=selected===`${NS}burst_orb`?'burst':'launch';
    spawnProjectile(dim,origin,mul(direction,speed),range,kind,vehicleId,settings.ignoreVehicle);
  }
  if(player) { try { player.playSound('random.fizz',{location:origin,volume:0.45,pitch:1.25}); } catch {} }
}
function spawnProjectile(dimension,origin,velocity,range,kind,vehicleId,ignoreVehicle) {
  if(projectiles.size>=MAX_ACTIVE) return;
  let entity; try { entity=dimension.spawnEntity(PROJECTILE,origin); } catch(e) { log(`Could not spawn orb projectile: ${e}`); return; }
  const id=++projectileSerial;
  projectiles.set(id,{entity,dimension,position:vec(origin.x,origin.y,origin.z),velocity:vec(velocity.x,velocity.y,velocity.z),remaining:range,kind,vehicleId,ignoreVehicle,age:0});
}
function impact(p,position) {
  const e=p.entity, d=p.dimension;
  try {
    if(p.kind==='burst') {
      d.spawnParticle('minecraft:large_explosion',position);
      d.spawnParticle('minecraft:basic_flame_particle',position);
      d.playSound('random.explode',position,{volume:0.55,pitch:1.35});
    } else if(p.kind==='scatter') {
      d.spawnParticle('minecraft:basic_crit_particle',position);
      d.playSound('random.pop',position,{volume:0.4,pitch:1.7});
    } else {
      d.spawnParticle('minecraft:critical_hit_emitter',position);
      d.playSound('random.orb',position,{volume:0.4,pitch:1.2});
    }
  } catch {}
  try { if(valid(e)) e.remove(); } catch {}
}
function tickProjectiles() {
  let processed=0;
  for(const [id,p] of projectiles) {
    if(!valid(p.entity)) { projectiles.delete(id); continue; }
    if(processed++>=MAX_PROJECTILES_PER_TICK) continue;
    p.age++;
    p.velocity.y-=0.015;
    const step=p.velocity;
    const distance=len(step);
    const next=add(p.position,step);
    let hitBlock;
    try { hitBlock=p.dimension.getBlockFromRay(p.position,norm(step),{maxDistance:distance,includeLiquidBlocks:false,includePassableBlocks:false}); } catch {}
    if(hitBlock?.block) { impact(p,hitBlock.block.center()); projectiles.delete(id); continue; }
    // Do not damage entities or terrain. Nearby entity contact only produces a harmless visual impact.
    if(p.age>2) {
      let nearby=[]; try { nearby=p.dimension.getEntities({location:next,maxDistance:0.45}); } catch {}
      const hit=nearby.find(e=>e.id!==p.entity.id && e.typeId!== 'minecraft:item' && e.typeId!== 'minecraft:player' && e.typeId!==BYV_MOVABLE && e.typeId!==BYV_CHASSIS);
      if(hit) { impact(p,next); projectiles.delete(id); continue; }
    }
    p.position=next;
    p.remaining-=distance;
    try { p.entity.teleport(next); } catch { projectiles.delete(id); continue; }
    if(p.age%2===0) { try { p.dimension.spawnParticle('minecraft:basic_smoke_particle',next); } catch {} }
    if(p.remaining<=0 || p.age>100) { impact(p,next); projectiles.delete(id); }
  }
}

world.afterEvents.itemUse.subscribe(({source,itemStack})=>{
  if(source?.typeId!=='minecraft:player' || itemStack?.typeId!==CONTROL) return;
  openSettings(source);
});
world.afterEvents.playerPlaceBlock.subscribe(({block})=>{
  if(block?.typeId===TUBE) { recordTube(block); log(`Tube placed at ${block.location.x}, ${block.location.y}, ${block.location.z}`); captureLayoutNear(block.dimension,block.location); }
  if(block?.typeId==='rc_bv:controller_seat' || block?.typeId==='rc_bv:control_seat') captureLayoutNear(block.dimension,block.location);
});
world.afterEvents.playerBreakBlock.subscribe(({block,brokenBlockPermutation})=>{
  if(brokenBlockPermutation?.type?.id===TUBE || block?.typeId===TUBE) {
    const p=block.location; knownTubes.delete(`${block.dimension.id}:${p.x},${p.y},${p.z}`);
  }
});
world.afterEvents.entitySpawn.subscribe(({entity})=>{
  if(entity?.typeId===BYV_MOVABLE) { system.runTimeout(()=>inspectMovableBlock(entity),1); return; }
  if(entity?.typeId!=='minecraft:item') return;
  system.runTimeout(()=>launchFromItem(entity),1);
});
system.runInterval(tickProjectiles,1);

// Rebuild the local tube index after a script reload. This index is advisory only; world blocks remain authoritative.
world.afterEvents.worldLoad.subscribe(()=>{
  for(const player of world.getAllPlayers()) {
    try { player.sendMessage('§7[Launchers] Systems loaded. Vehicle integration is best-effort until verified in-world.'); } catch {}
  }
});
log('Full implementation initialized. No BYV physics or terrain blocks are modified.');
