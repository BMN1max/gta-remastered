import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js';
import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinnedModel } from 'https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/utils/SkeletonUtils.js';

const canvas=document.querySelector('#game-canvas'),loading=document.querySelector('#loading'),errorBox=document.querySelector('#error');
let renderer,scene,camera,playerRoot,clock,moveX=0,moveY=0,jumpVelocity=0,grounded=true;
let playerMixer=null,playerIdleAction=null,playerWalkAction=null,wasMoving=false;
const characterMixers=[];
const PLAYER_MODEL_URL='https://tevy.dev/models/casual-walker/v1/lod0.glb';
const colliders=[];
const mat=(color,roughness=.82,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
const roadMat=mat(0x30363a,.96),sidewalkMat=mat(0xb8b5a9),glassMat=new THREE.MeshStandardMaterial({color:0x8db9c7,roughness:.28,metalness:.28,emissive:0x132b35});
function box(w,h,d,material,x,y,z,parent=scene){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);m.position.set(x,y,z);m.castShadow=false;m.receiveShadow=true;parent.add(m);return m;}
function landHeight(x,z){const hills=Math.max(0,1-Math.hypot((x+120)/760,z/590));return .4+Math.sin(x*.008)*1.8+Math.cos(z*.011)*1.4+hills*hills*17;}
function insideLand(x,z){const a=(x+120)/720,b=z/555,angle=Math.atan2(b,a),edge=1+.035*Math.sin(angle*7)+.018*Math.sin(angle*17);return a*a+b*b<edge*edge;}
function terrain(){const geo=new THREE.PlaneGeometry(1500,1180,120,94);geo.rotateX(-Math.PI/2);const p=geo.attributes.position,colors=[];for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i);p.setY(i,landHeight(x,z));const coast=Math.min(1,Math.max(0,(1-Math.hypot((x+120)/720,z/555))*9));const h=landHeight(x,z);const c=new THREE.Color(h>9?0x687c57:(coast<.18?0xc7b58a:0x66805b));colors.push(c.r,c.g,c.b);}geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));const idx=[];for(let y=0;y<94;y++)for(let x=0;x<120;x++){const a=y*121+x,b=a+1,c=a+121,d=c+1;const cx=(p.getX(a)+p.getX(d))/2,cz=(p.getZ(a)+p.getZ(d))/2;if(insideLand(cx,cz))idx.push(a,c,b,b,c,d);}geo.setIndex(idx);const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}));mesh.position.y=0;scene.add(mesh);}
function water(){const ocean=new THREE.Mesh(new THREE.PlaneGeometry(2600,2200),mat(0x176b88,.28,.18));ocean.rotation.x=-Math.PI/2;ocean.position.set(0,-1.2,0);scene.add(ocean);const island=new THREE.Mesh(new THREE.CylinderGeometry(115,130,5,48),mat(0x71845c));island.position.set(555,.2,245);scene.add(island);const beach=new THREE.Mesh(new THREE.CylinderGeometry(132,145,1.2,48),mat(0xc9b58d));beach.position.set(555,-.4,245);scene.add(beach);for(let i=0;i<24;i++){const a=i*Math.PI*2/24;tree(555+Math.cos(a)*90,245+Math.sin(a)*90,.9);}}
function building(x,z,w,d,h,color){const g=new THREE.Group();g.position.set(x,landHeight(x,z),z);scene.add(g);box(w,h,d,mat(color,.78,.08),0,h/2,0,g);box(w+.5,.35,d+.5,mat(0x3d4b50,.7,.12),0,h+.16,0,g);const rows=Math.min(12,Math.floor(h/2.8)),cols=Math.min(8,Math.floor(w/2.6));for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){const wx=-w/2+1+c*(w-2)/Math.max(1,cols-1),wy=1.5+r*(h-2.3)/Math.max(1,rows-1);box(.72,.95,.07,glassMat,wx,wy,d/2+.04,g);box(.72,.95,.07,glassMat,wx,wy,-d/2-.04,g);}colliders.push({x,z,hw:w/2+1.3,hd:d/2+1.3});}
function tree(x,z,s=1){const g=new THREE.Group();g.position.set(x,landHeight(x,z),z);scene.add(g);const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.18*s,.28*s,2.2*s,7),mat(0x725039));trunk.position.y=1.1*s;g.add(trunk);const crown=new THREE.Mesh(new THREE.SphereGeometry(1.25*s,8,7),mat(0x326847));crown.position.y=2.65*s;g.add(crown);}
function palm(x,z,s=1){const g=new THREE.Group();g.position.set(x,landHeight(x,z),z);scene.add(g);const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.12*s,.2*s,4*s,7),mat(0x856044));trunk.position.y=2*s;g.add(trunk);for(let i=0;i<7;i++){const leaf=new THREE.Mesh(new THREE.ConeGeometry(.24*s,3.2*s,5),mat(0x39734a));leaf.position.y=4*s;leaf.rotation.z=1.1;leaf.rotation.y=i*Math.PI*2/7;g.add(leaf);}}
function road(x,z,w,d){const y=landHeight(x,z)+.22;box(w,.16,d,roadMat,x,y,z);if(w>d){for(let xx=x-w/2+5;xx<x+w/2-3;xx+=13)box(4,.025,.16,mat(0xd8d2ae),xx,y+.1,z);}else{for(let zz=z-d/2+5;zz<z+d/2-3;zz+=13)box(.16,.025,4,mat(0xd8d2ae),x,y+.1,zz);}box(w+1,.1,1.5,sidewalkMat,x,y-.01,z+d/2+1);box(w+1,.1,1.5,sidewalkMat,x,y-.01,z-d/2-1);}
function roadNetwork(){for(let z=-390;z<=390;z+=105)road(0,z,1260,13);for(let x=-560;x<=560;x+=125)road(x,0,13,1030);road(0,-270,1400,24);road(0,270,1400,24);road(-410,0,20,1120);road(410,0,20,1120);for(let i=0;i<48;i++){const x=-620+i*26;box(8,.18,1.2,mat(0xdbc98c),x,landHeight(x,-270)+.32,-270);}}
function car(x,z,color){const g=new THREE.Group();g.position.set(x,landHeight(x,z),z);box(2.1,.7,4,mat(color,.38,.45),0,.75,0,g);box(1.6,.7,1.8,mat(0x203542,.24,.3),0,1.4,-.2,g);for(const sx of [-1,1])for(const sz of [-1.3,1.3]){const w=new THREE.Mesh(new THREE.CylinderGeometry(.37,.37,.2,12),mat(0x15191d));w.rotation.z=Math.PI/2;w.position.set(sx,.45,sz);g.add(w);}scene.add(g);}
function zone(cx,cz,rx,rz,spacing,minH,maxH,palette,skipRoads=true){for(let x=cx-rx;x<=cx+rx;x+=spacing)for(let z=cz-rz;z<=cz+rz;z+=spacing){if(!insideLand(x,z))continue;if(skipRoads&&(Math.abs((z+390)%105)<12||Math.abs((x+560)%125)<12))continue;const jitterX=Math.sin(x*12.7+z)*spacing*.22,jitterZ=Math.cos(z*8.3-x)*spacing*.22,w=spacing*.62+(Math.abs(Math.sin(x+z))*.2*spacing),d=spacing*.62+(Math.abs(Math.cos(x-z))*.2*spacing),h=minH+Math.abs(Math.sin(x*.13+z*.07))*(maxH-minH);building(x+jitterX,z+jitterZ,w,d,h,palette[Math.abs(Math.floor(x+z))%palette.length]);}}

