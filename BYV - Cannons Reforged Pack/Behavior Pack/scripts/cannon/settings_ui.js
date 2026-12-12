import * as ui from "@minecraft/server-ui";

export async function showBYVSettings(player,options){
 const {title,status,mode,color,colors,onSave,showMode=true}=options;
 const save=patch=>onSave(patch);
 if(ui.CustomForm&&ui.ObservableBoolean&&ui.ObservableString){
  const form=new ui.CustomForm(player,new ui.ObservableString(title));
  const page={visible:new ui.ObservableBoolean(true)};
  const modeText=new ui.ObservableString(mode==="redstone"?"§eRedstone":"§eController");
  const colorText=new ui.ObservableString("§e"+color);
  const notice=new ui.ObservableString("");
  const redstoneDisabled=new ui.ObservableBoolean(mode==="redstone");
  const controllerDisabled=new ui.ObservableBoolean(mode==="controller");
  let currentMode=mode,currentColor=color;
  const refreshMode=()=>{modeText.setData(currentMode==="redstone"?"§eRedstone":"§eController");redstoneDisabled.setData(currentMode==="redstone");controllerDisabled.setData(currentMode==="controller");};
  const updateMode=next=>{try{save({mode:next});currentMode=next;refreshMode();notice.setData("§aSettings saved.");}catch(error){notice.setData("§c"+String(error));}};
  form.spacer(page);
  form.label("§7Configure this cannon. Changes are saved immediately.",page);
  form.spacer(page);
  form.divider(page);
  form.header("Status",page);
  form.spacer(page);
  form.label("§e"+status,page);
  if(showMode){
   form.spacer(page);
   form.divider(page);
   form.header("Control",page);
   form.spacer(page);
   form.label(modeText,page);
   form.button("Redstone",()=>updateMode("redstone"),{visible:page.visible,disabled:redstoneDisabled});
   form.button("Controller",()=>updateMode("controller"),{visible:page.visible,disabled:controllerDisabled});
  }
  form.spacer(page);
  form.divider(page);
  form.header("Color",page);
  form.spacer(page);
  form.label(colorText,page);
  form.button("Change color",async()=>{
   try{
    const picker=new ui.ActionFormData().title("Color").body("Select a color.");
    for(const entry of colors)picker.button(entry);
    form.close();
    const result=await picker.show(player);
    if(result.canceled||!colors[result.selection])return;
    currentColor=colors[result.selection];
    save({color:currentColor});
    colorText.setData("§e"+currentColor);
    notice.setData("§aSettings saved.");
   }catch(error){notice.setData("§c"+String(error));}
  },{visible:page.visible});
  form.spacer(page);
  form.label(notice,page);
  form.spacer(page);
  form.divider(page);
  form.button("Close",()=>form.close(),page);
  await form.show();
  return;
 }
 const form=new ui.ModalFormData().title(title);
 if(showMode)form.dropdown("Control",["Redstone","Controller"],{defaultValueIndex:mode==="redstone"?0:1});
 form.dropdown("Color",colors,{defaultValueIndex:Math.max(0,colors.indexOf(color))});
 const result=await form.show(player);
 if(result.canceled)return;
 save({...(showMode?{mode:result.formValues[0]===0?"redstone":"controller"}:{}),color:colors[result.formValues[showMode?1:0]]});
}
