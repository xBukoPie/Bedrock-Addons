import {ModalFormData} from "@minecraft/server-ui";

export async function showBYVSettings(player,options){
 const {title,status,mode,color,colors,onSave,showMode=true}=options;
 const form=new ModalFormData().title(title);
 form.label("Status: "+status);
 if(showMode)form.dropdown("Control",["Redstone","Controller"],{defaultValueIndex:mode==="redstone"?0:1});
 form.dropdown("Color",colors,{defaultValueIndex:Math.max(0,colors.indexOf(color))});
 const result=await form.show(player);
 if(result.canceled)return;
 const values=result.formValues??[];
 const patch={};
 let index=0;
 if(showMode){patch.mode=values[index]===0?"redstone":"controller";index++;}
 patch.color=colors[values[index]]??color;
 onSave(patch);
}