function lakeAndRiver(){
  const lake=new THREE.Mesh(new THREE.CircleGeometry(112,64),new THREE.MeshStandardMaterial({color:0x287f98,roughness:.22,metalness:.12}));
  lake.rotation.x=-Math.PI/2;lake.scale.set(1.55,.72,1);lake.position.set(175,landHeight(175,-285)+.12,-285);scene.add(lake);
  const shore=new THREE.Mesh(new THREE.RingGeometry(111,119,64),mat(0xb9a77f));shore.rotation.x=-Math.PI/2;shore.scale.set(1.55,.72,1);shore.position.set(175,landHeight(175,-285)+.06,-285);scene.add(shore);
  const riverPts=[[-530,-390],[-500,-270],[-465,-145],[-420,-20],[-385,100],[-350,235],[-310,385]];
  for(let i=0;i<riverPts.length-1;i++){const [x1,z1]=riverPts[i],[x2,z2]=riverPts[i+1],dx=x2-x1,dz=z2-z1,len=Math.hypot(dx,dz),a=Math.atan2(dx,dz);const seg=box(18,.5,len,new THREE.MeshStandardMaterial({color:0x287f98,roughness:.24}), (x1+x2)/2,-.35,(z1+z2)/2);seg.rotation.y=a;}
  for(const z of [-90,65,235]){const x=-400+(z+90)*-.32;const bridge=box(31,1.1,12,mat(0x777c7d),x,landHeight(x,z)+2,z);bridge.rotation.y=-.25;for(let k=-1;k<=1;k++)box(1.1,2.2,12,mat(0x555e61),x+k*13,landHeight(x,z)+3.2,z);}
}
function transportAndLandmarks(){
  // International airport on the southern plain: runways, taxi lanes, apron and hangars.
  const airportX=-355,airportZ=420,ground=landHeight(airportX,airportZ);
  box(260,.22,30,mat(0x252b30),airportX,ground+.28,airportZ);
  box(205,.12,12,mat(0x41464a),airportX+12,ground+.42,airportZ+42);
  for(let i=-11;i<=11;i++)box(5,.035,.35,mat(0xe8e5d7),airportX+i*10,ground+.43,airportZ);
  for(let i=0;i<5;i++){const x=airportX-75+i*37;building(x,airportZ-48,29,22,11,0x8e9694);}
  // Port district: container yards, cranes, warehouses and piers.
  for(let i=0;i<7;i++){const x=365+i*27;for(let j=0;j<4;j++){const z=285+j*19;box(22,5,15,mat([0x9a5141,0x526f7c,0xb38a45,0x657b69][(i+j)%4]),x,landHeight(x,z)+2.5,z);}}
  for(let i=0;i<3;i++){const x=365+i*62,z=365;box(5,34,5,mat(0xd0a84f),x,landHeight(x,z)+17,z);box(34,2,2,mat(0xd0a84f),x+15,landHeight(x,z)+32,z);}
  for(let i=0;i<3;i++)box(12,.7,88,mat(0x716d62),460+i*22,landHeight(460,350),350);
  // Airfield/military compound in the northwest, visually distinct from the civilian airport.
  const baseX=-485,baseZ=-365;box(220,.2,22,mat(0x30383b),baseX,landHeight(baseX,baseZ)+.25,baseZ);
  for(let i=0;i<5;i++){building(baseX-70+(i%3)*68,baseZ-50+Math.floor(i/3)*60,34,25,8,0x777d70);}
  for(let i=0;i<8;i++)box(1.1,2.4,1.1,mat(0x59645c),baseX-105+i*30,landHeight(baseX,baseZ)+1.2,baseZ+75);
  // Rural towns and roadside services.
  for(const [cx,cz] of [[-80,-430],[300,-455],[470,80]])for(let i=0;i<8;i++){const x=cx+(i%4)*17-25,z=cz+Math.floor(i/4)*24;building(x,z,12,14,5+(i%3)*2,[0xb8a88b,0x8d927f,0xa68e70][i%3]);}
  for(const [x,z] of [[-245,180],[110,-125],[390,-40],[300,430]]){box(15,.18,13,mat(0x565b55),x,landHeight(x,z)+.2,z);box(9,4,8,mat(0xb8b09a),x,landHeight(x,z)+2.2,z);}
}
function railAndHighways(){
  // Freight rail corridor with sleepers, following a separate east-side industrial route.
  for(let i=0;i<58;i++){const z=-420+i*14,x=285+Math.sin(i*.11)*34;box(5,.12,.65,mat(0x514d47),x,landHeight(x,z)+.35,z);}
  for(const side of [-1,1]){for(let i=0;i<58;i++){const z=-420+i*14,x=285+Math.sin(i*.11)*34+side*1.2;box(.18,.18,14,mat(0x4d5558),x,landHeight(x,z)+.48,z);}}
  // Long diagonal expressway links the urban core, airport, port and northern towns.
  const links=[[-300,360,-180,180],[-180,180,-40,10],[-40,10,120,-160],[120,-160,320,-365],[120,120,360,220]];
  for(const [x1,z1,x2,z2] of links){const dx=x2-x1,dz=z2-z1,len=Math.hypot(dx,dz),angle=Math.atan2(dx,dz);const seg=box(18,.18,len,roadMat,(x1+x2)/2,landHeight((x1+x2)/2,(z1+z2)/2)+.25,(z1+z2)/2);seg.rotation.y=angle;const shoulder=box(22,.12,len,sidewalkMat,(x1+x2)/2,landHeight((x1+x2)/2,(z1+z2)/2)+.12,(z1+z2)/2);shoulder.rotation.y=angle;}
  // Overpasses at the busiest junctions.
  for(const [x,z] of [[-40,10],[120,-160],[120,120]]){box(34,1.1,16,mat(0x777d80),x,landHeight(x,z)+3,z);for(let s of [-1,1])box(2,3,2,mat(0x666d70),x+s*13,landHeight(x,z)+1.5,z);}
}
function beachesAndGreenbelt(){
  for(let i=0;i<34;i++){const z=-390+i*23,x=-650+Math.sin(i*.24)*22;if(insideLand(x,z)){box(18,.12,23,mat(0xcbb88e),x,landHeight(x,z)+.08,z);if(i%2===0)palm(x+9,z,.75);}}
  for(let i=0;i<42;i++){const x=-520+(i%7)*25,z=175+Math.floor(i/7)*28;if(insideLand(x,z))tree(x,z,.8+(i%3)*.1);}
}

