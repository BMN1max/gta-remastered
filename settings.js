/* GTA Remastered — persistent settings and touch HUD configuration.
   Only settings with a real effect in this build are exposed as active controls. */
const KEY='gta-remastered-settings-v1';
const defaults={
 sensitivity:100,size:100,opacity:85,leftHanded:false,showControls:true,cameraFollow:true,
 quality:'balanced',minimap:true,positions:{},largeText:false,highContrast:false,
 colorAssist:'off',reduceMotion:false,invertLookY:false,showHud:true,hudOpacity:100
};
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
function read(){
 try{
  const saved=JSON.parse(localStorage.getItem(KEY)||'{}');
  return {...defaults,...saved,positions:{...(saved.positions||{})}};
 }catch{return {...defaults,positions:{}};}
}
export function createSettings({
 onSensitivity=()=>{},onCameraFollow=()=>{},onGraphicsQuality=()=>{},
 onMinimap=()=>{},onControlsVisible=()=>{},onInvertLookY=()=>{},onReduceMotion=()=>{}
}={}){
 const $=s=>document.querySelector(s),panel=$('#settings-panel'),controls=$('#controls');
 if(!panel||!controls)return null;
 let state=read(),editing=false,drag=null;
 const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(state));}catch{}};
 const apply=()=>{
  controls.style.setProperty('--control-scale',String(state.size/100));
  controls.style.setProperty('--control-alpha',String(state.opacity/100));
  controls.classList.toggle('left-handed',!!state.leftHanded);
  controls.hidden=!state.showControls;
  document.body.classList.toggle('large-game-text',!!state.largeText);
  document.body.classList.toggle('high-contrast-game-ui',!!state.highContrast);
  document.body.dataset.colorAssist=state.colorAssist||'off';
  const hud=$('#hud');
  if(hud){hud.hidden=!state.showHud||!state.minimap;hud.style.setProperty('--hud-opacity',String(state.hudOpacity/100));}
  for(const [id,key] of [['left-handed','leftHanded'],['show-controls','showControls'],['camera-follow','cameraFollow'],['show-minimap','minimap'],['show-minimap-hud','minimap'],['mobile-controls','showControls'],['large-text','largeText'],['high-contrast','highContrast'],['reduce-motion','reduceMotion'],['invert-look-y','invertLookY'],['show-hud','showHud']]){
   const el=$('#'+id);if(el)el.checked=!!state[key];
  }
  onSensitivity(state.sensitivity/100);
  onCameraFollow(!!state.cameraFollow);
  onGraphicsQuality(state.quality);
  onMinimap(!!state.minimap);
  onControlsVisible(!!state.showControls);
  onInvertLookY(!!state.invertLookY);
  onReduceMotion(!!state.reduceMotion);
  for(const [id,pos] of Object.entries(state.positions||{})){
   const el=document.getElementById(id);
   if(el&&pos&&Number.isFinite(pos.x)&&Number.isFinite(pos.y))el.style.translate=pos.x+'px '+pos.y+'px';
  }
 };
 const range=(id,key,min,max,unit='%')=>{
  const el=$('#'+id);if(!el)return;
  el.value=String(state[key]);
  const out=$('#'+id+'-value');
  const update=()=>{state[key]=clamp(Number(el.value),min,max);if(out)out.textContent=state[key]+unit;save();apply();};
  if(out)out.textContent=state[key]+unit;
  el.addEventListener('input',update);
 };
 const toggle=(id,key)=>{
  const el=$('#'+id);if(!el)return;
  el.checked=!!state[key];
  el.addEventListener('change',()=>{state[key]=el.checked;save();apply();});
 };
 range('camera-sensitivity','sensitivity',40,180);
 range('control-size','size',75,140);
 range('control-opacity','opacity',35,100);
 range('hud-opacity','hudOpacity',35,100);
 toggle('left-handed','leftHanded');
 toggle('show-controls','showControls');
 toggle('camera-follow','cameraFollow');
 toggle('show-minimap','minimap');
 toggle('large-text','largeText');
 toggle('high-contrast','highContrast');
 toggle('reduce-motion','reduceMotion');
 toggle('invert-look-y','invertLookY');
 toggle('show-hud','showHud');
 toggle('show-minimap-hud','minimap');
 toggle('mobile-controls','showControls');
 const quality=$('#graphics-quality');
 if(quality){quality.value=state.quality;quality.addEventListener('change',()=>{state.quality=quality.value;save();apply();});}
 const color=$('#color-assist');
 if(color){color.value=state.colorAssist;color.addEventListener('change',()=>{state.colorAssist=color.value;save();apply();});}
 const open=()=>{panel.hidden=false;};
 const close=()=>{panel.hidden=true;setEditing(false);};
 $('#settings-open')?.addEventListener('click',open);
 $('#settings-close')?.addEventListener('click',close);
 $('#settings-done')?.addEventListener('click',close);
 panel.querySelectorAll('[data-tab]').forEach(tab=>tab.addEventListener('click',()=>{
  panel.querySelectorAll('[data-tab]').forEach(t=>t.classList.toggle('active',t===tab));
  panel.querySelectorAll('[data-panel]').forEach(p=>p.hidden=p.dataset.panel!==tab.dataset.tab);
 }));
 function setEditing(on){
  editing=on;controls.classList.toggle('layout-editing',editing);
  panel.style.pointerEvents=editing?'none':'';
  const done=$('#layout-done');if(done)done.hidden=!editing;
  const b=$('#edit-layout');if(b)b.textContent=editing?'DONE EDITING':'EDIT BUTTON POSITIONS';
  const hint=$('#layout-hint');if(hint)hint.textContent=editing?'Drag any visible control. Tap Done Editing when finished.':'Tap Edit, then drag controls to reposition them. Tap Done when finished.';
 }
 $('#edit-layout')?.addEventListener('click',()=>setEditing(!editing));
 $('#layout-done')?.addEventListener('click',()=>setEditing(false));
 controls.addEventListener('pointerdown',e=>{
  if(!editing)return;
  const el=e.target.closest('.joystick,.action-btn,.drive-btn');if(!el)return;
  e.preventDefault();e.stopPropagation();
  const pos=state.positions[el.id]||{x:0,y:0};
  drag={el,id:el.id,startX:e.clientX,startY:e.clientY,x:pos.x,y:pos.y};
  el.setPointerCapture?.(e.pointerId);
 },true);
 document.addEventListener('pointermove',e=>{
  if(!editing||!drag)return;
  const x=clamp(drag.x+e.clientX-drag.startX,-innerWidth*.42,innerWidth*.42);
  const y=clamp(drag.y+e.clientY-drag.startY,-innerHeight*.35,innerHeight*.35);
  state.positions[drag.id]={x,y};drag.el.style.translate=x+'px '+y+'px';
 });
 const finishDrag=()=>{if(drag){drag=null;save();}};
 document.addEventListener('pointerup',finishDrag);
 document.addEventListener('pointercancel',finishDrag);
 $('#reset-layout')?.addEventListener('click',()=>{
  state.positions={};
  controls.querySelectorAll('.joystick,.action-btn,.drive-btn').forEach(el=>el.style.translate='');
  save();setEditing(false);
 });
 apply();
 return {open,close,get settings(){return {...state,positions:{...state.positions}};}};
}
