// Hydrogen Bomb terrain and visual effects adapted from BoG Remake 1.3.5 (Abbadon).
import {system,world,BlockVolume,EntityDamageCause} from '@minecraft/server';
import {chunkBoundsFromBlock,loadTickingAreaWithRetry} from './volumeCode.js';
import {ChunkFiller,surfaceBandY} from './chunkFillerClass.js';
const wait=()=>new Promise(resolve=>system.runTimeout(resolve,1));
const SIZE=352, INNER=208, CRATER=70, DEPTH=70;
// Temporary in-game radiation: direct health damage only, no potion effects.
// Each zone expires automatically, independent of the crater generator.
const RADIATION_RADIUS = 30;
const RADIATION_TICKS = 200;
const RADIATION_INTERVAL = 40;
const RADIATION_DAMAGE = 2;
function startRadiation(dimension, location) {
    const center = {...location};
    const end = system.currentTick + RADIATION_TICKS;
    const run = system.runInterval(() => {
        const now = system.currentTick;
        if (now > end) { system.clearRun(run); return; }
        try {
            for (const player of dimension.getPlayers({location:center,maxDistance:RADIATION_RADIUS})) {
                try {
                    if (!player.isValid) continue;
                    const mode = String(player.getGameMode()).toLowerCase();
                    if (mode === "creative" || mode === "spectator") continue;
                    player.applyDamage(RADIATION_DAMAGE,{cause:EntityDamageCause.magic});
                } catch {}
            }
        } catch {}
        if (now >= end) system.clearRun(run);
    }, RADIATION_INTERVAL);
}


