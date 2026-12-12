/* GTA Remastered — 3D third-person open-world game.
   Three.js/WebGL. Two playable original protagonists with character switching, velocity-based
   movement, collision-aware third-person camera, drivable car, and the Leonida world. */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js';
import { createLeonidaWorld } from './leonida-world.js';
import { speedForInput, stepMotor } from './movement.js';
import { createRig, stepRig } from './camera-rig.js';
import { ROSTER, createCharacterManager } from './roster.js';
import { createCharacterView } from './characters-view.js';
import { createHud } from './hud.js';
import { requestLandscapeMode } from './orientation.js';

const $=s=>document.querySelector(s);
const canvas=$('#game-canvas'),loading=$('#loading'),errorBox=$('#error');
let renderer,scene,camera,hud,stamina=100;
let timeIdx=0,world,car,chars,views={},rig=createRig(),vehicles=[];
let moveX=0,moveY=0,sprintHeld=false,gasHeld=false,brakeHeld=false,steerLeftHeld=false,steerRightHeld=false,mouseDown=false,lastTouch=null,carSpeed=0,carSteer=0,lastFrame=0;
let cameraYaw=0,cameraPitch=.18,lookInput=0;
const keys=new Set();
let worldBounds={minX:-1370,maxX:410,minZ:-1260,maxZ:1240};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const mat=(color,roughness=.7,metalness=0,extra={})=>new THREE.MeshStandardMaterial({color,roughness,metalness,...extra});
const v=(x,y,z)=>new THREE.Vector3(x,y,z);
const glass=mat(0x284552,.16,.48,{transparent:true,opacity:.84});
function box(parent,w,h,d,material,x,y,z,cast=true){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);m.position.set(x,y,z);m.castShadow=cast;m.receiveShadow=true;parent.add(m);return m;}
function createCar(x,z,color=0x8d2524){
 const root=new THREE.Group();scene.add(root);root.position.set(x,0,z);
 const paint=mat(color,.24,.72,{clearcoat:1,clearcoatRoughness:.12});
 const trim=mat(0x171c20,.3,.7),chrome=mat(0xb9c2c5,.2,.85),tire=mat(0x111315,.94),windowMat=mat(0x1b3039,.12,.62,{transparent:true,opacity:.9});
 // Lower body, hood, rear deck, cabin and front/rear bumpers.
 box(root,2.08,.62,4.55,paint,0,.88,0);
 box(root,1.94,.32,1.2,paint,0,1.23,1.56);
 box(root,1.94,.28,1.0,paint,0,1.18,-1.72);
 const cabin=box(root,1.68,.86,2.05,windowMat,0,1.68,-.12);
 box(root,1.76,.11,2.12,trim,0,2.11,-.12);
 for(const side of [-1,1]){box(root,.07,.58,1.92,trim,side*.87,1.67,-.12);box(root,.06,.54,.84,glass,side*.91,1.7,-.68);box(root,.06,.54,.82,glass,side*.91,1.7,.48);}
 box(root,1.94,.13,.12,chrome,0,.73,2.29);box(root,1.94,.13,.12,chrome,0,.73,-2.29);
 for(const side of [-1,1]){
  box(root,.38,.2,.08,mat(0xf5e8c2,.2,.25,{emissive:0x554222}),side*.69,1.04,2.3);
  box(root,.38,.2,.08,mat(0x9b1d16,.35,.2,{emissive:0x250000}),side*.69,1.03,-2.3);
 }
 const wheels=[];
 for(const sx of [-1,1])for(const sz of [-1.48,1.48]){
  const pivot=new THREE.Group();pivot.position.set(sx*1.04,.52,sz);root.add(pivot);
  const wheel=new THREE.Mesh(new THREE.CylinderGeometry(.39,.39,.22,24),tire);wheel.rotation.z=Math.PI/2;wheel.castShadow=true;pivot.add(wheel);
  const hub=new THREE.Mesh(new THREE.CylinderGeometry(.19,.19,.235,20),chrome);hub.rotation.z=Math.PI/2;hub.position.x=sx*.015;pivot.add(hub);
  for(let i=0;i<8;i++){const spoke=box(pivot,.035,.29,.045,trim,0,0,0,false);spoke.rotation.x=i*Math.PI/4;spoke.position.x=sx*.135;}
  wheels.push({pivot,front:sz<0});
 }
 root.userData={paint,wheels};return root;
}
async function createWorld(){
 scene=new THREE.Scene();
 const mobile=matchMedia('(pointer:coarse)').matches;
 world=await createLeonidaWorld(THREE,scene,renderer,{mobile,onProgress:(percent,label)=>setLoadingStep(percent,label)});
 worldBounds=world.bounds;
 const collide=(x,z,r)=>{const c=world.collide(x,z,r);return{x:clamp(c.x,worldBounds.minX,worldBounds.maxX),z:clamp(c.z,worldBounds.minZ,worldBounds.maxZ),hit:c.hit};};
 chars=createCharacterManager(ROSTER,{x:world.start.x,z:world.start.z,yaw:0},collide);
 chars.collide=collide;
 for(const c of chars.chars){views[c.id]=createCharacterView(THREE,GLTFLoader,c);scene.add(views[c.id].root);}
 car=createCar(world.carStart.x,world.carStart.z,0x8b2420);car.rotation.y=world.carYaw;
 vehicles=[{id:'car1',x:car.position.x,z:car.position.z,yaw:car.rotation.y,driver:null}];
 const a=chars.active.motor;rig.x=a.x;rig.y=3.2;rig.z=a.z-8;
 console.info('Leonida world ready',world.counts);
}
function resize(){if(!renderer)return;const shell=$('#game-shell');const rect=shell?.getBoundingClientRect();const w=Math.max(1,Math.round(rect?.width||document.documentElement.clientWidth||innerWidth));const h=Math.max(1,Math.round(rect?.height||document.documentElement.clientHeight||innerHeight));renderer.setSize(w,h,false);if(camera){camera.aspect=w/h;camera.updateProjectionMatrix();}}
function watchViewport(){resize();addEventListener('resize',resize,{passive:true});addEventListener('orientationchange',()=>setTimeout(resize,120),{passive:true});if(window.visualViewport){visualViewport.addEventListener('resize',resize,{passive:true});visualViewport.addEventListener('scroll',resize,{passive:true});}if(window.ResizeObserver){const observer=new ResizeObserver(resize);observer.observe($('#game-shell'));}}
function forwardVector(yaw){return v(Math.sin(yaw),0,Math.cos(yaw));}
function setupInput(){
 let orientationRequested=false;
 document.addEventListener('pointerdown',()=>{if(!orientationRequested){orientationRequested=true;requestLandscapeMode();}},{once:true,capture:true});
 document.addEventListener('keydown',()=>{if(!orientationRequested){orientationRequested=true;requestLandscapeMode();}},{once:true,capture:true});
 const joy=$('#joystick'),stick=$('#stick');let pointer=null;const max=36;
 function joyMove(e){const r=joy.getBoundingClientRect(),dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2,len=Math.hypot(dx,dy),s=len>max?max/len:1;moveX=dx*s/max;moveY=dy*s/max;stick.style.transform='translate('+dx*s+'px,'+dy*s+'px)';}
 joy.addEventListener('pointerdown',e=>{e.preventDefault();pointer=e.pointerId;joy.setPointerCapture(pointer);joyMove(e);});
 joy.addEventListener('pointermove',e=>{if(e.pointerId===pointer)joyMove(e);});
 const joyEnd=e=>{if(e.pointerId===pointer){pointer=null;moveX=moveY=0;stick.style.transform='translate(0,0)';}};
 joy.addEventListener('pointerup',joyEnd);joy.addEventListener('pointercancel',joyEnd);joy.addEventListener('lostpointercapture',joyEnd);
 const hold=(id,setter)=>{const el=$('#'+id);if(!el)return;const down=e=>{e.preventDefault();setter(true);el.classList.add('pressed');try{el.setPointerCapture(e.pointerId);}catch(_){}};const up=()=>{setter(false);el.classList.remove('pressed');};el.addEventListener('pointerdown',down);['pointerup','pointercancel','lostpointercapture'].forEach(t=>el.addEventListener(t,up));};
 hold('sprint',v=>sprintHeld=v);hold('gas',v=>gasHeld=v);hold('brake',v=>brakeHeld=v);hold('steer-left',v=>steerLeftHeld=v);hold('steer-right',v=>steerRightHeld=v);
 $('#vehicle-btn').addEventListener('click',toggleVehicle);$('#vehicle-btn-drive').addEventListener('click',toggleVehicle);
 $('#switch-btn').addEventListener('click',()=>switchCharacter());
 $('#jump').addEventListener('pointerdown',e=>{e.preventDefault();queueJump();});
 addEventListener('keydown',e=>{const k=e.key.toLowerCase();keys.add(k);if(k==='e')toggleVehicle();if(k==='tab'||k==='q'){e.preventDefault();switchCharacter();}if(k==='1')switchCharacter('eli');if(k==='2')switchCharacter('mara');if(k===' '){e.preventDefault();queueJump();}if(k==='n'&&world){const H=[11,17.5,19.5,22,5.8];timeIdx=(timeIdx+1)%H.length;world.setTimeOfDay(H[timeIdx]);}});
 addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));addEventListener('blur',()=>{keys.clear();sprintHeld=gasHeld=brakeHeld=steerLeftHeld=steerRightHeld=false;});
 canvas.addEventListener('click',()=>{if(matchMedia('(pointer:fine)').matches&&canvas.requestPointerLock)canvas.requestPointerLock();});
 document.addEventListener('pointerlockchange',()=>{mouseDown=document.pointerLockElement===canvas;});
 document.addEventListener('mousemove',e=>{if(mouseDown){cameraYaw-=e.movementX*.0026;cameraPitch=clamp(cameraPitch+e.movementY*.0018,-.12,.85);lookInput=.4;}});
 canvas.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'&&!joy.contains(e.target)){lastTouch={x:e.clientX,y:e.clientY,id:e.pointerId};canvas.setPointerCapture(e.pointerId);}});
 canvas.addEventListener('pointermove',e=>{if(lastTouch&&lastTouch.id===e.pointerId){cameraYaw-=(e.clientX-lastTouch.x)*.008;cameraPitch=clamp(cameraPitch+(e.clientY-lastTouch.y)*.004,-.12,.85);lastTouch.x=e.clientX;lastTouch.y=e.clientY;lookInput=.4;}});
 const touchEnd=e=>{if(lastTouch&&lastTouch.id===e.pointerId)lastTouch=null;};canvas.addEventListener('pointerup',touchEnd);canvas.addEventListener('pointercancel',touchEnd);
}
function queueJump(){if(chars&&chars.active.mode==='foot')chars.active.motor.jumpQueued=true;}
function switchCharacter(id){
 if(!chars)return;
 const r=id?chars.switchTo(id):chars.switchNext();
 if(!r)return;
 rig.transition=1.1;                       // slower camera blend to the newly selected protagonist
 syncVisibility();updateButtons();
}
function syncVisibility(){for(const c of chars.chars){const vw=views[c.id];if(vw)vw.root.visible=c.mode==='foot';}}
function toggleVehicle(){
 if(!chars)return;
 if(chars.active.mode==='foot'){syncVehicleRecord();if(chars.enter(vehicles,5))carSpeed=0;}
 else chars.exit(vehicles);
 syncVisibility();updateButtons();
}
function updateButtons(){
 const driving=chars.active.mode==='driving';
 $('#foot-left-controls').hidden=driving;$('#foot-action-controls').hidden=driving;
 $('#drive-left-controls').hidden=!driving;$('#drive-action-controls').hidden=!driving;
 const other=chars.chars.find(c=>c!==chars.active);$('#switch-btn').textContent=other?other.name.split(' ')[0].toUpperCase():'SWITCH';
 moveX=moveY=0;gasHeld=brakeHeld=steerLeftHeld=steerRightHeld=false;sprintHeld=false;
 const stick=$('#stick');if(stick)stick.style.transform='translate(0,0)';
}
function syncVehicleRecord(){const r=vehicles[0];r.x=car.position.x;r.z=car.position.z;r.yaw=car.rotation.y;}
function driveCar(throttle,steer,dt){
 carSpeed=clamp(carSpeed+throttle*17*dt,-12,34);carSpeed*=Math.pow(.985,dt*60);
 carSteer=THREE.MathUtils.damp(carSteer,clamp(steer,-1,1),7,dt);
 car.rotation.y+=carSteer*carSpeed*.018*dt;
 const dir=forwardVector(car.rotation.y);car.position.addScaledVector(dir,carSpeed*dt);
 // Two-circle body collision against building footprints (front and rear axle).
 for(const off of [1.35,-1.35]){const cx=car.position.x+dir.x*off,cz=car.position.z+dir.z*off,c=world.collide(cx,cz,1.1);if(c.hit){car.position.x+=c.x-cx;car.position.z+=c.z-cz;carSpeed*=.55;}}
 car.position.x=clamp(car.position.x,worldBounds.minX,worldBounds.maxX);car.position.z=clamp(car.position.z,worldBounds.minZ,worldBounds.maxZ);
 car.userData.wheels.forEach(w=>{if(w.front)w.pivot.rotation.y=-carSteer*.42;w.pivot.rotation.x-=carSpeed*dt/.39;});
}
function update(dt){
 const active=chars.active,driving=active.mode==='driving';
 lookInput=Math.max(0,lookInput-dt);
 if(driving){
  const throttle=(gasHeld||keys.has('w')||keys.has('arrowup')?1:0)-(brakeHeld||keys.has('s')||keys.has('arrowdown')?1:0);
  const steer=(steerRightHeld||keys.has('d')||keys.has('arrowright')?1:0)-(steerLeftHeld||keys.has('a')||keys.has('arrowleft')?1:0);
  driveCar(throttle,steer,dt);
 }else if(vehicles[0].driver){driveCar(0,0,dt);carSpeed*=Math.pow(.9,dt*60);}   // a parked driver's car rolls to a stop
 syncVehicleRecord();
 if(driving){active.motor.x=car.position.x;active.motor.z=car.position.z;}
 else{
  const fwd=forwardVector(cameraYaw),right=v(fwd.z,0,-fwd.x);
  const fi=(keys.has('w')||keys.has('arrowup')?1:0)-(keys.has('s')||keys.has('arrowdown')?1:0)-moveY;
  const ri=(keys.has('d')||keys.has('arrowright')?1:0)-(keys.has('a')||keys.has('arrowleft')?1:0)+moveX;
  let dx=fwd.x*fi+right.x*ri,dz=fwd.z*fi+right.z*ri;const len=Math.hypot(dx,dz);
  const mag=Math.min(1,len);if(len>0){dx/=len;dz/=len;}
  const stick=Math.hypot(moveX,moveY);
  const sprint=keys.has('shift')||sprintHeld||stick>.93;
  stamina=clamp(stamina+(sprint&&mag>.1?-30:22)*dt,0,100);
  stepMotor(active.motor,{dirX:dx,dirZ:dz,mag,sprint},dt,chars.collide);
 }
 chars.stepInactive(dt);
 // views: active character at full rate, inactive ones with animation LOD
 for(const c of chars.chars){
  const vw=views[c.id];if(!vw||c.mode!=='foot')continue;
  const d=Math.hypot(c.motor.x-camera.position.x,c.motor.z-camera.position.z);
  vw.update(dt,c.motor,c===active?0:d);
 }
 // Third-person camera on the active protagonist or their vehicle.
 rig.yaw=cameraYaw;rig.pitch=cameraPitch;
 const tgt=driving?{x:car.position.x,y:0,z:car.position.z}:{x:active.motor.x,y:active.motor.y*.5,z:active.motor.z};
 stepRig(rig,tgt,{dt,vehicle:driving,speed:driving?carSpeed:active.motor.speed,vehicleYaw:driving?car.rotation.y:undefined,manualInput:lookInput>0,raycast:world.raycast});
 cameraYaw=rig.yaw;
 camera.position.set(rig.x,rig.y,rig.z);camera.lookAt(rig.lookX,rig.lookY,rig.lookZ);
 if(Math.abs(camera.fov-rig.fov)>.05){camera.fov=rig.fov;camera.updateProjectionMatrix();}
}
function setLoadingStep(percent,label){const fill=$('#loading-progress-fill'),pct=$('#loading-percent'),stage=$('#loading-stage');if(fill)fill.style.width=percent+'%';if(pct)pct.textContent=percent+'%';if(stage)stage.textContent=label;}
function animate(t){
 requestAnimationFrame(animate);const dt=Math.min((t-lastFrame)/1000||0,.04);lastFrame=t;update(dt);
 const a=chars.active, player=a.mode==='driving'?car.position:a.motor;
 if(world)world.update(dt,a.mode==='driving'?car.position:{x:a.motor.x,y:0,z:a.motor.z},camera);
 // Draw the 3D world before optional interface work. A HUD/minimap failure must
 // never prevent the city from rendering.
 renderer.render(scene,camera);
 if(hud&&world){
  try{
   const nearVehicle=a.mode==='foot'&&Math.hypot(car.position.x-a.motor.x,car.position.z-a.motor.z)<5;
   const hour=world.hour??12,hh=Math.floor(hour),mm=Math.floor((hour-hh)*60);
   const heading=((Math.round(((cameraYaw%(Math.PI*2))+Math.PI*2)%(Math.PI*2)/(Math.PI/4))%8)+8)%8;
   hud.update({player,yaw:a.mode==='driving'?car.rotation.y:a.motor.yaw,world,driving:a.mode==='driving',speed:carSpeed,stamina,health:a.motor.health??100,wanted:0,nearVehicle,area:'LEONIDA',time:String(hh).padStart(2,'0')+':'+String(mm).padStart(2,'0'),heading:['N','NE','E','SE','S','SW','W','NW'][heading]});
  }catch(e){console.warn('HUD disabled; continuing to render the Leonida world.',e);hud=null;}
 }
}
async function start(){
 try{
  setLoadingStep(8,'Starting the game engine…');
  renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));renderer.setSize(innerWidth,innerHeight,false);setLoadingStep(28,'Building the Leonida environment…');
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  camera=new THREE.PerspectiveCamera(68,innerWidth/innerHeight,.25,5000);camera.position.set(0,4,16);
  try{hud=createHud($('#gtvi-hud'));}catch(e){hud=null;console.warn('HUD unavailable; continuing without it.',e);}
  if('serviceWorker'in navigator){try{await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready;}catch(e){console.warn('Offline map cache unavailable.',e);}}
  setLoadingStep(48,'Streaming roads, coastline and city blocks…');
  await createWorld();setLoadingStep(88,'Preparing characters and vehicles…');setupInput();syncVisibility();updateButtons();watchViewport();
  window.__gta={get chars(){return chars;},get rig(){return rig;},get world(){return world;},switchCharacter,toggleVehicle};   // test hook (read-only handles)
  setLoadingStep(100,'Leonida is ready. Enjoy the ride.');setTimeout(()=>loading.classList.add('done'),260);requestAnimationFrame(animate);
 }catch(e){console.error('GTA Remastered startup failed:',e);errorBox.hidden=false;errorBox.textContent='The world could not finish loading. Check your connection and tap Reload. Details: '+(e?.message||'Unknown startup error');loading.classList.add('done');}
}
start();
