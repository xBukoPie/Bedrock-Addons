import {world} from "@minecraft/server";
import {ActionFormData,ModalFormData} from "@minecraft/server-ui";
const ENTITY_KEY="bvc:machine_settings";
const DEFAULTS=Object.freeze({redstoneIndicator:true,interactionFeedback:true});
export function machineSettingsKey(dimensionId,position){
 return `bvc:settings:${dimensionId}:${Math.floor(position.x)},${Math.floor(position.y)},${Math.floor(position.z)}`;
}
export function readMachineSettings(worldKey,entity){
 let value;
 try{const raw=world.getDynamicProperty(worldKey);if(typeof raw==="string")value=JSON.parse(raw);}catch{}
 if(!value&&entity)try{const raw=entity.getDynamicProperty(ENTITY_KEY);if(typeof raw==="string")value=JSON.parse(raw);}catch{}
 return {redstoneIndicator:value?.redstoneIndicator!==false,interactionFeedback:value?.interactionFeedback!==false};
}
export async function openMachineSettings(player,{worldKey,entity}){
 if(!player||!worldKey)return;
 const settings=readMachineSettings(worldKey,entity);
 let signal=0;try{signal=Number(world.getDynamicProperty(`${worldKey}:signal`))||0;}catch{}
 const form=new ModalFormData().title("Machine Settings")
  .toggle("Redstone signal indicator",{defaultValue:settings.redstoneIndicator})
  .toggle("Interaction camera feedback",{defaultValue:settings.interactionFeedback);
 const result=await form.show(player);
 if(result.canceled||!Array.isArray(result.formValues))return;
 const next={redstoneIndicator:result.formValues[0]===true,interactionFeedback:result.formValues[1]===true};
 try{
  const encoded=JSON.stringify(next);world.setDynamicProperty(worldKey,encoded);
  if(entity)entity.setDynamicProperty(ENTITY_KEY,encoded);
  player.sendMessage(`§aMachine settings saved. Last redstone signal: ${signal}/15.`);
  if(next.interactionFeedback)try{player.camera.addShake({intensity:0.12,duration:0.16,type:"positional"});}catch{}
 }catch(error){player.sendMessage(`§cUnable to save machine settings: ${error}.`);}
}
export function onMachineRedstoneUpdate(event){
 const block=event?.block;if(!block)return;
 const p=block.location,key=machineSettingsKey(block.dimension.id,p);
 const power=Math.max(0,Math.min(15,Math.floor(Number(event.powerLevel)||0)));
 try{world.setDynamicProperty(`${key}:signal`,power);}catch{}
 if(power<1||!readMachineSettings(key).redstoneIndicator)return;
 try{block.dimension.spawnParticle("minecraft:basic_smoke_particle",{x:p.x+.5,y:p.y+.65,z:p.z+.5});}catch{}
}