// Same parabolic crater profile as BoG's createCrater, clipped to each loaded chunk.
export function* craterChunk(dim,at,bounds){
 const range=dim.heightRange,r=CRATER,rise=Math.max(20,Math.ceil(r*1.5));
 for(let x=bounds.from.x;x<=bounds.to.x;x++)for(let z=bounds.from.z;z<=bounds.to.z;z++){
  if(!world.gameRules.tntExplodes)return;
  const d2=(x-at.x)**2+(z-at.z)**2;if(d2>r*r)continue;
  const t=1-d2/(r*r),lo=Math.max(range.min,at.y-Math.floor(DEPTH*t)),hi=Math.min(range.max-1,at.y+Math.max(2,Math.floor(rise*t)));
  if(lo<=hi)dim.fillBlocks(new BlockVolume({x,y:lo,z},{x,y:hi,z}),'minecraft:air',{blockFilter:{excludeTypes:['minecraft:bedrock','minecraft:air']}});
  yield;
 }
}
export function planChunks(at){
 const chunks=[];
 for(let x=at.x-SIZE;x<=at.x+SIZE;x+=16)for(let z=at.z-SIZE;z<=at.z+SIZE;z+=16)chunks.push({x,z});
 chunks.sort((a,b)=>Math.hypot(a.x-at.x,a.z-at.z)-Math.hypot(b.x-at.x,b.z-at.z));
 return chunks;
}
// One cooperative generator for all crater and terrain operations. The engine
// gives this single job its adaptive time slice; each step belongs to just one
// region, alternating between active generators instead of multiplying jobs.
const work=[];let draining=false;
function sharedWork(gen){
 return new Promise((resolve,reject)=>{
  work.push({gen,resolve,reject});
  if(!draining){draining=true;try{system.runJob(drainWork());}catch(e){draining=false;for(const w of work.splice(0))w.reject(e);}}
 });
}
function* drainWork(){
 try{while(work.length){
  const w=work.shift();try{const r=w.gen.next();if(r.done)w.resolve(r.value);else work.push(w);}catch(e){w.reject(e);}
  yield;
 }}finally{draining=false;}
}
// Bound temporary chunk loads globally and serialize conflicting writes to the
// same chunk. Each explosion requests its next chunk only when the last ends.
const MAX_REGIONS=2, requests=[],locks=new Set(),lastRequest=new Map();
const activeBlasts=new Set();let activeRegions=0,serial=0,merged=0,completed=0;
export function nuclearStatus(){return {active:activeBlasts.size,regions:activeRegions,waiting:requests.length,merged,completed};}
function scheduleChunk(dim,at,c,jobId,index){
 const range=dim.heightRange,bounds=chunkBoundsFromBlock(c.x,c.z,range.min,range.max-1);
 const key=dim.id+'|'+bounds.from.x+'|'+bounds.from.z;
 const phase=Math.max(Math.abs(c.x-at.x),Math.abs(c.z-at.z))>INNER?1:2;
 // Only merge identical queued terrain operations. A different crater center,
 // vertical band or phase can require additional changes and must not be lost.
 const dx=Math.max(bounds.from.x-at.x,0,at.x-bounds.to.x),dz=Math.max(bounds.from.z-at.z,0,at.z-bounds.to.z);
 const noCrater=dx*dx+dz*dz>CRATER*CRATER;
 const signature=phase===2&&noCrater?'inner:'+at.y:`${phase}:${at.x}:${at.y}:${at.z}`;
 const last=lastRequest.get(key);
 if(last&&last.signature===signature){merged++;return last.promise;}
 let resolve,reject;const promise=new Promise((ok,fail)=>{resolve=ok;reject=fail;});
 const task={dim,at,bounds,key,phase,signature,promise,resolve,reject,name:`BYVB_NK_${jobId}_${index}`};
 requests.push(task);lastRequest.set(key,task);pump();return promise;
}
function pump(){
 while(activeRegions<MAX_REGIONS){
  const i=requests.findIndex(t=>!locks.has(t.key));if(i<0)return;
  const t=requests.splice(i,1)[0];locks.add(t.key);activeRegions++;
  void (async()=>{try{await processChunk(t);t.resolve();}catch(e){t.reject(e);}finally{
   locks.delete(t.key);activeRegions--;if(lastRequest.get(t.key)===t)lastRequest.delete(t.key);pump();
  }})();
 }
}
async function processChunk({dim,at,bounds,name,phase}){
 if(!world.gameRules.tntExplodes)return;
 let area;
 try{
  area=await loadTickingAreaWithRetry(dim,name,{x:bounds.from.x+8,y:at.y,z:bounds.from.z+8},bounds,3,10);
  if(!area)throw Error('No se pudo cargar chunk');
  for(let t=0;!area.isFullyLoaded&&t<200;t++)await wait();
  if(!area.isFullyLoaded)throw Error('Carga de chunk agotada');
  if(!world.gameRules.tntExplodes)return;
  await sharedWork(craterChunk(dim,at,bounds));
  if(!world.gameRules.tntExplodes)return;
  const band=phase===1?surfaceBandY(dim,bounds.from.x+8,bounds.from.z+8):{};
  await sharedWork(new ChunkFiller().request(area,{location:at},name,phase,band.minY,band.maxY));
 }finally{if(area)try{world.tickingAreaManager.removeTickingArea(name);}catch(e){console.warn('[BYVB] Cleanup: '+e);}}
}
export async function detonateNuclear(dim,location){
 if(!world.gameRules.tntExplodes)return;
 const at={x:Math.floor(location.x),y:Math.floor(location.y),z:Math.floor(location.z)};
 const jobId=system.currentTick+'_'+(++serial)+'_'+Math.random().toString(36).slice(2,8);
 activeBlasts.add(jobId);
 try{
  // Effects start for EVERY impact, before waiting for a region slot.
  try{dim.spawnParticle('byvb:nukepart2',{x:at.x,y:at.y-20,z:at.z});}catch(e){console.warn('[BYVB] Nuclear particles: '+e);}
  try{dim.playSound('byvb.nukesound',at,{volume:4,pitch:.8});}catch(e){console.warn('[BYVB] Nuclear sound: '+e);}
  try{for(const p of dim.getPlayers({location:at,minDistance:1,maxDistance:30}))try{const mode=String(p.getGameMode()).toLowerCase();if(mode!=='creative'&&mode!=='spectator')p.applyDamage(4,{cause:EntityDamageCause.magic});}catch{}}catch(e){console.warn('[BYVB] Nuclear players: '+e);}
  startRadiation(dim,at);
  const chunks=planChunks(at);let done=0,failed=0;
  for(let i=0;i<chunks.length;i++){
   if(!world.gameRules.tntExplodes)break;
   try{await scheduleChunk(dim,at,chunks[i],jobId,i);done++;}catch(e){failed++;console.warn('[BYVB] Nuclear chunk '+jobId+'_'+i+': '+e);}
  }
  console.warn(`[BYVB] Nuclear finalizada: ${done}/${chunks.length} chunks; ${failed} errores.`);
 }finally{activeBlasts.delete(jobId);completed++;}
}
