/* GTA Remastered — 3D third-person Vice City street prototype.
   Three.js/WebGL, PBR materials, walkable character, drivable car,
   behind-the-player camera, mouse-look and touch-look controls. */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js';

const $=s=>document.querySelector(s);
const canvas=$('#game-canvas'),loading=$('#loading'),errorBox=$('#error');
let renderer,scene,camera,clock;
let player,car,activeVehicle=false,moveX=0,moveY=0,sprint=false;
let cameraYaw=0,cameraPitch=.18,mouseDown=false,lastTouch=null;
let carSpeed=0,carSteer=0,keys=new Set(),lastFrame=0;
const colliders=[],worldObjects=[];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const mat=(color,roughness=.7,metalness=0,extra={})=>new THREE.MeshStandardMaterial({color,roughness,metalness,...extra});
const v=(x,y,z)=>new THREE.Vector3(x,y,z);
const roadMat=mat(0x242a2e,.3,.08),concrete=mat(0x9b9a90,.92),skin=mat(0xb77c5d,.72),shirt=mat(0x253b45,.88),pants=mat(0x252b30,.9),rubber=mat(0x101316,.92),glass=mat(0x284552,.16,.48,{transparent:true,opacity:.84});
function box(parent,w,h,d,material,x,y,z,cast=true){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);m.position.set(x,y,z);m.castShadow=cast;m.receiveShadow=true;parent.add(m);return m;}
function sphere(parent,r,material,x,y,z,sx=1,sy=1,sz=1){const m=new THREE.Mesh(new THREE.SphereGeometry(r,18,14),material);m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.castShadow=true;parent.add(m);return m;}
function cylinder(parent,rt,rb,h,material,x,y,z,segments=12){const m=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,segments),material);m.position.set(x,y,z);m.castShadow=true;parent.add(m);return m;}
function canvasTexture(draw,w=512,h=512){const c=document.createElement('canvas');c.width=w;c.height=h;const g=c.getContext('2d');draw(g,w,h);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;return t;}
const asphaltTex=canvasTexture((g,w,h)=>{g.fillStyle='#292d30';g.fillRect(0,0,w,h);for(let i=0;i<12000;i++){const x=Math.random()*w,y=Math.random()*h,a=Math.random()*.16;g.fillStyle=Math.random()>.5?'rgba(180,180,170,'+a+')':'rgba(0,0,0,'+a+')';g.fillRect(x,y,1+Math.random()*3,1+Math.random()*2);}for(let i=0;i<34;i++){g.strokeStyle='rgba(8,8,8,.22)';g.lineWidth=1+Math.random()*2;g.beginPath();let x=Math.random()*w,y=Math.random()*h;g.moveTo(x,y);for(let j=0;j<5;j++){x+=(Math.random()-.5)*30;y+=Math.random()*18;g.lineTo(x,y);}g.stroke();}});
asphaltTex.repeat.set(5,5);roadMat.map=asphaltTex;roadMat.needsUpdate=true;
const stuccoTex=canvasTexture((g,w,h)=>{g.fillStyle='#c6b7a0';g.fillRect(0,0,w,h);for(let i=0;i<9000;i++){const a=Math.random()*.12;g.fillStyle=Math.random()>.5?'rgba(255,255,255,'+a+')':'rgba(55,45,35,'+a+')';g.fillRect(Math.random()*w,Math.random()*h,1+Math.random()*3,1+Math.random()*3);}});
const buildingMat=mat(0xffffff,.92,0,{map:stuccoTex});
function addRoad(x,z,w,d){const m=box(scene,w,.12,d,roadMat,x,.02,z,false);m.receiveShadow=true;if(w>=d){for(let k=-w/2+7;k<w/2-5;k+=13)box(scene,4,.018,.16,mat(0xd2c7a8,.9),x+k,.091,z,false);}else{for(let k=-d/2+7;k<d/2-5;k+=13)box(scene,.16,.018,4,mat(0xd2c7a8,.9),x,.091,z+k,false);}box(scene,w+1,.22,2.2,concrete,x,-.02,z+d/2+1.3,false);box(scene,w+1,.22,2.2,concrete,x,-.02,z-d/2-1.3,false);}
function addBuilding(x,z,w,d,h,style=0){
 const group=new THREE.Group();group.position.set(x,0,z);scene.add(group);
 const palette=[0xd0b99b,0xc2b7a7,0xb7c1bd,0xe1d1b7,0x9dabae,0xbda38b];const wall=mat(palette[style%palette.length],.86,0,{map:stuccoTex});
 box(group,w,h,d,wall,0,h/2,0);
 const roof=box(group,w+.45,.28,d+.45,mat(0x4a4d4a,.8),0,h+.12,0);
 // Realistic window rhythm and recessed dark frames on all street-facing floors.
 const floors=Math.max(2,Math.floor(h/3.15)),cols=Math.max(2,Math.floor(w/2.65));
 for(let f=0;f<floors;f++)for(let c=0;c<cols;c++){
   const xx=-w/2+1.25+c*(w-2.5)/Math.max(1,cols-1),yy=1.45+f*3.05;
   if(yy>h-1)continue;
   const pane=box(group,.92,1.62,.075,glass,xx,yy,d/2+.045,false);
   box(group,1.04,.1,.1,mat(0xe2d8c5,.75),xx,yy-.86,d/2+.06,false);
   box(group,.08,1.72,.11,mat(0x6e716c,.7),xx-.52,yy,d/2+.06,false);
   if(style%3===0){box(group,1.18,.09,.8,mat(0x827c70,.9),xx,yy-.91,d/2+.36,false);box(group,.06,.42,.76,mat(0x777b77,.7),xx-.53,yy-.7,d/2+.35,false);box(group,.06,.42,.76,mat(0x777b77,.7),xx+.53,yy-.7,d/2+.35,false);}
 }
 // AC units, roof machinery, weather stains and shopfronts.
 for(let n=0;n<Math.max(1,Math.floor(w/9));n++){const xx=-w/2+3+n*7.5;box(group,.85,.48,.48,mat(0x858985,.8),xx,2.2,d/2+.32);box(group,.58,.08,.08,mat(0x42494a,.8),xx,2.2,d/2+.58,false);}
 if(h<13){box(group,w*.8,2.6,.14,mat(0x3c3330,.65),0,1.5,d/2+.08);box(group,w*.7,.65,.08,mat(0xefe0c2,.55),0,3.25,d/2+.12);}
 colliders.push({x,z,hw:w/2+1.2,hd:d/2+1.2});
}
function palm(x,z,s=1){const g=new THREE.Group();g.position.set(x,0,z);scene.add(g);cylinder(g,.13*s,.22*s,4.4*s,mat(0x806044,.9),0,2.2*s,0,10);for(let i=0;i<9;i++){const leaf=new THREE.Group();leaf.rotation.y=i*Math.PI*2/9;leaf.rotation.z=-.48+Math.sin(i*2)*.08;g.add(leaf);const frond=new THREE.Mesh(new THREE.ConeGeometry(.28*s,3.4*s,7),mat(i%2?0x315e3c:0x47774a,.88));frond.position.set(0,4.35*s,1.55*s);frond.rotation.x=Math.PI/2;frond.rotation.z=Math.PI;leaf.add(frond);}}
function createPerson(){
 const root=new THREE.Group();scene.add(root);
 const fallback=new THREE.Group();root.add(fallback);
 const torso=new THREE.Group();fallback.add(torso);
 box(torso,.76,1.03,.4,shirt,0,1.42,0);
 sphere(torso,.23,skin,0,2.13,0,1,1.12,.94);
 // Neck, ears, nose, hair, eyes and brows add human-scale facial structure.
 cylinder(torso,.105,.12,.2,skin,0,2.02,0,12);
 sphere(torso,.235,mat(0x201a18,.95),0,2.29,-.025,1,.42,1.02);
 sphere(torso,.035,skin,0,2.12,.205,1,1,.7);
 for(const side of [-1,1]){sphere(torso,.035,skin,side*.235,2.13,0);sphere(torso,.028,mat(0x181717,.4),side*.085,2.17,.208,.8,.7,.5);box(torso,.085,.025,.035,mat(0x34251f),side*.085,2.22,.205);}
 const limbs=[];
 for(const side of [-1,1]){
  const arm=new THREE.Group();arm.position.set(side*.48,1.79,0);torso.add(arm);cylinder(arm,.105,.13,.62,skin,0,-.31,0,12);sphere(arm,.12,skin,0,-.66,.01);limbs.push({mesh:arm,phase:side*Math.PI});
  const leg=new THREE.Group();leg.position.set(side*.2,.92,0);fallback.add(leg);cylinder(leg,.15,.18,.72,pants,0,-.34,0,12);box(leg,.24,.14,.42,rubber,0,-.77,.09);limbs.push({mesh:leg,phase:side*Math.PI+Math.PI/2});
 }
 const belt=box(torso,.78,.12,.43,mat(0x282727,.8),0,.95,0);
 root.userData={torso,limbs,procedural:fallback,mixer:null,idleAction:null,walkAction:null,wasMoving:false};root.position.set(-2,0,8);
 // Load a rigged CC0 human asset opportunistically; the procedural character remains playable if it fails.
 new GLTFLoader().load('https://tevy.dev/models/casual-walker/v1/lod0.glb',gltf=>{
  const avatar=gltf.scene;avatar.scale.setScalar(1);avatar.traverse(n=>{if(n.isMesh){n.castShadow=true;n.receiveShadow=true;}});root.add(avatar);fallback.visible=false;
  const mixer=new THREE.AnimationMixer(avatar),idle=gltf.animations.find(a=>/idle/i.test(a.name)),walk=gltf.animations.find(a=>/walk/i.test(a.name));
  root.userData.mixer=mixer;if(idle){root.userData.idleAction=mixer.clipAction(idle);root.userData.idleAction.play();}if(walk)root.userData.walkAction=mixer.clipAction(walk);
 },undefined,e=>console.warn('Optional character model unavailable; using built-in character.',e));
 return root;
}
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
function createWorld(){
 scene=new THREE.Scene();scene.background=new THREE.Color(0x9eb8c3);scene.fog=new THREE.FogExp2(0x9eb8c3,.00145);
 const hemi=new THREE.HemisphereLight(0xe5f2ff,0x655548,1.6);scene.add(hemi);
 const sun=new THREE.DirectionalLight(0xffe1bd,3.1);sun.position.set(-90,150,85);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-100;sun.shadow.camera.right=100;sun.shadow.camera.top=100;sun.shadow.camera.bottom=-100;sun.shadow.bias=-.0002;scene.add(sun);
 const ground=box(scene,520,.5,520,mat(0x6f7963,.98),0,-.38,0,false);
 const wetRoad=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.28,metalness:.16,map:asphaltTex});
 // A straight, broad Vice City-inspired boulevard with intersecting side streets.
 box(scene,220,.08,220,mat(0x777a6a,.98),0,-.12,0,false);
 addRoad(0,0,22,230);addRoad(0,0,230,22);
 addRoad(-48,0,12,230);addRoad(48,0,12,230);
 addRoad(0,-52,230,12);addRoad(0,52,230,12);
 // Sidewalk tiles, curb cuts, lane markings and crosswalks.
 for(let z=-105;z<=105;z+=13){for(const side of [-1,1]){box(scene,.15,.03,4,mat(0xe4dfd2,.85),side*3.6,.1,z,false);}}
 for(let n=-8;n<=8;n++){box(scene,1.15,.025,5.5,mat(0xe2ddc9,.8),n*1.55,.095,-10,false);box(scene,1.15,.025,5.5,mat(0xe2ddc9,.8),n*1.55,.095,10,false);}
 // Buildings are placed around the street canyon; one corner has a taller glass tower.
 for(let i=0;i<8;i++){const z=-91+i*26;addBuilding(-22,z,15,19,8+(i%3)*2,i%5);addBuilding(22,z,15,19,9+(i%4)*2,(i+2)%5);}
 addBuilding(-67,-60,27,34,34,2);addBuilding(68,62,30,35,48,4);addBuilding(-67,62,29,32,26,3);addBuilding(68,-62,28,34,31,1);
 // Tower glass curtain wall with vertical fins and rooftop plant.
 const tower=scene.children.find(o=>o.position?.x===68&&o.position?.z===62);
 if(tower){for(let y=4;y<46;y+=4)for(let x=-13;x<=13;x+=4)box(tower,.08,.04,.08,chrome,x,y,17.6,false);}
 // Street trees, palms, parking meters, benches, hydrants and light poles.
 for(const z of [-92,-65,-38,-11,16,43,70,97])for(const side of [-1,1])palm(side*9,z,.78+(Math.abs(z)%3)*.04);
 for(let i=0;i<8;i++){const z=-90+i*25;const pole=cylinder(scene,.07,.09,7,mat(0x3b4141,.6,.5),-5,3.5,z,10);const arm=box(scene,1.5,.08,.08,chrome,-4.3,6.8,z,false);const lamp=box(scene,.48,.12,.36,mat(0xffe2a0,.25,.1,{emissive:0x5b431b}),-3.7,6.75,z,false);}
 const streetMetal=mat(0x3b4141,.65,.55);for(let i=0;i<7;i++){const x=-80+i*25;box(scene,2.2,.08,.6,mat(0x574a3c,.88),x,.55,17,false);for(const side of [-1,1])cylinder(scene,.035,.04,.65,streetMetal,x+side*.8,.25,17,8);}
 // Reflective puddles, storm-drain grates and patched asphalt marks.
 for(let i=0;i<34;i++){const x=(Math.sin(i*12.3)*8),z=-100+i*6;const puddle=new THREE.Mesh(new THREE.CircleGeometry(.5+(i%4)*.22,18),mat(0x526d75,.12,.35,{transparent:true,opacity:.68}));puddle.rotation.x=-Math.PI/2;puddle.scale.set(1.8,.55,1);puddle.position.set(x,.105,z);scene.add(puddle);}
 for(let z=-100;z<110;z+=17)box(scene,.55,.025,1.1,mat(0x12191d,.9),-6,.105,z,false);
 // Storefront awnings and signs.
 const signColors=[0x9b4138,0x1e5664,0xc18b39,0x315c49];
 for(let i=0;i<6;i++){const side=i%2?1:-1,z=-78+Math.floor(i/2)*48;box(scene,8,.38,.5,mat(signColors[i%4],.62),side*14,3.1,z,false);box(scene,8,.08,1.3,mat(0xd5c4a5,.9),side*14,2.78,z+.7,false);}
 // Distant skyline gives the street a believable urban horizon.
 for(let i=0;i<28;i++){const a=i*Math.PI*2/28,r=125+(i%4)*13,x=Math.cos(a)*r,z=Math.sin(a)*r;addBuilding(x,z,10+(i%3)*4,10+(i%4)*3,18+(i*17)%62,i%5);}
 // Waterline and sandy promenade beyond the city edge.
 const ocean=new THREE.Mesh(new THREE.PlaneGeometry(900,900),mat(0x246d83,.24,.2));ocean.rotation.x=-Math.PI/2;ocean.position.set(0,-.5,-360);scene.add(ocean);
 for(let i=0;i<20;i++)palm(-190+i*20,-170,.8+(i%4)*.08);
 player=createPerson();car=createCar(3,3,0x8b2420);
 const parked=createCar(-8,-32,0x243b50);parked.rotation.y=.05;
 const parked2=createCar(8,75,0xc1b9a4);parked2.rotation.y=Math.PI;
}
function resize(){if(!renderer)return;const w=innerWidth,h=innerHeight;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
function forwardVector(yaw){return v(Math.sin(yaw),0,Math.cos(yaw));}
function setupInput(){
 const joy=$('#joystick'),stick=$('#stick');let pointer=null;const max=36;
 function joyMove(e){const r=joy.getBoundingClientRect(),dx=e.clientX-r.left-r.width/2,dy=e.clientY-r.top-r.height/2,len=Math.hypot(dx,dy),s=len>max?max/len:1;moveX=dx*s/max;moveY=dy*s/max;stick.style.transform='translate('+dx*s+'px,'+dy*s+'px)';}
 joy.addEventListener('pointerdown',e=>{e.preventDefault();pointer=e.pointerId;joy.setPointerCapture(pointer);joyMove(e);});
 joy.addEventListener('pointermove',e=>{if(e.pointerId===pointer)joyMove(e);});
 const joyEnd=e=>{if(e.pointerId===pointer){pointer=null;moveX=moveY=0;stick.style.transform='translate(0,0)';}};
 joy.addEventListener('pointerup',joyEnd);joy.addEventListener('pointercancel',joyEnd);
 addEventListener('keydown',e=>{keys.add(e.key.toLowerCase());if(e.key.toLowerCase()==='e')toggleVehicle();});
 addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));addEventListener('blur',()=>keys.clear());
 $('#vehicle-btn').addEventListener('click',toggleVehicle);
 $('#reset').addEventListener('click',()=>{activeVehicle=false;carSpeed=0;player.position.set(-2,0,8);player.rotation.y=0;car.position.set(3,0,3);car.rotation.y=0;updateVehicleButton();});
 // Desktop: click the world to capture mouse for full mouse-look; Escape releases it.
 canvas.addEventListener('click',()=>{if(matchMedia('(pointer:fine)').matches&&canvas.requestPointerLock)canvas.requestPointerLock();});
 document.addEventListener('pointerlockchange',()=>{mouseDown=document.pointerLockElement===canvas;});
 document.addEventListener('mousemove',e=>{if(mouseDown){cameraYaw-=e.movementX*.0026;cameraPitch=clamp(cameraPitch+e.movementY*.0018,-.12,.85);}});
 // Touch drag anywhere outside the joystick rotates the camera.
 canvas.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'&&!joy.contains(e.target)){lastTouch={x:e.clientX,y:e.clientY,id:e.pointerId};canvas.setPointerCapture(e.pointerId);}});
 canvas.addEventListener('pointermove',e=>{if(lastTouch&&lastTouch.id===e.pointerId){cameraYaw-=(e.clientX-lastTouch.x)*.008;cameraPitch=clamp(cameraPitch+(e.clientY-lastTouch.y)*.004,-.12,.85);lastTouch.x=e.clientX;lastTouch.y=e.clientY;}});
 const touchEnd=e=>{if(lastTouch&&lastTouch.id===e.pointerId)lastTouch=null;};canvas.addEventListener('pointerup',touchEnd);canvas.addEventListener('pointercancel',touchEnd);
 $('#jump').addEventListener('pointerdown',()=>{if(!activeVehicle)player.userData.jump=7;});
}
function toggleVehicle(){
 if(!activeVehicle&&player.position.distanceTo(car.position)<5){activeVehicle=true;carSpeed=0;}
 else if(activeVehicle){activeVehicle=false;player.position.set(car.position.x+2.7,0,car.position.z);player.rotation.y=car.rotation.y;}
 updateVehicleButton();
}
function updateVehicleButton(){const b=$('#vehicle-btn');b.textContent=activeVehicle?'EXIT CAR':'DRIVE';$('#jump').style.display=activeVehicle?'none':'';}
function update(dt){
 const target=activeVehicle?car:player;
 if(activeVehicle){
  const throttle=(keys.has('w')||keys.has('arrowup')?-1:0)+(keys.has('s')||keys.has('arrowdown')?1:0)-moveY;
  const steer=(keys.has('a')||keys.has('arrowleft')?-1:0)+(keys.has('d')||keys.has('arrowright')?1:0)+moveX;
  carSpeed=clamp(carSpeed+throttle*17*dt,-12,34);carSpeed*=Math.pow(.985,dt*60);
  carSteer=THREE.MathUtils.damp(carSteer,clamp(steer,-1,1),7,dt);
  car.rotation.y+=carSteer*carSpeed*.018*dt;
  const dir=forwardVector(car.rotation.y);car.position.addScaledVector(dir,carSpeed*dt);
  car.position.x=clamp(car.position.x,-110,110);car.position.z=clamp(car.position.z,-112,112);
  car.userData.wheels.forEach(w=>{if(w.front)w.pivot.rotation.y=-carSteer*.42;w.pivot.rotation.x-=carSpeed*dt/.39;});
  player.position.set(car.position.x,0,car.position.z);
 }else{
  const forward=forwardVector(cameraYaw),right=v(forward.z,0,-forward.x);
  let dx=right.x*moveX-forward.x*moveY,dz=right.z*moveX-forward.z*moveY;
  const len=Math.hypot(dx,dz),moving=len>.08;
  if(moving){dx/=len;dz/=len;const speed=(sprint||keys.has('shift')?8:4.4)*dt;const nx=player.position.x+dx*speed,nz=player.position.z+dz*speed;
   if(!colliders.some(c=>Math.abs(nx-c.x)<c.hw&&Math.abs(player.position.z-c.z)<c.hd))player.position.x=nx;
   if(!colliders.some(c=>Math.abs(player.position.x-c.x)<c.hw&&Math.abs(nz-c.z)<c.hd))player.position.z=nz;
   player.rotation.y=Math.atan2(dx,dz);
  }
  if(keys.has('w')||keys.has('arrowup')){player.position.addScaledVector(forward,4.4*dt);player.rotation.y=cameraYaw;}
  if(keys.has('s')||keys.has('arrowdown')){player.position.addScaledVector(forward,-3.4*dt);player.rotation.y=cameraYaw+Math.PI;}
  if(keys.has('a')||keys.has('arrowleft'))player.rotation.y+=0;
  player.position.x=clamp(player.position.x,-115,115);player.position.z=clamp(player.position.z,-115,115);
  player.userData.limbs.forEach(l=>{l.mesh.rotation.x=moving?Math.sin(performance.now()*.009+l.phase)*.52:0;});
  const ud=player.userData;if(ud.mixer){if(moving!==ud.wasMoving){const from=ud.wasMoving?ud.walkAction:ud.idleAction,to=moving?ud.walkAction:ud.idleAction;if(to)to.reset().fadeIn(.18).play();if(from)from.fadeOut(.18);ud.wasMoving=moving;}ud.mixer.update(dt);}
  if(player.userData.jump){player.userData.jumpVelocity=player.userData.jump;player.userData.jump=0;}
  if(player.userData.jumpVelocity){player.position.y+=player.userData.jumpVelocity*dt;player.userData.jumpVelocity-=18*dt;if(player.position.y<0){player.position.y=0;player.userData.jumpVelocity=0;}}
 }
 // Third-person chase camera: behind the active character or vehicle, with free yaw/pitch.
 const lookAt=target.position.clone().add(v(0,activeVehicle?1.25:1.55,0));
 const distance=activeVehicle?9.2:6.4,height=activeVehicle?3.3:2.65;
 const offset=v(-Math.sin(cameraYaw)*distance, height+cameraPitch*5,-Math.cos(cameraYaw)*distance);
 const desired=lookAt.clone().add(offset);
 camera.position.lerp(desired,1-Math.exp(-5.5*dt));camera.lookAt(lookAt);
}
function animate(t){
 requestAnimationFrame(animate);const dt=Math.min((t-lastFrame)/1000||0,.04);lastFrame=t;update(dt);renderer.render(scene,camera);
}
function start(){
 try{
  renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));renderer.setSize(innerWidth,innerHeight,false);
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  camera=new THREE.PerspectiveCamera(68,innerWidth/innerHeight,.1,1200);camera.position.set(0,4,16);
  clock=new THREE.Clock();createWorld();setupInput();updateVehicleButton();addEventListener('resize',resize);
  if('serviceWorker'in navigator)addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));
  loading.classList.add('done');requestAnimationFrame(animate);
 }catch(e){console.error(e);errorBox.hidden=false;errorBox.textContent='3D prototype could not start: '+e.message;loading.classList.add('done');}
}
start();