function createWorld(){scene.background=new THREE.Color(0x91bdcf);scene.fog=new THREE.Fog(0x91bdcf,420,1350);scene.add(new THREE.HemisphereLight(0xe6f4ff,0x657052,2.1));const sun=new THREE.DirectionalLight(0xffe5bd,2.2);sun.position.set(-300,500,260);sun.castShadow=true;sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-220;sun.shadow.camera.right=220;sun.shadow.camera.top=220;sun.shadow.camera.bottom=-220;scene.add(sun);terrain();water();lakeAndRiver();roadNetwork();railAndHighways();transportAndLandmarks();beachesAndGreenbelt();
const city=[0x697d85,0x9a9c92,0x526c78,0xb4a48c,0x65736f,0x858078];zone(-65,-40,235,210,43,20,125,city);
const suburb=[0xb7aa91,0x9a9b8b,0x7f8d83,0xc0b7a5];zone(-390,60,180,250,35,5,17,suburb);zone(300,40,120,190,36,5,20,suburb);
const industrial=[0x777e7b,0x8e8b7f,0x69767a];zone(350,-300,190,105,55,9,28,industrial,false);
for(let i=0;i<90;i++){const x=-600+(i*71)%1120,z=-480+(i*113)%930;if(insideLand(x,z)&&Math.abs(x)>170&&Math.abs(z)>170)tree(x,z,.65+(i%4)*.12);}
for(let i=0;i<55;i++){const x=-80+i*8; palm(x,300+Math.sin(i*.2)*9,.8+(i%3)*.12);}
for(let i=0;i<35;i++){const x=410+(i%7)*15,z=-120+Math.floor(i/7)*25;if(insideLand(x,z))box(12,1,10,mat(0x8c8d80),x,landHeight(x,z)+.5,z);}
for(let i=0;i<5;i++){const z=-170+i*72;const boat=new THREE.Group();box(3,.7,8,mat(0xe8e6dc,.4,.2),0,.6,0,boat);box(2,.8,2.5,mat(0xffffff),0,1.25,-.7,boat);boat.position.set(470,-.2,z);scene.add(boat);}
car(-15,-5,0x9b3030);car(65,65,0x243c55);car(-125,85,0xd1c6a5);car(300,-210,0x25292e);cityStreetscape();}

