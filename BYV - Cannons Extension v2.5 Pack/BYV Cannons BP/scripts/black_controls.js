// BYVC-only physical wireless controls. No native BYV signal or redstone output.
import {world,system} from '@minecraft/server';
import * as ui from '@minecraft/server-ui';
import {createControlVisuals} from './control_visuals.js';
const {ActionFormData}=ui;
export const isBlackControl=id=>id==='byvc:black_button'||id==='byvc:black_lever';
const BUTTON='byvc:black_button',LEVER='byvc:black_lever',WRENCH='rc_bv:wrench';
const PREFIX='byvc:black_control:',ENTITY_KEY='byvc:black_control_id',STATE='byvc:active',MAX=16;
const KEY_OPTIONS=[
 {id:'forward',label:'⇧ W · Avanzar'},
 {id:'back',label:'⇩ S · Retroceder'},
 {id:'left',label:'⇦ A · Izquierda'},
 {id:'right',label:'⇨ D · Derecha'},
 {id:'jump',label:'⇡ Espacio · Saltar'}
];
const center=p=>({x:p.x+.5,y:p.y+.5,z:p.z+.5});
const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const norm=v=>Math.hypot(v.x,v.y,v.z);
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const same=(a,b)=>a?.dim===b?.dim&&a?.pos?.x===b?.pos?.x&&a?.pos?.y===b?.pos?.y&&a?.pos?.z===b?.pos?.z;
const valid=e=>!!e?.isValid;
const label=r=>r.type===LEVER?'Palanca negra':'Botón negro';
const validKey=id=>KEY_OPTIONS.some(k=>k.id===id);
const keyLabel=id=>KEY_OPTIONS.find(k=>k.id===id)?.label??'Sin acción';
export function cleanControl(r){
 const links=[...new Set((Array.isArray(r.links)?r.links:[]).filter(x=>typeof x==='string'&&x.length>0&&x.length<=128))].slice(0,MAX);
 const buttonKey=validKey(r.buttonKey)?r.buttonKey:(r.buttonKey===undefined&&r.action==='fire'?'jump':null);
 return {...r,buttonKey,active:r.type===LEVER&&r.active===true,links};
}
export function nextActivation(r){const c=cleanControl(r);return {active:c.type===LEVER?!c.active:false,dispatch:(c.type===BUTTON||!c.active)&&!!c.buttonKey};}
export function createBlackControls(h){
 const records=new Map(),pick=new Map(),debounce=new Map(),pulsing=new Map();let loaded=false;
 const visuals=createControlVisuals(h);
 const entity=id=>{try{return id?world.getEntity(id):undefined;}catch{}};
 const block=r=>{try{return world.getDimension(r.dim).getBlock(r.pos);}catch{}};
 const tell=(p,msg)=>{try{p.sendMessage('§7[BYVC] §r'+msg);}catch{}};
 const hud=(p,msg)=>{try{p.onScreenDisplay.setActionBar(msg);}catch{}};
 function init(){if(loaded)return;loaded=true;for(const k of world.getDynamicPropertyIds())if(k.startsWith(PREFIX))try{const r=JSON.parse(world.getDynamicProperty(k));if(r?.id&&isBlackControl(r.type)&&r.pos&&['block','mobile'].includes(r.state))records.set(r.id,cleanControl(r));}catch{}}
 function store(r){const n=cleanControl(r);if(JSON.stringify(records.get(n.id))===JSON.stringify(n))return records.get(n.id);world.setDynamicProperty(PREFIX+n.id,JSON.stringify(n));records.set(n.id,n);return n;}
 function remove(r){world.setDynamicProperty(PREFIX+r.id,undefined);records.delete(r.id);}
 function fresh(loc){let id;do{id='b'+Date.now().toString(36)+Math.random().toString(36).slice(2,12);}while(records.has(id));return store({id,...loc,buttonKey:null,links:[],active:false});}
 function recordBlock(b,create=false){init();if(!isBlackControl(b?.typeId))return;const loc={dim:b.dimension.id,pos:{...b.location},type:b.typeId};const found=[...records.values()].filter(r=>r.type===loc.type&&same(r,loc)&&(r.state==='block'||(r.restoreKnown!==false&&!valid(entity(r.entity))&&!valid(entity(r.seat)))));if(found.length!==1){if(!found.length&&create)return fresh({...loc,state:'block'});return;}const r=found[0];return r.state==='block'?r:store({...r,state:'block',entity:undefined,seat:undefined,restOffset:undefined,restoreKnown:undefined});}
 function recordMobile(seat,e,type,create=false){init();if(!valid(e)||!valid(seat)||!isBlackControl(type))return;
  const yaw=h.prop(seat,'rot_y'),offset=h.stableAssemblyOffset(seat,e,h.cell,h.poseProp??h.prop),pos=offset?h.restorationPosition(seat.location,offset,yaw):undefined;
  let id;try{id=e.getDynamicProperty(ENTITY_KEY);}catch{}let r=records.get(id);if(r&&(r.state!=='mobile'||r.entity!==e.id||r.type!==type))r=undefined;
  if(!r){const existing=[...records.values()].filter(a=>a.state==='mobile'&&a.entity===e.id&&a.seat===seat.id&&a.type===type);if(existing.length===1)r=existing[0];else if(existing.length>1)return;}
  if(!r&&pos){const loc={dim:seat.dimension.id,pos};const found=[...records.values()].filter(a=>a.state==='block'&&a.type===type&&same(a,loc)&&block(a)?.isAir);if(found.length===1)r=found[0];else if(found.length>1)return;}
  if(!r){if(!create)return;r=fresh({...h.assemblyLocation(undefined,seat,offset,yaw),type,state:'mobile',entity:e.id,seat:seat.id});}
  r=store({...r,...h.assemblyLocation(r,seat,offset,yaw),type,state:'mobile',entity:e.id,seat:seat.id});if(id!==r.id)e.setDynamicProperty(ENTITY_KEY,r.id);return r;
 }
 function current(r){if(!r)return;const b=block(r);if(r.state==='block'&&b?.typeId===r.type)return {record:r,b,at:center(b.location),dim:b.dimension.id};if(r.state==='mobile'){const e=entity(r.entity),seat=entity(r.seat);if(valid(e)&&valid(seat)&&h.item(e)===r.type){const pose=h.partPose(seat,e);if(pose)return {record:r,e,seat,at:pose.center,dim:seat.dimension.id};}else if(r.restoreKnown!==false&&!valid(e)&&!valid(seat)&&b?.typeId===r.type){const next=recordBlock(b);if(next?.id===r.id)return {record:next,b,at:center(b.location),dim:b.dimension.id};}}}
 function visual(b,on){try{if(isBlackControl(b?.typeId)&&b.permutation.getState(STATE)!==on)b.setPermutation(b.permutation.withState(STATE,on));}catch{}}
 function find(p,b,target,allowRay=true){
  if(isBlackControl(b?.typeId))return {type:b.typeId,dim:b.dimension.id,pos:{...b.location},at:center(b.location)};
  if(target&&!target.typeId?.startsWith('rc_bv:'))return;
  if(target&&target.typeId==='rc_bv:movable_block'&&!isBlackControl(h.item(target)))return;
  if(b&&h.isBreech(b.typeId))return;
  const eye=p.getHeadLocation(),view=p.getViewDirection(),limit=b?Math.min(6.5,norm(sub(center(b.location),eye))+.2):6.5;
  let best,score=Infinity;for(const seat of h.nearby(p,18)){const v=h.readVehicle(seat);for(const c of v.controls??[]){const pose=h.partPose(seat,c.e);if(!pose)continue;const at=pose.center,rel=sub(at,eye),dist=norm(rel);if(dist>7)continue;
   const out={type:c.id,dim:seat.dimension.id,seatId:seat.id,entityId:c.e.id,at};if(target?.id===c.e.id)return out;if(!allowRay)continue;
   const along=dot(rel,view),off=norm({x:rel.x-along*view.x,y:rel.y-along*view.y,z:rel.z-along*view.z});if(along<0||along>limit||off>.48)continue;if(along<score){best=out;score=along;}
  }}return best;
 }
 function resolve(c,create){if(!c)return;if(c.pos){const b=block(c);if(b?.typeId===c.type)return recordBlock(b,create);}else{const e=entity(c.entityId),seat=entity(c.seatId);if(valid(e)&&valid(seat)&&h.item(e)===c.type)return recordMobile(seat,e,c.type,create);}}
 function local(p,r,range=8){const c=current(r);return c&&c.dim===p.dimension.id&&norm(sub(c.at,p.getHeadLocation()))<=range?c:undefined;}
 function pulse(p,c){if(!valid(p)||p.isSneaking||h.openMenus.has(p.id)||pick.has(p.id))return;const r=resolve(c,true),here=local(p,r);if(!here)return;const next=nextActivation(r);const n=store({...r,active:next.active});
  if(r.type===BUTTON){const until=system.currentTick+20;pulsing.set(r.id,until);system.runTimeout(()=>{if(pulsing.get(r.id)!==until)return;pulsing.delete(r.id);const a=current(records.get(r.id));if(a?.b)visual(a.b,false);else if(a?.e)visuals.sync(a.e,a.seat,r.type,false);},20);}
  if(here.b)visual(here.b,r.type===BUTTON||next.active);else if(here.e)visuals.sync(here.e,here.seat,r.type,r.type===BUTTON||next.active);
  try{p.playSound('random.click',{volume:.7,pitch:r.type===LEVER?(next.active?1.1:.8):1.3});}catch{}
  if(next.dispatch&&n.links.length&&n.buttonKey){h.dispatch(p,n.links,n.buttonKey,here.at);}
  else hud(p,n.buttonKey?`§e§l${keyLabel(n.buttonKey)}§r\n§7${r.type===LEVER?(next.active?'Activada':'Desactivada'):'Pulsado'} · ${n.links.length} vínculo(s)`:'§7Este control no tiene botón: tócalo con la llave inglesa para asignar uno');
 }
 async function menu(p,c){if(!valid(p)||h.openMenus.has(p.id))return;const r=resolve(c,true);if(!local(p,r))return;h.openMenus.add(p.id);let snapshot=r;
  const check=()=>{const now=records.get(r.id);if(!valid(p)||!local(p,now)||JSON.stringify([now.buttonKey,now.links,now.active])!==JSON.stringify([snapshot.buttonKey,snapshot.links,snapshot.active]))throw Error('El control se movió o cambió. Vuelve a abrirlo.');return now;};
  const save=patch=>{const now=check();snapshot=store({...now,...patch});};
  const choose=async(title,body,buttons)=>{check();const f=new ActionFormData().title(title).body(body);for(const s of buttons)f.button(s);const a=await f.show(p);check();return a.canceled?-1:a.selection;};
  // Same single-page layout as BYV, without the original color/channel system.
  if(ui.CustomForm&&ui.ObservableBoolean&&ui.ObservableString){
   try{
    const form=new ui.CustomForm(p,new ui.ObservableString(label(r)));
    const visible={visible:new ui.ObservableBoolean(true)},status=new ui.ObservableString(''),connections=new ui.ObservableString(''),notice=new ui.ObservableString('');
    const opts=[null,...KEY_OPTIONS.map(k=>k.id)],disabled=opts.map(()=>new ui.ObservableBoolean(false));
    const refresh=()=>{const now=check();status.setData(now.buttonKey?'§e§l'+keyLabel(now.buttonKey):'§8Ninguno todavía, elige uno abajo');connections.setData(`§7Conexiones: §f${now.links.length}/${MAX}`);opts.forEach((key,i)=>disabled[i].setData(key===now.buttonKey));};
    const assign=key=>{try{save({buttonKey:key});refresh();notice.setData('§aGuardado');}catch(e){notice.setData('§c'+String(e));}};
    let manage=false;
    form.spacer(visible);form.label(r.type===LEVER?'§7Parte del vehículo. Al encenderla, envía una pulsación a los cañones vinculados.':'§7Parte del vehículo. Tócala para pulsar el botón asignado durante un segundo.',visible);form.spacer(visible);form.divider(visible);form.header('Botón',visible);form.spacer(visible);form.label(status,visible);form.spacer(visible);
    opts.forEach((key,i)=>form.button(key?keyLabel(key):'Ninguno',()=>assign(key),{visible:visible.visible,disabled:disabled[i]}));
    form.spacer(visible);form.divider(visible);form.header('Conexiones',visible);form.label(connections,visible);
    form.button('Vincular cañones',()=>{try{check();pick.set(p.id,{id:r.id,expires:system.currentTick+1200,dim:p.dimension.id});form.close();tell(p,'§aToca las recámaras con la llave inglesa. Toca el control original para terminar.');}catch(e){notice.setData('§c'+String(e));}},visible);
    form.button('Administrar conexiones',()=>{manage=true;form.close();},visible);
    form.label(notice,visible);form.spacer(visible);form.divider(visible);form.button('Cerrar',()=>form.close(),visible);refresh();
    const response=await form.show();
    if(response?.canceled&&String(response.cancelationReason)==='UserBusy')throw Error('Interfaz ocupada');
    if(manage){const now=check();const i=await choose('Conexiones','Selecciona un cañón para quitar su vínculo.',[...now.links.map((id,j)=>`Cañón ${j+1} · ${id.slice(-6)}`),'Atrás']);if(i>=0&&i<now.links.length&&await choose('Eliminar conexión',`Cañón ${i+1}`,['Eliminar','Cancelar'])===0)save({links:now.links.filter((_,j)=>j!==i)});}
    h.openMenus.delete(p.id);return;
   }catch(e){if(!valid(p)||!local(p,records.get(r.id))){h.openMenus.delete(p.id);return;}}
  }
  try{for(let i=0;i<35;i++){const now=check(),page=await choose(label(now),`Botón asignado: ${keyLabel(now.buttonKey)}\nConexiones: ${now.links.length}/${MAX}\n${now.type===LEVER?(now.active?'Estado: ON':'Estado: OFF'):'Una señal por pulsación'}`,['Asignar botón','Vincular cañones','Administrar conexiones','Cerrar']);if(page<0||page===3)return;
   if(page===0){const a=await choose('Asignar botón','El control emitirá solo esta tecla. Los cañones vinculados dispararán únicamente si su recámara tiene esa misma tecla asignada a “Disparar”.',[...KEY_OPTIONS.map(k=>k.label),'Sin acción','Atrás']);if(a>=0&&a<KEY_OPTIONS.length)save({buttonKey:KEY_OPTIONS[a].id});else if(a===KEY_OPTIONS.length)save({buttonKey:null});}
   if(page===1){pick.set(p.id,{id:r.id,expires:system.currentTick+1200,dim:p.dimension.id});tell(p,'§aModo vinculación. Toca las recámaras con la llave inglesa, una por una. Toca este mismo control para terminar. Agáchate y usa la llave para salir; se guardan los vínculos añadidos.');return;}
   if(page===2){const a=await choose('Conexiones','Selecciona un cañón para quitar su vínculo.',[...now.links.map((id,j)=>`Cañón ${j+1} · ${id.slice(-6)}`),'Atrás']);if(a<0||a>=now.links.length)continue;const confirm=await choose('Eliminar conexión',`Cañón ${a+1}`,['Eliminar','Cancelar']);if(confirm===0)save({links:now.links.filter((_,j)=>j!==a)});}
  }}catch(e){tell(p,String(e));}finally{h.openMenus.delete(p.id);}
 }
 function selected(p){const s=pick.get(p.id);if(!s)return;if(s.expires<system.currentTick||s.dim!==p.dimension.id){pick.delete(p.id);return;}return s;}
 function handlePick(p,s,c,base){if(!valid(p)||selected(p)!==s)return;if(p.isSneaking){pick.delete(p.id);return tell(p,'Vinculación finalizada. Se conservaron los vínculos añadidos.');}
  const r=records.get(s.id),source=current(r);if(!source||source.dim!==p.dimension.id){pick.delete(p.id);return tell(p,'Control no disponible.');}
  if(c){const next=resolve(c,false);if(next?.id===r.id){pick.delete(p.id);return tell(p,`§aVinculación finalizada · ${r.links.length}/${MAX}`);}return tell(p,'Toca una recámara o el control original.');}
  if(!base||norm(sub(base.base,source.at))>40||norm(sub(base.base,p.getHeadLocation()))>9)return tell(p,'Acércate a una recámara situada a menos de 40 bloques del control.');
  if(r.links.length>=MAX)return tell(p,'Límite de 16 conexiones.');
  try{const target=h.resolveIdentity(base.data,true);if(!target)throw Error('No se pudo identificar la recámara.');if(r.links.includes(target.id))return tell(p,'Este cañón ya está vinculado.');h.saveNear(p,base.data,{mode:'control'});const n=store({...r,links:[...r.links,target.id]});tell(p,`§aCañón vinculado · ${n.links.length}/${MAX}`);}catch(e){tell(p,String(e));}
 }
 function route(p,id,b,target,first=true){
  if(!valid(p)||p.hasTag('rc_bv:remote_locked')||h.sessions.has(p.id))return false;
  const s=id===WRENCH?selected(p):undefined;
  if(id!==WRENCH&&id)return false;
  if(p.isSneaking&&!s)return false;
  const c=find(p,b,target,!!id||!!target||!!b);
  let base;if(s&&!c&&!p.isSneaking)base=h.aimedBase(p,b,target);
  if(!c&&!s)return false;
  if(!c&&!base&&!p.isSneaking)return false;
  if(!first)return true;
  const tick=system.currentTick;if(tick-(debounce.get(p.id)??-1000)<6)return true;debounce.set(p.id,tick);
  system.run(()=>{try{if(!valid(p))return;if(s)return handlePick(p,s,c,base);if(id===WRENCH)return menu(p,c);return pulse(p,c);}catch(e){tell(p,String(e));}});return true;
 }
 function observe(v){init();for(const c of v.controls??[])try{const r=recordMobile(v.seat,c.e,c.id,false);visuals.sync(c.e,v.seat,c.id,c.id===LEVER?!!r?.active:(pulsing.get(r?.id)??0)>system.currentTick);}catch{}}
 function recover(){init();for(const r of records.values())try{
  if(r.state==='mobile'){const e=entity(r.entity),seat=entity(r.seat);if(valid(e)&&valid(seat)&&h.item(e)===r.type){recordMobile(seat,e,r.type,false);continue;}
   if(r.restoreKnown!==false&&!valid(e)&&!valid(seat)){const b=block(r);if(b?.typeId===r.type){const n=recordBlock(b);if(n?.id===r.id)visual(b,n.type===LEVER&&n.active);}}
  }else if(r.state==='block'){const b=block(r);if(b?.typeId===r.type)visual(b,r.type===BUTTON?(pulsing.get(r.id)??0)>system.currentTick:r.active);}
 }catch{};for(const [id,s] of pick)if(s.expires<system.currentTick)pick.delete(id);}
 function clearAt(dim,pos){init();for(const r of records.values())if(r.state==='block'&&same(r,{dim,pos})){pulsing.delete(r.id);remove(r);}}
 function leave(id){pick.delete(id);debounce.delete(id);}
 return {route,observe,recover,clearAt,leave,init,records,visualTick:visuals.tick};
}
