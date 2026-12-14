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
import { createAnimationLibrary } from './anim-library.js';
import { createHud } from './hud.js';
import { createSettings } from './settings.js';
import { requestLandscapeMode } from './orientation.js';
import { createGameAudio } from './audio-engine.js';

const BUILD='2026-12-14 gta-mobile-controller-v3-playstation-modes';   // visible in the console and as window.__gta.build
const $=s=>document.querySelector(s);
const canvas=$('#game-canvas'),loading=$('#loading'),errorBox=$('#error');
let renderer,scene,camera,audio;
let cameraMode=1;
const CAMERA_MODES=[{distance:4.0,height:2.15,label:'CLOSE'},{distance:5.0,height:2.35,label:'STANDARD'},{distance:6.4,height:2.65,label:'WIDE'}];
let timeIdx=0,world,car,chars,views={},rig=createRig(),vehicles=[],hud=null,hudFailed=false,stamina=100,landscapeAsked=false;
rig.distance=CAMERA_MODES[cameraMode].distance;rig.height=CAMERA_MODES[cameraMode].height;
let moveX=0,moveY=0,sprintHeld=false,mouseDown=false,lastTouch=null,carSpeed=0,carSteer=0,lastFrame=0;
let mobileAccelerate=false,mobileBrake=false,mobileHandbrake=false;
const dpadHeld=new Set();
let cameraYaw=0,cameraPitch=.18,lookInput=0,cameraSensitivity=1,cameraFollow=true,graphicsQuality='balanced',invertLookY=false;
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
 world=await createLeonidaWorld(THREE,scene,renderer,{mobile});
 worldBounds=world.bounds;
 const collide=(x,z,r)=>{const c=world.collide(x,z,r);return{x:clamp(c.x,worldBounds.minX,worldBounds.maxX),z:clamp(c.z,worldBounds.minZ,worldBounds.maxZ),hit:c.hit};};
 chars=createCharacterManager(ROSTER,{x:world.start.x,z:world.start.z,yaw:0},collide);
 chars.collide=collide;
 const animLib=createAnimationLibrary(THREE,{baseUrl:'assets/animations/',maxResident:2});   // loads manifest only; packs on demand
 for(const c of chars.chars){views[c.id]=createCharacterView(THREE,GLTFLoader,c,animLib);scene.add(views[c.id].root);}
 car=createCar(world.carStart.x,world.carStart.z,0x8b2420);car.rotation.y=world.carYaw;
 vehicles=[{id:'car1',x:car.position.x,z:car.position.z,yaw:car.rotation.y,driver:null}];
 const a=chars.active.motor;rig.x=a.x;rig.y=3.2;rig.z=a.z-8;
 console.info('Leonida world ready',world.counts);
}
function resize(){
 if(!renderer)return;
 const rect=canvas.getBoundingClientRect();
 const w=Math.max(1,Math.round(rect?.width||innerWidth)),h=Math.max(1,Math.round(rect?.height||innerHeight));
 renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
}
function watchViewport(){
 addEventListener('resize',resize);
 addEventListener('orientationchange',()=>setTimeout(resize,250));
 if(window.visualViewport)window.visualViewport.addEventListener('resize',resize);
 if(window.ResizeObserver)new ResizeObserver(resize).observe(canvas);
}
const COMPASS=['N','NE','E','SE','S','SW','W','NW'];
function hudState(){
 const a=chars.active,driving=a.mode==='driving',v0=vehicles[0];
 const fx=Math.sin(cameraYaw),fz=Math.cos(cameraYaw),bearing=(Math.atan2(fx,-fz)+Math.PI*2)%(Math.PI*2);
 const hr=world.hour??11,hh=Math.floor(hr),mm=Math.floor((hr-hh)*60);
 return{health:100,stamina,wanted:0,driving,speed:carSpeed,
  nearVehicle:!driving&&!v0.driver&&Math.hypot(v0.x-a.motor.x,v0.z-a.motor.z)<5,
  area:'LEONIDA',time:String(hh).padStart(2,'0')+':'+String(mm).padStart(2,'0'),heading:COMPASS[Math.round(bearing/(Math.PI/4))%8],
  player:{x:a.motor.x,z:a.motor.z},yaw:Math.PI-(driving?car.rotation.y:a.motor.yaw),world};
}
function forwardVector(yaw){return v(Math.sin(yaw),0,Math.cos(yaw));}
function setupInput(){
 const joy=$('#joystick'),stick=$('#stick');let pointer=null;const max=36;
 function joyMove(e){const r=joy.getBoundingClientRect(),dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2,len=Math.hypot(dx,dy),s=len>max?max/len:1;moveX=dx*s/max;moveY=dy*s/max;stick.style.transform='translate('+dx*s+'px,'+dy*s+'px)';}
 joy.addEventListener('pointerdown',e=>{e.preventDefault();pointer=e.pointerId;joy.setPointerCapture(pointer);joyMove(e);});
 joy.addEventListener('pointermove',e=>{if(e.pointerId===pointer)joyMove(e);});
 const joyEnd=e=>{if(e.pointerId===pointer){pointer=null;moveX=moveY=0;stick.style.transform='translate(0,0)';}};
 joy.addEventListener('pointerup',joyEnd);joy.addEventListener('pointercancel',joyEnd);
 addEventListener('keydown',e=>{
  const k=e.key.toLowerCase();keys.add(k);
  if(k==='e')toggleVehicle();
  if(k==='tab'||k==='q'){e.preventDefault();switchCharacter();}
  if(k==='1')switchCharacter('eli');if(k==='2')switchCharacter('mara');
  if(k===' '){e.preventDefault();queueJump();}
  if(k==='n'&&world){const H=[11,17.5,19.5,22,5.8];timeIdx=(timeIdx+1)%H.length;world.setTimeOfDay(H[timeIdx]);}
 });
 addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));addEventListener('blur',()=>keys.clear());
 const bindHold=(id,setter)=>{const el=$('#'+id);if(!el)return;const down=e=>{e.preventDefault();setter(true);el.classList.add('is-held');try{el.setPointerCapture(e.pointerId);}catch{}};const up=()=>{setter(false);el.classList.remove('is-held');};el.addEventListener('pointerdown',down);el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);el.addEventListener('lostpointercapture',up);};
 bindHold('r2-btn',v=>mobileAccelerate=v);bindHold('l2-btn',v=>mobileBrake=v);bindHold('l1-btn',v=>mobileHandbrake=v);
 const bindDpad=(id,key)=>{const el=$('#'+id);if(!el)return;const down=e=>{e.preventDefault();dpadHeld.add(key);el.classList.add('is-held');};const up=()=>{dpadHeld.delete(key);el.classList.remove('is-held');};el.addEventListener('pointerdown',down);el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);el.addEventListener('lostpointercapture',up);};
 bindDpad('dpad-up','up');bindDpad('dpad-down','down');bindDpad('dpad-left','left');bindDpad('dpad-right','right');
 const tap=(id,fn)=>$('#'+id)?.addEventListener('pointerdown',e=>{e.preventDefault();fn();});
 tap('menu-btn',()=>$('#settings-panel').hidden=false);
 tap('touchpad-btn',()=>{const map=$('#hud-map')?.parentElement;if(map)map.hidden=!map.hidden;});
 tap('triangle-btn',toggleVehicle);
 tap('cross-btn',()=>{if(chars?.active.mode==='driving')mobileAccelerate=true;else queueJump();});
 tap('square-btn',()=>{if(chars?.active.mode==='driving')mobileHandbrake=true;else audio?.click();});
 tap('circle-btn',()=>{if(chars?.active.mode==='driving')mobileBrake=true;else{ sprintHeld=true;$('#circle-btn').classList.add('is-held'); }});
 for(const id of ['cross-btn','square-btn','circle-btn']){const el=$('#'+id);const release=()=>{if(id==='cross-btn')mobileAccelerate=false;if(id==='square-btn')mobileHandbrake=false;if(id==='circle-btn'){mobileBrake=false;sprintHeld=false;el.classList.remove('is-held');}};el?.addEventListener('pointerup',release);el?.addEventListener('pointercancel',release);el?.addEventListener('lostpointercapture',release);}
 $('#camera-btn').addEventListener('pointerdown',e=>{e.preventDefault();cameraMode=(cameraMode+1)%CAMERA_MODES.length;rig.distance=CAMERA_MODES[cameraMode].distance;rig.height=CAMERA_MODES[cameraMode].height;$('#camera-btn').textContent=CAMERA_MODES[cameraMode].label;});
 $('#horn-btn').addEventListener('pointerdown',e=>{e.preventDefault();if(chars?.active.mode==='driving')audio?.horn();});
 
 $('#r1-btn').addEventListener('pointerdown',e=>{e.preventDefault();toggleVehicle();});
 $('#vehicle-btn').addEventListener('pointerdown',e=>{e.preventDefault();toggleVehicle();});
 $('#switch-btn').addEventListener('pointerdown',e=>{e.preventDefault();switchCharacter();});
 $('#jump').addEventListener('pointerdown',e=>{e.preventDefault();queueJump();});
 $('#run-btn').addEventListener('pointerdown',e=>{e.preventDefault();sprintHeld=!sprintHeld;e.currentTarget.setAttribute('aria-pressed',String(sprintHeld));e.currentTarget.classList.toggle('is-held',sprintHeld);});
 $('#run-btn').addEventListener('contextmenu',e=>e.preventDefault());
 addEventListener('pointerdown',()=>{if(landscapeAsked)return;landscapeAsked=true;requestLandscapeMode();},{once:false});
 // Desktop: click the world to capture the mouse; Escape releases it.
 canvas.addEventListener('click',()=>{if(matchMedia('(pointer:fine)').matches&&canvas.requestPointerLock)canvas.requestPointerLock();});
 document.addEventListener('pointerlockchange',()=>{mouseDown=document.pointerLockElement===canvas;});
 document.addEventListener('mousemove',e=>{if(mouseDown){cameraYaw-=e.movementX*.0026*cameraSensitivity;cameraPitch=clamp(cameraPitch+e.movementY*.0018*cameraSensitivity*(invertLookY?-1:1),-.12,.85);lookInput=.4;}});
 // Touch drag anywhere outside the joystick rotates the camera.
 canvas.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'&&!joy.contains(e.target)){lastTouch={x:e.clientX,y:e.clientY,id:e.pointerId};canvas.setPointerCapture(e.pointerId);}});
 canvas.addEventListener('pointermove',e=>{if(lastTouch&&lastTouch.id===e.pointerId){cameraYaw-=(e.clientX-lastTouch.x)*.008*cameraSensitivity;cameraPitch=clamp(cameraPitch+(e.clientY-lastTouch.y)*.004*cameraSensitivity*(invertLookY?-1:1),-.12,.85);lastTouch.x=e.clientX;lastTouch.y=e.clientY;lookInput=.4;}});
 const touchEnd=e=>{if(lastTouch&&lastTouch.id===e.pointerId)lastTouch=null;};canvas.addEventListener('pointerup',touchEnd);canvas.addEventListener('pointercancel',touchEnd);
}
function queueJump(){if(chars&&chars.active.mode==='foot'){chars.active.motor.jumpQueued=true;audio?.jump();}}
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
 else {chars.exit(vehicles);audio?.setDriving(0);}
 syncVisibility();updateButtons();
}
function updateButtons(){
 const driving=chars.active.mode==='driving',pad=$('#controls');
 pad.classList.toggle('mode-drive',driving);pad.classList.toggle('mode-foot',!driving);
 $('#triangle-btn').setAttribute('aria-label',driving?'Exit vehicle':'Enter vehicle');
 $('#triangle-btn').title=driving?'Exit vehicle':'Enter vehicle';
 $('#cross-btn').textContent=driving?'×':'×';
 $('#square-btn').textContent='□';$('#circle-btn').textContent='○';$('#triangle-btn').textContent='△';
 $('#r1-btn').textContent=driving?'EXIT':'ENTER';
 $('#l1-btn').textContent=driving?'HANDBRAKE':'L1';
 $('#r2-btn').textContent='R2';$('#l2-btn').textContent='L2';
}
function syncVehicleRecord(){const r=vehicles[0];r.x=car.position.x;r.z=car.position.z;r.yaw=car.rotation.y;}
function driveCar(throttle,steer,dt){
 carSpeed=clamp(carSpeed+throttle*17*dt,-12,34);carSpeed*=Math.pow(mobileHandbrake?.90:.985,dt*60);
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
  audio?.setDriving(Math.max(.18,Math.abs(carSpeed)/34));
  const throttle=clamp((keys.has('w')||keys.has('arrowup')||dpadHeld.has('up')?-1:0)+(keys.has('s')||keys.has('arrowdown')||dpadHeld.has('down')?1:0)-moveY+(mobileAccelerate?-1:0)+(mobileBrake?1:0),-1,1);
  const steer=(keys.has('a')||keys.has('arrowleft')||dpadHeld.has('left')?-1:0)+(keys.has('d')||keys.has('arrowright')||dpadHeld.has('right')?1:0)+moveX;
  driveCar(throttle,steer,dt);
 }else if(vehicles[0].driver){driveCar(0,0,dt);carSpeed*=Math.pow(.9,dt*60);audio?.setDriving(0);}   // a parked driver's car rolls to a stop
 syncVehicleRecord();
 if(driving){active.motor.x=car.position.x;active.motor.z=car.position.z;}
 else{
  const fwd=forwardVector(cameraYaw),right=v(fwd.z,0,-fwd.x);
  const fi=(keys.has('w')||keys.has('arrowup')||dpadHeld.has('up')?1:0)-(keys.has('s')||keys.has('arrowdown')||dpadHeld.has('down')?1:0)-moveY;
  const ri=(keys.has('d')||keys.has('arrowright')||dpadHeld.has('right')?1:0)-(keys.has('a')||keys.has('arrowleft')||dpadHeld.has('left')?1:0)+moveX;
  let dx=fwd.x*fi+right.x*ri,dz=fwd.z*fi+right.z*ri;const len=Math.hypot(dx,dz);
  const mag=Math.min(1,len);if(len>0){dx/=len;dz/=len;}
  const stick=Math.hypot(moveX,moveY);
  const wantSprint=(keys.has('shift')||sprintHeld||stick>.93)&&mag>.1;
  const sprint=wantSprint&&stamina>1;
  stamina=clamp(stamina+(sprint?-14:(mag>.1?6:11))*dt,0,100);
  stepMotor(active.motor,{dirX:dx,dirZ:dz,mag,sprint},dt,chars.collide);
  audio?.setFootsteps(mag>0.12, sprint, active.motor.speed, dt);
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
 stepRig(rig,tgt,{dt,vehicle:driving,speed:driving?carSpeed:active.motor.speed,vehicleYaw:driving&&cameraFollow?car.rotation.y:undefined,manualInput:lookInput>0,raycast:world.raycast});
 cameraYaw=rig.yaw;
 camera.position.set(rig.x,rig.y,rig.z);camera.lookAt(rig.lookX,rig.lookY,rig.lookZ);
 if(Math.abs(camera.fov-rig.fov)>.05){camera.fov=rig.fov;camera.updateProjectionMatrix();}
}
function animate(t){
 requestAnimationFrame(animate);const dt=Math.min((t-lastFrame)/1000||0,.04);lastFrame=t;update(dt);
 const a=chars.active;if(world)world.update(dt,a.mode==='driving'?car.position:{x:a.motor.x,y:0,z:a.motor.z},camera);renderer.render(scene,camera);
 if(hud&&!hudFailed){try{hud.update(hudState());}catch(e){hudFailed=true;console.error('HUD disabled; continuing to render the Leonida world.',e);const el=document.getElementById('gtvi-hud');if(el)el.hidden=true;}}
}
async function start(){
 try{
  renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,graphicsQuality==='performance'?1:graphicsQuality==='quality'?1.75:1.35));renderer.setSize(innerWidth,innerHeight,false);
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  camera=new THREE.PerspectiveCamera(68,innerWidth/innerHeight,.25,5000);camera.position.set(0,4,16);
  if('serviceWorker'in navigator){try{await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready;}catch(e){console.warn('Offline map cache unavailable.',e);}}
  const loadingNote=loading.querySelector('small');if(loadingNote)loadingNote.textContent='Loading Leonida roads, coastline and city blocks…';
  await createWorld();setupInput();syncVisibility();updateButtons();watchViewport();
  audio=createGameAudio();
  const unlockAudio=()=>audio.unlock();window.addEventListener('pointerdown',unlockAudio,{once:true});window.addEventListener('keydown',unlockAudio,{once:true});
  createSettings({onSensitivity:value=>cameraSensitivity=value,onCameraFollow:value=>cameraFollow=value,onGraphicsQuality:value=>{graphicsQuality=value;renderer.setPixelRatio(Math.min(devicePixelRatio||1,value==='performance'?1:value==='quality'?1.75:1.35));resize();},onInvertLookY:value=>invertLookY=value});
  try{hud=createHud(document.getElementById('gtvi-hud'));}catch(e){hudFailed=true;console.error('HUD disabled; continuing to render the Leonida world.',e);}
  window.__gta={build:BUILD,get audio(){return audio;},get chars(){return chars;},get rig(){return rig;},get world(){return world;},switchCharacter,toggleVehicle};console.info('GTVI build',BUILD);   // test hook (read-only handles)
  loading.classList.add('done');requestAnimationFrame(()=>{loading.addEventListener('transitionend',()=>$('#controls')?.classList.add('game-controls-ready'),{once:true});setTimeout(()=>$('#controls')?.classList.add('game-controls-ready'),500);});requestAnimationFrame(animate);
 }catch(e){console.error(e);errorBox.hidden=false;errorBox.textContent='3D prototype could not start: '+e.message;loading.classList.add('done');}
}
start();