function cityStreetscape(){
  // Streetlights along the principal avenues, with warm practical fixtures.
  const poleMat=mat(0x3b4547,.62,.55),lampMat=new THREE.MeshStandardMaterial({color:0xffe4ad,emissive:0xffc56b,emissiveIntensity:.7});
  function streetLight(x,z,rot=0){
    const y=landHeight(x,z)+.35,group=new THREE.Group();group.position.set(x,y,z);group.rotation.y=rot;scene.add(group);
    const pole=new THREE.Mesh(new THREE.CylinderGeometry(.09,.14,7,7),poleMat);pole.position.y=3.5;group.add(pole);
    const arm=box(2.2,.12,.12,poleMat,1,6.8,0,group);arm.rotation.z=-.08;
    const head=box(.55,.18,.34,lampMat,2,6.72,0,group);
    const base=new THREE.Mesh(new THREE.CylinderGeometry(.24,.28,.28,8),poleMat);base.position.y=.14;group.add(base);
  }
  for(let z=-360;z<=360;z+=70){streetLight(-64,z,Math.PI/2);streetLight(64,z,-Math.PI/2);}
  for(let x=-500;x<=500;x+=84){streetLight(x,-52,0);streetLight(x,52,Math.PI);}
  // Marked pedestrian crossings and traffic signals at the core intersections.
  const signalMat=mat(0x273237,.5,.55),redMat=new THREE.MeshStandardMaterial({color:0xff514b,emissive:0x7d100c}),greenMat=new THREE.MeshStandardMaterial({color:0x56d88a,emissive:0x164b2b});
  for(const [x,z] of [-185,-60,65,190].flatMap(x=>[-180,-75,30,135].map(z=>[x,z]))){
    const y=landHeight(x,z)+.34;
    for(let n=-4;n<=4;n++)box(1.4,.035,5.2,mat(0xe7e2d1),x+n*2.6,y,z+10);
    for(const side of [-1,1]){
      const sx=x+side*9,sz=z+9;
      const post=new THREE.Mesh(new THREE.CylinderGeometry(.09,.12,4.8,7),signalMat);post.position.set(sx,y+2.4,sz);scene.add(post);
      const housing=box(.42,1.15,.35,signalMat,sx,y+4.75,sz);
      const red=new THREE.Mesh(new THREE.SphereGeometry(.12,8,8),redMat);red.position.set(sx,y+5.02,sz+.2);scene.add(red);
      const green=new THREE.Mesh(new THREE.SphereGeometry(.12,8,8),greenMat);green.position.set(sx,y+4.55,sz+.2);scene.add(green);
    }
  }
  // Small urban parks, sports courts and a waterfront promenade.
  const parkMat=mat(0x47764f),pathMat=mat(0xc3b99c),courtMat=mat(0x456b78);
  for(const [cx,cz] of [[-310,-190],[500,160],[-255,420],[80,-500]]){
    box(58,.22,48,parkMat,cx,landHeight(cx,cz)+.12,cz);
    for(let k=-2;k<=2;k++){tree(cx+k*10,cz-14,.72);tree(cx+k*10,cz+14,.72);}
    box(2,.12,42,pathMat,cx,landHeight(cx,cz)+.26,cz);
    box(44,.12,2,pathMat,cx,landHeight(cx,cz)+.26,cz);
  }
  box(36,.2,22,courtMat,500,landHeight(500,160)+.24,160);
  for(let x=-17;x<=17;x+=17)box(.25,.04,22,mat(0xe6e2d4),500+x,landHeight(500,160)+.37,160);
  // Coastal promenade with regularly spaced palms and benches.
  for(let i=0;i<22;i++){
    const x=-340+i*31,z=500+Math.sin(i*.2)*5;
    if(insideLand(x,z)){palm(x,z,.85);box(3,.65,.65,mat(0x6d5845),x+5,landHeight(x,z)+.55,z);}
  }
}
const mapState={open:false,elapsed:0,waypoint:null};
function setupWorldMap(){
  const mini=document.querySelector('#mini-map'),full=document.querySelector('#world-map'),miniCanvas=document.querySelector('#mini-map-canvas'),fullCanvas=document.querySelector('#world-map-canvas');
  const openBtn=document.querySelector('#map-open'),closeBtn=document.querySelector('#map-close');
  if(!mini||!full||!miniCanvas||!fullCanvas)return;
  function paint(ctx,w,h,large){
    ctx.clearRect(0,0,w,h);ctx.fillStyle='#102c37';ctx.fillRect(0,0,w,h);
    const pad=large?34:8,scale=Math.min((w-pad*2)/1500,(h-pad*2)/1180),ox=(w-1500*scale)/2,oy=(h-1180*scale)/2;
    const X=x=>ox+(x+750)*scale,Y=z=>oy+(z+590)*scale;
    ctx.fillStyle='#b4aa83';ctx.beginPath();ctx.moveTo(X(-750),Y(-590));
    for(let a=0;a<=Math.PI*2+.05;a+=.035){const xx=-120+720*Math.cos(a)*(1+.035*Math.sin(a*7)+.018*Math.sin(a*17)),zz=555*Math.sin(a)*(1+.035*Math.sin(a*7)+.018*Math.sin(a*17));ctx.lineTo(X(xx),Y(zz));}ctx.closePath();ctx.fill();
    ctx.save();ctx.globalAlpha=.24;ctx.fillStyle='#9c9c83';ctx.beginPath();ctx.ellipse(X(-65),Y(-40),250*scale,220*scale,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#698b73';ctx.beginPath();ctx.ellipse(X(-390),Y(60),185*scale,255*scale,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#7d8a83';ctx.beginPath();ctx.ellipse(X(350),Y(-300),195*scale,110*scale,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#c3a276';ctx.beginPath();ctx.ellipse(X(-355),Y(420),115*scale,85*scale,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#b58d70';ctx.beginPath();ctx.ellipse(X(430),Y(330),135*scale,100*scale,0,0,Math.PI*2);ctx.fill();ctx.restore();
    ctx.fillStyle='#347f91';ctx.beginPath();ctx.ellipse(X(175),Y(-285),112*1.55*scale,112*.72*scale,0,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#367f91';ctx.lineWidth=Math.max(2,large?7:2.5);ctx.lineCap='round';ctx.beginPath();const river=[[-530,-390],[-500,-270],[-465,-145],[-420,-20],[-385,100],[-350,235],[-310,385]];river.forEach(([x,z],n)=>n?ctx.lineTo(X(x),Y(z)):ctx.moveTo(X(x),Y(z)));ctx.stroke();
    function roadLine(points,width,color){ctx.strokeStyle=color;ctx.lineWidth=Math.max(width*scale,large?3:1.2);ctx.beginPath();points.forEach(([x,z],n)=>n?ctx.lineTo(X(x),Y(z)):ctx.moveTo(X(x),Y(z)));ctx.stroke();}
    ctx.lineCap='square';for(let z=-390;z<=390;z+=105)roadLine([[-630,z],[630,z]],13,'#424b4c');for(let x=-560;x<=560;x+=125)roadLine([[x,-515],[x,515]],13,'#424b4c');
    roadLine([[-700,-270],[700,-270]],24,'#343d40');roadLine([[-700,270],[700,270]],24,'#343d40');
    roadLine([[-300,360],[-180,180],[-40,10],[120,-160],[320,-365]],18,'#303a3c');
    roadLine([[120,120],[360,220]],18,'#303a3c');
    ctx.fillStyle='#596f61';ctx.fillRect(X(-300),Y(-450),140*scale,100*scale);
    function label(t,x,z){ctx.font=large?'bold 13px system-ui':'bold 7px system-ui';ctx.textAlign='center';ctx.fillStyle='#18313a';ctx.fillText(t,X(x),Y(z));}
    label('NORTH BAY',-130,-490);label('WESTSIDE',-410,40);label('DOWNTOWN',-65,-40);label('INDUSTRIAL',360,-310);label('AIRPORT',-355,420);label('PORT',445,340);label('OLD TOWN',300,-455);
    function poi(x,z,color,tag){ctx.fillStyle=color;ctx.beginPath();ctx.arc(X(x),Y(z),large?5:2.5,0,Math.PI*2);ctx.fill();if(large){ctx.font='bold 10px system-ui';ctx.textAlign='left';ctx.fillStyle='#10252d';ctx.fillText(tag,X(x)+8,Y(z)+3);}}
    poi(-355,420,'#e9a94d','INTERNATIONAL AIRPORT');poi(445,340,'#df765b','HARBOUR');poi(-485,-365,'#b6c5b5','AIRFIELD');poi(175,-285,'#4b9caf','LAKE');
    if(mapState.waypoint){const wx=X(mapState.waypoint.x),wz=Y(mapState.waypoint.z);if(playerRoot){ctx.save();ctx.strokeStyle='#f4c95d';ctx.lineWidth=large?2.5:1.2;ctx.setLineDash(large?[7,5]:[3,3]);ctx.beginPath();ctx.moveTo(X(playerRoot.position.x),Y(playerRoot.position.z));ctx.lineTo(wx,wz);ctx.stroke();ctx.restore();}ctx.strokeStyle='#172a2e';ctx.lineWidth=2;ctx.fillStyle='#ffd45e';ctx.beginPath();ctx.arc(wx,wz,large?8:4,0,Math.PI*2);ctx.fill();ctx.stroke();if(large){ctx.font='bold 10px system-ui';ctx.textAlign='left';ctx.fillStyle='#10252d';ctx.fillText('WAYPOINT',wx+11,wz-8);}}
    if(playerRoot){ctx.fillStyle='#ffdb65';ctx.strokeStyle='#182a2d';ctx.lineWidth=2;ctx.beginPath();ctx.arc(X(playerRoot.position.x),Y(playerRoot.position.z),large?8:4,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.save();ctx.translate(X(playerRoot.position.x),Y(playerRoot.position.z));ctx.rotate(-playerRoot.rotation.y);ctx.fillStyle='#fff3b0';ctx.beginPath();ctx.moveTo(0,-(large?17:8));ctx.lineTo(large?6:3,large?7:3);ctx.lineTo(large?-6:-3,large?7:3);ctx.closePath();ctx.fill();ctx.restore();}
    if(large){ctx.font='bold 11px system-ui';ctx.fillStyle='#10252d';ctx.textAlign='left';ctx.fillText('COASTAL REGION  /  NORTH UP',22,24);ctx.textAlign='right';ctx.fillText('YOU ARE HERE',w-22,h-20);}
  }
  function resizeAndPaint(){
    const dpr=Math.min(window.devicePixelRatio||1,2);
    for(const [canvas,large] of [[miniCanvas,false],[fullCanvas,true]]){const rect=canvas.getBoundingClientRect();if(!rect.width||!rect.height)continue;const pixelWidth=Math.round(rect.width*dpr),pixelHeight=Math.round(rect.height*dpr);if(canvas.width!==pixelWidth||canvas.height!==pixelHeight){canvas.width=pixelWidth;canvas.height=pixelHeight;}const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);paint(ctx,rect.width,rect.height,large);}
  }
  function toggle(show){mapState.open=show;full.hidden=!show;openBtn.setAttribute('aria-expanded',String(show));if(show)requestAnimationFrame(resizeAndPaint);}
  openBtn.addEventListener('click',()=>toggle(true));closeBtn.addEventListener('click',()=>toggle(false));
  full.addEventListener('click',e=>{if(e.target===full)toggle(false);});
  fullCanvas.addEventListener('click',e=>{const r=fullCanvas.getBoundingClientRect(),w=r.width,h=r.height,pad=34,scale=Math.min((w-pad*2)/1500,(h-pad*2)/1180),ox=(w-1500*scale)/2,oy=(h-1180*scale)/2;const x=(e.clientX-r.left-ox)/scale-750,z=(e.clientY-r.top-oy)/scale-590;if(x>=-750&&x<=750&&z>=-590&&z<=590){mapState.waypoint={x,z};const chip=document.querySelector('#waypoint-chip');chip.hidden=false;chip.textContent='WAYPOINT SET  •  '+Math.round(Math.hypot(x-(playerRoot?.position.x||0),z-(playerRoot?.position.z||0)))+' M AWAY';resizeAndPaint();}});

  addEventListener('keydown',e=>{if(e.key==='Escape')toggle(false);if(e.key.toLowerCase()==='m')toggle(!mapState.open);});
  addEventListener('resize',resizeAndPaint);resizeAndPaint();
  return ()=>{mapState.elapsed+=1;resizeAndPaint();const chip=document.querySelector('#waypoint-chip');if(mapState.waypoint&&playerRoot){const d=Math.round(Math.hypot(mapState.waypoint.x-playerRoot.position.x,mapState.waypoint.z-playerRoot.position.z));chip.hidden=false;chip.textContent='WAYPOINT  •  '+d+' M AWAY';}};
}

function createPlayer(){
  playerRoot=new THREE.Group();
  playerRoot.position.set(-15,landHeight(-15,-5),-5);
  scene.add(playerRoot);
  const loader=new GLTFLoader();
  loader.load(PLAYER_MODEL_URL,(gltf)=>{
    const avatar=gltf.scene;
    avatar.scale.setScalar(1);
    avatar.traverse((node)=>{if(node.isMesh){node.castShadow=true;node.receiveShadow=true;node.frustumCulled=true;}});
    playerRoot.add(avatar);
    playerMixer=new THREE.AnimationMixer(avatar);
    const idle=gltf.animations.find(a=>/idle/i.test(a.name));
    const walk=gltf.animations.find(a=>/walk/i.test(a.name));
    if(idle){playerIdleAction=playerMixer.clipAction(idle);playerIdleAction.play();}
    if(walk){playerWalkAction=playerMixer.clipAction(walk);}
    // Real pedestrians use the same textured, rigged character asset.
    const pedestrianSpots=[[-31,-10],[24,10],[48,-10],[-58,10]];
    pedestrianSpots.forEach((spot,index)=>{
      const npc=cloneSkinnedModel(gltf.scene);
      npc.scale.setScalar(1);
      npc.position.set(spot[0],landHeight(spot[0],spot[1]),spot[1]);
      npc.rotation.y=[Math.PI,0,Math.PI/2,-Math.PI/2][index];
      npc.traverse((node)=>{if(node.isMesh){node.castShadow=true;node.receiveShadow=true;}});
      scene.add(npc);
      const mixer=new THREE.AnimationMixer(npc);
      const npcIdle=gltf.animations.find(a=>/idle/i.test(a.name));
      if(npcIdle)mixer.clipAction(npcIdle).play();
      characterMixers.push(mixer);
    });
  },undefined,(err)=>{
    console.error('Realistic character model failed to load',err);
    errorBox.hidden=false;
    errorBox.textContent='The realistic character could not load. Check your connection and reload.';
  });
}
function setupControls(){const joy=document.querySelector('#joystick'),stick=document.querySelector('#stick');let active=null;const max=34;function update(e){const r=joy.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),len=Math.hypot(dx,dy),s=len>max?max/len:1,x=dx*s,y=dy*s;stick.style.transform='translate('+x+'px,'+y+'px)';moveX=x/max;moveY=y/max;}joy.addEventListener('pointerdown',e=>{e.preventDefault();active=e.pointerId;joy.setPointerCapture(active);update(e);});joy.addEventListener('pointermove',e=>{if(e.pointerId===active)update(e);});function release(e){if(e.pointerId===active){active=null;moveX=moveY=0;stick.style.transform='translate(0,0)';}}joy.addEventListener('pointerup',release);joy.addEventListener('pointercancel',release);document.querySelector('#jump').addEventListener('pointerdown',e=>{e.preventDefault();if(grounded){jumpVelocity=7;grounded=false;}});document.querySelector('#reset').addEventListener('click',()=>{playerRoot.position.set(-15,landHeight(-15,-5),-5);playerRoot.rotation.y=0;});}
function collides(x,z){return colliders.some(c=>Math.abs(x-c.x)<c.hw+.5&&Math.abs(z-c.z)<c.hd+.5);}
let mapPainter=null,mapPaintClock=0;
function animate(){
  requestAnimationFrame(animate);
  const dt=Math.min(clock.getDelta(),.04);
  if(playerRoot){
    const dir=new THREE.Vector3(moveX,0,-moveY);
    const moving=dir.lengthSq()>.01;
    if(moving){
      dir.normalize();
      playerRoot.rotation.y=THREE.MathUtils.lerp(playerRoot.rotation.y,Math.atan2(dir.x,dir.z),.18);
      const nx=playerRoot.position.x+dir.x*5.2*dt,nz=playerRoot.position.z+dir.z*5.2*dt;
      if(!collides(nx,playerRoot.position.z)&&insideLand(nx,playerRoot.position.z))playerRoot.position.x=nx;
      if(!collides(playerRoot.position.x,nz)&&insideLand(playerRoot.position.x,nz))playerRoot.position.z=nz;
    }
    if(moving!==wasMoving){
      const from=wasMoving?playerWalkAction:playerIdleAction;
      const to=moving?playerWalkAction:playerIdleAction;
      if(to){to.reset().fadeIn(.18).play();}
      if(from)from.fadeOut(.18);
      wasMoving=moving;
    }
    if(playerMixer)playerMixer.update(dt);
    characterMixers.forEach(m=>m.update(dt));
    if(!grounded||playerRoot.position.y>landHeight(playerRoot.position.x,playerRoot.position.z)){
      jumpVelocity-=18*dt;playerRoot.position.y+=jumpVelocity*dt;
      if(playerRoot.position.y<=landHeight(playerRoot.position.x,playerRoot.position.z)){
        playerRoot.position.y=landHeight(playerRoot.position.x,playerRoot.position.z);jumpVelocity=0;grounded=true;
      }
    }
    const target=new THREE.Vector3(playerRoot.position.x,playerRoot.position.y+1.45,playerRoot.position.z);
    const offset=new THREE.Vector3(0,2.55,-5.4).applyAxisAngle(new THREE.Vector3(0,1,0),playerRoot.rotation.y);
    camera.position.lerp(target.clone().add(offset),.12);
    camera.lookAt(target);
  }
  mapPaintClock+=dt;if(mapPainter&&mapPaintClock>.12){mapPainter();mapPaintClock=0;}renderer.render(scene,camera);
}
try{renderer=new THREE.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.35));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.setSize(innerWidth,innerHeight,false);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;scene=new THREE.Scene();camera=new THREE.PerspectiveCamera(62,innerWidth/innerHeight,.1,2200);camera.position.set(0,12,35);clock=new THREE.Clock();createWorld();createPlayer();setupControls();mapPainter=setupWorldMap();addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight,false);});if('serviceWorker'in navigator)addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}));setTimeout(()=>loading.classList.add('done'),900);animate();}catch(e){console.error(e);errorBox.hidden=false;errorBox.textContent='3D world failed to start. Reload in a recent version of Safari. '+e.message;loading.classList.add('done');}
