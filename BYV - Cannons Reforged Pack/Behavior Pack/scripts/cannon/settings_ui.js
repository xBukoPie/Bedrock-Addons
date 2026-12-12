import * as ui from "@minecraft/server-ui";

export async function showBYVSettings(player,options){
 const {title,status,mode,color,colors,onSave,showMode=true}=options;
 const save=patch=>{try{onSave(patch);}catch(error){throw error;}};
 if(ui.CustomForm&&ui.ObservableBoolean&&ui.ObservableString){
  const form=new ui.CustomForm(player,new ui.ObservableString(title));
  const visible=new ui.ObservableBoolean(true);
  const modeText=new ui.ObservableString(mode==="redstone"?"§eRedstone":"§eController");
  const colorText=new ui.ObservableString("§e"+color);
  const notice=new ui.ObservableString("");
  let currentMode=mode,currentColor=color;
  const updateMode=next=>{try{save({mode:next});currentMode=next;modeText.setData(next==="redstone"?"§eRedstone":"§eController");notice.setData("§aSettings saved.");}catch(error){notice.setData("§c"+String(error));}};
  form.spacer(visible);
  form.label("§7Configure this cannon. Changes are saved immediately.",visible);
  form.spacer(visible);
  form.divider(visible);
  form.header("Status",visible);
  form.spacer(visible);
  form.label("§e"+status,visible);
  if(showMode){
   form.spacer(visible);
   form.divider(visible);
   form.header("Control",visible);
   form.spacer(visible);
   form.label(modeText,visible);
   form.button("Redstone",()=>updateMode("redstone"),{visible,disabled:new ui.ObservableBoolean(currentMode==="redstone")});
   form.button("Controller",()=>updateMode("controller"),{visible,disabled:new ui.ObservableBoolean(currentMode==="controller")});
  }
  form.spacer(visible);
  form.divider(visible);
  form.header("Color",visible);
  form.spacer(visible);
  form.label(colorText,visible);
  form.button("Change color",async()=>{
   try{
    const picker=new ui.ActionFormData().title("Color").body("Select a color.");
    for(const entry of colors)picker.button(entry);
    const result=await picker.show(player);
    if(result.canceled||!colors[result.selection])return;
    currentColor=colors[result.selection];
    save({color:currentColor});
    colorText.setData("§e"+currentColor);
    notice.setData("§aSettings saved.");
   }catch(error){notice.setData("§c"+String(error));}
  },visible);
  form.spacer(visible);
  form.label(notice,visible);
  form.spacer(visible);
  form.divider(visible);
  form.button("Close",()=>form.close(),visible);
  await form.show();
  return;
 }
 const form=new ui.ModalFormData().title(title);
 if(showMode)form.dropdown("Control",["Redstone","Controller"],{defaultValueIndex:mode==="redstone"?0:1});
 form.dropdown("Color",colors,{defaultValueIndex:Math.max(0,colors.indexOf(color))});
 const result=await form.show(player);
 if(result.canceled)return;
 const offset=showMode?0:0;
 save({...(showMode?{mode:result.formValues[offset]===0?"redstone":"controller"}:{}),color:colors[result.formValues[showMode?1:0]]});
}
