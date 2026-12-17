/* GTA Remastered — 3D third-person open-world game.
   Three.js/WebGL. Two playable original protagonists with character switching, velocity-based
   movement, collision-aware third-person camera, drivable car, and the Leonida world. */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js';
import { createLeonidaWorld } from './leonida-world.js';
import { speedForInput, stepMotor } from './movement.js';
import { createRig, stepRig } from './camera-rig.js';
import { loadSettings, saveSettings, nextDistance, DISTANCE_MODES, LIMITS } from './camera-settings.js';
import { ROSTER, createCharacterManager } from './roster.js';
import { createCharacterView } from './characters-view.js';
import { createAnimationLibrary } from './anim-library.js';
import { createHud } from './hud.js';
import { SEDAN_PARTS, SEDAN_SIDE_PARTS, WHEEL } from './vehicle-spec.js';
import { requestLandscapeMode } from './orientation.js';
import { createVehicleState, stepVehicle } from './vehicle-dynamics.js';

const BUILD='2026-12-17 realistic-driving-foundation-v1';   // visible in the console and as window.__gta.build
const $=s=>document.querySelector(s);
const canvas=$('#game-canvas'),loading=$('#loading'),errorBox=$('#error');
let renderer,scene,camera;
let camSettings=loadSettings(null,false),timeIdx=0,world,car,chars,views={},rig=createRig(),vehicles=[],hud=null,hudFailed=false,stamina=100,landscapeAsked=false;
let moveX=0,moveY=0,sprintHeld=false,mouseDown=false,lastTouch=null,carSpeed=0,carSteer=0,lastFrame=0;
let mobileAccelerate=false,mobileBrake=false,mobileHandbrake=false;
let vehicleDynamics=createVehicleState(),selectedGear='D';
const dpadHeld=new Set();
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
 const carMats={paint,trim,chrome,glass,window:windowMat,headlight:mat(0xf5e8c2,.2,.25,{emissive:0x554222}),taillight:mat(0x9b1d16,.35,.2,{emissive:0x250000})};
 // Dimensions come from vehicle-spec.js (realistic metres), so cars, doors and people share one scale.
 for(const [w,h,d,x,y,z,m] of SEDAN_PARTS)box(root,w,h,d,carMats[m],x,y,z);
 for(const side of [-1,1])for(const [w,h,d,x,y,z,m] of SEDAN_SIDE_PARTS)box(root,w,h,d,carMats[m],side*x,y,z);
 const wheels=[];
 for(const sx of [-1,1])for(const sz of [-WHEEL.axle,WHEEL.axle]){
  const pivot=new THREE.Group();pivot.position.set(sx*WHEEL.track,WHEEL.centreY,sz);root.add(pivot);
  const wheel=new THREE.Mesh(new THREE.CylinderGeometry(WHEEL.radius,WHEEL.radius,WHEEL.width,24),tire);wheel.rotation.z=Math.PI/2;wheel.castShadow=true;pivot.add(wheel);
  const hub=new THREE.Mesh(new THREE.CylinderGeometry(WHEEL.hubRadius,WHEEL.hubRadius,WHEEL.width+.015,20),chrome);hub.rotation.z=Math.PI/2;hub.position.x=sx*.015;pivot.add(hub);
  for(let i=0;i<8;i++){const spoke=box(pivot,.03,WHEEL.hubRadius*1.5,.04,trim,0,0,0,false);spoke.rotation.x=i*Math.PI/4;spoke.position.x=sx*.135;}
  wheels.push({pivot,front:sz<0});
 }
 root.userData={paint,wheels};return root;
}
async function createWorld(){
 scene=new THREE.Scene();
 const mobile=matchMedia('(pointer:coarse)').matches;
 camSettings=loadSettings(safeStorage(),mobile);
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
function safeStorage(){try{return window.localStorage;}catch{return null;}}   // Safari private mode can throw
function cameraCircles(x,z,driving){
 // trunks/poles within 14 m, plus the parked car (two circles along its length) when we are on foot
 const out=[];for(const o of world.obstacles||[]){if(Math.abs(o.x-x)<14&&Math.abs(o.z-z)<14)out.push(o);}
 if(!driving){const fx=Math.sin(car.rotation.y),fz=Math.cos(car.rotation.y);for(const off of[-1.3,1.3])out.push({x:car.position.x+fx*off,z:car.position.z+fz*off,r:1.1});}
 return out;
}
const DIST_LABEL={close:'CLOSE',standard:'STANDARD',wide:'WIDE'};
function persistCamera(){saveSettings(safeStorage(),camSettings);refreshCameraUi();}
function cycleCameraDistance(){camSettings={...camSettings,distance:nextDistance(camSettings.distance)};persistCamera();}
function toggleCamPanel(){const p=$('#cam-panel');p.hidden=!p.hidden;refreshCameraUi();}
function refreshCameraUi(){
 const b=$('#cam-btn');if(b)b.textContent='CAM · '+DIST_LABEL[camSettings.distance];
 for(const el of document.querySelectorAll('#cam-panel [data-dist]'))el.setAttribute('aria-pressed',String(el.dataset.dist===camSettings.distance));
 $('#cam-height').value=camSettings.height;$('#cam-shake').value=camSettings.shake;
 $('#cam-shoulder').textContent=camSettings.shoulder>=0?'SHOULDER: RIGHT':'SHOULDER: LEFT';
}
function setupCameraUi(){
 const b=$('#cam-btn');let press=null;
 b.addEventListener('pointerdown',()=>{press=setTimeout(()=>{press=null;toggleCamPanel();},550);});           // long press = options
 b.addEventListener('pointerup',()=>{if(press){clearTimeout(press);press=null;cycleCameraDistance();}});        // tap = next distance
 b.addEventListener('pointercancel',()=>{clearTimeout(press);press=null;});
 for(const el of document.querySelectorAll('#cam-panel [data-dist]'))el.addEventListener('click',()=>{camSettings={...camSettings,distance:el.dataset.dist};persistCamera();});
 $('#cam-height').addEventListener('input',e=>{camSettings={...camSettings,height:+e.target.value};persistCamera();});
 $('#cam-shake').addEventListener('input',e=>{camSettings={...camSettings,shake:+e.target.value};persistCamera();});
 $('#cam-shoulder').addEventListener('click',()=>{camSettings={...camSettings,shoulder:camSettings.shoulder>=0?-0.55:0.55};persistCamera();});
 $('#cam-close').addEventListener('click',()=>{$('#cam-panel').hidden=true;});
 refreshCameraUi();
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
 return{health:100,stamina,wanted:0,driving,speed:carSpeed,gear:vehicleDynamics.gear,rpm:vehicleDynamics.rpm,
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
 const bindHold=(id,setter)=>{const el=$('#'+id);if(!el)return;const down=e=>{e.preventDefault();setter(true);el.classList.add('is-held');};const up=()=>{setter(false);el.classList.remove('is-held');};el.addEventListener('pointerdown',down);el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);el.addEventListener('lostpointercapture',up);};
 bindHold('r2-btn',v=>mobileAccelerate=v);bindHold('l2-btn',v=>mobileBrake=v);bindHold('l1-btn',v=>mobileHandbrake=v);bindHold('r1-btn',v=>mobileHandbrake=v);
 const bindDpad=(id,key)=>{const el=$('#'+id);if(!el)return;const down=e=>{e.preventDefault();dpadHeld.add(key);el.classList.add('is-held');};const up=()=>{dpadHeld.delete(key);el.classList.remove('is-held');};el.addEventListener('pointerdown',down);el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);el.addEventListener('lostpointercapture',up);};
 bindDpad('dpad-up','up');bindDpad('dpad-down','down');bindDpad('dpad-left','left');bindDpad('dpad-right','right');
 const tap=(id,fn)=>$('#'+id)?.addEventListener('pointerdown',e=>{e.preventDefault();fn();});
 tap('triangle-btn',toggleVehicle);tap('square-btn',()=>{if(chars?.active.mode==='foot')switchCharacter();else mobileHandbrake=true;});
 tap('cross-btn',()=>{if(chars?.active.mode==='foot')queueJump();else mobileAccelerate=true;});tap('circle-btn',()=>{if(chars?.active.mode==='foot'){sprintHeld=true;}else mobileBrake=true;});
 for(const [id,release] of [['square-btn',()=>{if(chars?.active.mode==='driving')mobileHandbrake=false;}],['cross-btn',()=>{mobileAccelerate=false;}],['circle-btn',()=>{sprintHeld=false;mobileBrake=false;}]]){const el=$('#'+id);el?.addEventListener('pointerup',release);el?.addEventListener('pointercancel',release);el?.addEventListener('lostpointercapture',release);}
 tap('touchpad-btn',()=>{const map=$('.hud-map-wrap');if(map)map.hidden=!map.hidden;});
 tap('menu-btn',toggleCamPanel);
 for(const gear of ['D','R','N','P'])$('#gear-'+gear.toLowerCase())?.addEventListener('pointerdown',e=>{e.preventDefault();selectedGear=gear;updateButtons();});

 addEventListener('keydown',e=>{
  const k=e.key.toLowerCase();keys.add(k);
  if(k==='e')toggleVehicle();
  if(k==='tab'||k==='q'){e.preventDefault();switchCharacter();}
  if(k==='1')switchCharacter('eli');if(k==='2')switchCharacter('mara');
  if(k===' '){e.preventDefault();queueJump();}
  if(k==='v')cycleCameraDistance();
  if(k==='g'){selectedGear=selectedGear==='D'?'R':'D';updateButtons();}
  if(k==='p'){selectedGear='P';updateButtons();}
  if(k==='c')toggleCamPanel();
  if(k==='n'&&world){const H=[11,17.5,19.5,22,5.8];timeIdx=(timeIdx+1)%H.length;world.setTimeOfDay(H[timeIdx]);}
 });
 addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));addEventListener('blur',()=>keys.clear());
 addEventListener('pointerdown',()=>{if(landscapeAsked)return;landscapeAsked=true;requestLandscapeMode();},{once:false});
 // Desktop: click the world to capture the mouse; Escape releases it.
 canvas.addEventListener('click',()=>{if(matchMedia('(pointer:fine)').matches&&canvas.requestPointerLock)canvas.requestPointerLock();});
 document.addEventListener('pointerlockchange',()=>{mouseDown=document.pointerLockElement===canvas;});
 document.addEventListener('mousemove',e=>{if(mouseDown){cameraYaw-=e.movementX*.0026;cameraPitch=clamp(cameraPitch+e.movementY*.0018,-.12,.85);lookInput=.4;}});
 // Touch drag anywhere outside the joystick rotates the camera.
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
 if(chars.active.mode==='foot'){syncVehicleRecord();if(chars.enter(vehicles,5)){carSpeed=0;vehicleDynamics=createVehicleState();selectedGear='D';}}
 else chars.exit(vehicles);
 syncVisibility();updateButtons();
}
function updateButtons(){
 const driving=chars.active.mode==='driving',pad=$('#controls');
 pad.classList.toggle('mode-drive',driving);pad.classList.toggle('mode-foot',!driving);
 $('#triangle-btn').setAttribute('aria-label',driving?'Exit vehicle':'Enter vehicle');
 $('#l1-btn').textContent=driving?'HB':'L1';$('#r1-btn').textContent=driving?'HB':'R1';
 $('#l2-btn').textContent=driving?'REV':'L2';$('#r2-btn').textContent=driving?'GAS':'R2';
 $('#l1-btn').setAttribute('aria-label',driving?'L1 handbrake':'L1');$('#r1-btn').setAttribute('aria-label',driving?'R1 handbrake':'R1');
 $('#square-btn').setAttribute('aria-label',driving?'Square: handbrake':'Square: switch character');
 $('#cross-btn').setAttribute('aria-label',driving?'Cross: accelerate':'Cross: jump');
 $('#circle-btn').setAttribute('aria-label',driving?'Circle: brake':'Circle: sprint');
 $('#l2-btn').textContent=driving?'BRAKE':'L2';$('#r2-btn').textContent=driving?'GAS':'R2';
 for(const gear of ['D','R','N','P'])$('#gear-'+gear.toLowerCase())?.setAttribute('aria-pressed',String(selectedGear===gear));
}
function syncVehicleRecord(){const r=vehicles[0];r.x=car.position.x;r.z=car.position.z;r.yaw=car.rotation.y;}
function driveCar(accelerator,brake,steer,dt){
 vehicleDynamics=stepVehicle(vehicleDynamics,{accelerator,brake,steer,handbrake:mobileHandbrake,gear:selectedGear,dt});
 carSpeed=vehicleDynamics.speed;carSteer=vehicleDynamics.steer;
 car.rotation.y+=vehicleDynamics.yawDelta;
 const dir=forwardVector(car.rotation.y);car.position.addScaledVector(dir,carSpeed*dt);
 // Two-circle body collision against building footprints (front and rear axle).
 for(const off of [1.35,-1.35]){const cx=car.position.x+dir.x*off,cz=car.position.z+dir.z*off,c=world.collide(cx,cz,1.1);if(c.hit){car.position.x+=c.x-cx;car.position.z+=c.z-cz;carSpeed*=.55;vehicleDynamics.speed=carSpeed;}}
 car.position.x=clamp(car.position.x,worldBounds.minX,worldBounds.maxX);car.position.z=clamp(car.position.z,worldBounds.minZ,worldBounds.maxZ);
 car.userData.wheels.forEach(w=>{if(w.front)w.pivot.rotation.y=-carSteer*.42;w.pivot.rotation.x-=carSpeed*dt/WHEEL.radius;});
}
function update(dt){
 const active=chars.active,driving=active.mode==='driving';
 lookInput=Math.max(0,lookInput-dt);
 if(driving){
  const accelerator=(keys.has('w')||keys.has('arrowup')||dpadHeld.has('up')||mobileAccelerate)?1:0;
  const brake=(keys.has('s')||keys.has('arrowdown')||dpadHeld.has('down')||mobileBrake)?1:0;
  const steer=(keys.has('a')||keys.has('arrowleft')||dpadHeld.has('left')?-1:0)+(keys.has('d')||keys.has('arrowright')||dpadHeld.has('right')?1:0)+moveX;
  driveCar(accelerator,brake,steer,dt);
 }else if(vehicles[0].driver){driveCar(0,0,0,dt);}   // a parked driver's car rolls to a stop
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
 stepRig(rig,tgt,{dt,vehicle:driving,speed:driving?carSpeed:active.motor.speed,vehicleYaw:driving?car.rotation.y:undefined,manualInput:lookInput>0,raycast:world.raycast,settings:camSettings,charHeight:active.height,sprinting:!driving&&active.motor.state==='sprint',circles:cameraCircles(rig.lookX,rig.lookZ,driving)});
 cameraYaw=rig.yaw;
 camera.position.set(rig.x+(rig.shakeX||0),rig.y+(rig.shakeY||0),rig.z);camera.lookAt(rig.lookX,rig.lookY,rig.lookZ);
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
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));renderer.setSize(innerWidth,innerHeight,false);
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  camera=new THREE.PerspectiveCamera(62,innerWidth/innerHeight,.25,5000);camera.position.set(0,4,16);
  if('serviceWorker'in navigator){try{await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready;}catch(e){console.warn('Offline map cache unavailable.',e);}}
  const loadingNote=loading.querySelector('small');if(loadingNote)loadingNote.textContent='Loading Leonida roads, coastline and city blocks…';
  await createWorld();setupInput();setupCameraUi();syncVisibility();updateButtons();watchViewport();
  try{hud=createHud(document.getElementById('gtvi-hud'));}catch(e){hudFailed=true;console.error('HUD disabled; continuing to render the Leonida world.',e);}
  window.__gta={build:BUILD,get camera(){return camSettings;},scale:()=>Object.fromEntries(chars.chars.map(c=>[c.id,views[c.id]?.scaleReport])),get chars(){return chars;},get rig(){return rig;},get world(){return world;},switchCharacter,toggleVehicle};console.info('GTVI build',BUILD);   // test hook (read-only handles)
  loading.classList.add('done');$('#controls')?.classList.add('game-controls-ready');requestAnimationFrame(animate);
 }catch(e){console.error(e);errorBox.hidden=false;errorBox.textContent='3D prototype could not start: '+e.message;loading.classList.add('done');}
}
start();
