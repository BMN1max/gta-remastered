/* GTA Remastered — lightweight 2D top-down build.
   No WebGL, Three.js, external models, or remote runtime imports. */
(()=>{
'use strict';
const canvas=document.querySelector('#game-canvas'),ctx=canvas.getContext('2d',{alpha:false});
const loading=document.querySelector('#loading'),errorBox=document.querySelector('#error');
const mini=document.querySelector('#mini-map-canvas'),miniCtx=mini.getContext('2d');
const full=document.querySelector('#world-map'),fullCanvas=document.querySelector('#world-map-canvas'),fullCtx=fullCanvas.getContext('2d');
const W=1500,H=1180,player={x:-15,z:-5,angle:0},keys=new Set();
let moveX=0,moveY=0,sprint=false,last=0,waypoint=null,mapOpen=false;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const land=(x,z)=>Math.pow((x+120)/720,2)+Math.pow(z/555,2)<1;
const districts=[
 {name:'WESTSIDE',x:-410,z:60,rx:180,rz:250,color:'#aeb49a'},
 {name:'DOWNTOWN',x:-65,z:-40,rx:240,rz:210,color:'#a9a58e'},
 {name:'INDUSTRIAL',x:350,z:-300,rx:190,rz:105,color:'#929b96'},
 {name:'AIRPORT',x:-355,z:420,rx:120,rz:85,color:'#c2a77d'},
 {name:'HARBOUR',x:430,z:330,rx:140,rz:105,color:'#b99b7d'},
 {name:'NORTH BAY',x:-130,z:-490,rx:170,rz:65,color:'#a9b9a5'}
];
const roads=[];
for(let z=-390;z<=390;z+=105)roads.push({x:0,z,w:1260,h:13});
for(let x=-560;x<=560;x+=125)roads.push({x,z:0,w:13,h:1030});
roads.push({x:0,z:-270,w:1400,h:24},{x:0,z:270,w:1400,h:24},{x:-410,z:0,w:20,h:1120},{x:410,z:0,w:20,h:1120});
const blocks=[];
for(let x=-650;x<=650;x+=42)for(let z=-510;z<=510;z+=38){
 if(!land(x,z)||Math.abs((z+390)%105)<12||Math.abs((x+560)%125)<12)continue;
 if(Math.hypot(x-175,(z+285)*1.4)<145||Math.hypot(x+355,z-420)<90||Math.hypot(x-430,z-330)<100)continue;
 const n=Math.abs(Math.sin(x*.13+z*.07)),w=22+n*13,h=18+Math.abs(Math.cos(x-z))*12;
 blocks.push({x:x+Math.sin(z+x)*5,z:z+Math.cos(x-z)*4,w,h,color:['#b7aa91','#a79c8c','#c1b69e','#89958f','#b7b0a0'][Math.abs(Math.floor(x+z))%5]});
}
const parks=[[-310,-190],[500,160],[-255,420],[80,-500]];
function roundedRect(c,x,y,w,h,r){c.beginPath();c.roundRect(x,y,w,h,r);}
function drawWorld(c,scale,ox,oy,detail=true){
 const X=x=>ox+(x+750)*scale,Y=z=>oy+(z+590)*scale;
 c.fillStyle='#276f82';c.fillRect(ox,oy,1500*scale,1180*scale);
 c.fillStyle='#c7b98f';c.beginPath();
 for(let a=0;a<=Math.PI*2+.04;a+=.025){const x=-120+720*Math.cos(a)*(1+.035*Math.sin(a*7)+.018*Math.sin(a*17)),z=555*Math.sin(a)*(1+.035*Math.sin(a*7)+.018*Math.sin(a*17));if(a===0)c.moveTo(X(x),Y(z));else c.lineTo(X(x),Y(z));}
 c.closePath();c.fill();
 c.save();c.beginPath();c.ellipse(X(175),Y(-285),112*1.55*scale,112*.72*scale,0,0,Math.PI*2);c.fillStyle='#36889a';c.fill();
 c.strokeStyle='#347f91';c.lineWidth=Math.max(2,3*scale);c.beginPath();[[-530,-390],[-500,-270],[-465,-145],[-420,-20],[-385,100],[-350,235],[-310,385]].forEach(([x,z],i)=>i?c.lineTo(X(x),Y(z)):c.moveTo(X(x),Y(z)));c.stroke();c.restore();
 parks.forEach(([x,z])=>{c.fillStyle='#71916a';roundedRect(c,X(x-28),Y(z-23),56*scale,46*scale,5*scale);c.fill();if(detail){for(let n=0;n<5;n++){c.fillStyle='#426f4e';c.beginPath();c.arc(X(x-20+n*10),Y(z-14+(n%2)*27),3.5*scale,0,Math.PI*2);c.fill();}}});
 // Roads with pale shoulders and dashed centre lines.
 roads.forEach(r=>{c.fillStyle='#d0c6a8';c.fillRect(X(r.x-r.w/2-2),Y(r.z-r.h/2-2),r.w*scale+4*scale,r.h*scale+4*scale);c.fillStyle='#485052';c.fillRect(X(r.x-r.w/2),Y(r.z-r.h/2),r.w*scale,r.h*scale);if(detail&&scale>.22){c.strokeStyle='#d6c99f';c.lineWidth=Math.max(1,1.2*scale);c.setLineDash([8*scale,8*scale]);c.beginPath();if(r.w>r.h){c.moveTo(X(r.x-r.w/2),Y(r.z));c.lineTo(X(r.x+r.w/2),Y(r.z));}else{c.moveTo(X(r.x),Y(r.z-r.h/2));c.lineTo(X(r.x),Y(r.z+r.h/2));}c.stroke();c.setLineDash([]);}});
 // Flat building footprints: deliberately 2D, no perspective or 3D geometry.
 blocks.forEach(b=>{c.fillStyle='#756f63';c.fillRect(X(b.x-b.w/2+2),Y(b.z-b.h/2+3),b.w*scale,b.h*scale);c.fillStyle=b.color;c.fillRect(X(b.x-b.w/2),Y(b.z-b.h/2),b.w*scale,b.h*scale);if(detail&&scale>.3){c.fillStyle='#d8cbb1';c.fillRect(X(b.x-b.w/2+3),Y(b.z-b.h/2+3),Math.max(1,(b.w-6)*scale),Math.max(1,2*scale));}});
 // Airport runway and harbour docks.
 c.fillStyle='#333b3d';c.fillRect(X(-485),Y(405),260*scale,30*scale);c.fillStyle='#e5dfc8';for(let i=0;i<11;i++)c.fillRect(X(-475+i*22),Y(419),12*scale,1.5*scale);
 c.fillStyle='#6c7775';for(let i=0;i<7;i++){c.fillRect(X(365+i*27),Y(290),19*scale,45*scale);c.fillStyle=i%2?'#c28d58':'#718d91';c.fillRect(X(365+i*27),Y(290),19*scale,45*scale);}
 // District names and points of interest.
 if(scale>.18){c.textAlign='center';c.font='900 '+Math.max(7,11*scale)+'px system-ui';districts.forEach(d=>{c.fillStyle='#273c3a';c.fillText(d.name,X(d.x),Y(d.z));});}
 if(waypoint){c.strokeStyle='#ffd15d';c.lineWidth=Math.max(1.5,2.5*scale);c.setLineDash([7*scale,5*scale]);c.beginPath();c.moveTo(X(player.x),Y(player.z));c.lineTo(X(waypoint.x),Y(waypoint.z));c.stroke();c.setLineDash([]);c.fillStyle='#ffd15d';c.strokeStyle='#253337';c.lineWidth=2;c.beginPath();c.arc(X(waypoint.x),Y(waypoint.z),Math.max(4,8*scale),0,Math.PI*2);c.fill();c.stroke();}
 const px=X(player.x),py=Y(player.z),rad=Math.max(4,8*scale);
 c.save();c.translate(px,py);c.rotate(player.angle);c.fillStyle='#ffdc6a';c.strokeStyle='#172a2d';c.lineWidth=Math.max(1,2*scale);c.beginPath();c.arc(0,0,rad,0,Math.PI*2);c.fill();c.stroke();c.fillStyle='#fff4c5';c.beginPath();c.moveTo(0,-rad*1.8);c.lineTo(rad*.7,rad*.65);c.lineTo(-rad*.7,rad*.65);c.closePath();c.fill();c.restore();
}
function resize(){
 const dpr=Math.min(devicePixelRatio||1,1.5);
 for(const el of [canvas,mini,fullCanvas]){const r=el.getBoundingClientRect();if(!r.width||!r.height)continue;const w=Math.round(r.width*dpr),h=Math.round(r.height*dpr);if(el.width!==w||el.height!==h){el.width=w;el.height=h;}}
}
function paintMain(){
 const dpr=Math.min(devicePixelRatio||1,1.5),w=canvas.width/dpr,h=canvas.height/dpr;
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#276f82';ctx.fillRect(0,0,w,h);
 const scale=Math.max(w/560,h/440),ox=w/2-(player.x+750)*scale,oy=h/2-(player.z+590)*scale;
 drawWorld(ctx,scale,ox,oy,true);
 // A small location label is kept readable on mobile.
 ctx.fillStyle='#102b35cc';roundedRect(ctx,12,h-43,138,29,9);ctx.fill();ctx.fillStyle='#fff';ctx.font='800 9px system-ui';ctx.textAlign='left';ctx.fillText('COASTAL REGION  •  2D',22,h-25);
}
function paintMini(){
 const dpr=Math.min(devicePixelRatio||1,1.5),w=mini.width/dpr,h=mini.height/dpr,pad=4,scale=Math.min((w-pad*2)/1500,(h-pad*2)/1180),ox=(w-1500*scale)/2,oy=(h-1180*scale)/2;
 miniCtx.setTransform(dpr,0,0,dpr,0,0);drawWorld(miniCtx,scale,ox,oy,false);
}
function paintFull(){
 const dpr=Math.min(devicePixelRatio||1,1.5),w=fullCanvas.width/dpr,h=fullCanvas.height/dpr,pad=25,scale=Math.min((w-pad*2)/1500,(h-pad*2)/1180),ox=(w-1500*scale)/2,oy=(h-1180*scale)/2;
 fullCtx.setTransform(dpr,0,0,dpr,0,0);drawWorld(fullCtx,scale,ox,oy,false);
}
function updateWaypointChip(){const chip=document.querySelector('#waypoint-chip');if(!waypoint){chip.hidden=true;return;}chip.hidden=false;chip.textContent='WAYPOINT  •  '+Math.round(Math.hypot(waypoint.x-player.x,waypoint.z-player.z))+' M AWAY';}
function setMap(show){mapOpen=show;full.hidden=!show;document.querySelector('#map-open').setAttribute('aria-expanded',String(show));if(show)paintFull();}
function tick(t){
 const dt=Math.min((t-last)/1000||0,.05);last=t;
 let x=moveX,y=moveY;
 if(keys.has('ArrowLeft')||keys.has('a'))x-=1;if(keys.has('ArrowRight')||keys.has('d'))x+=1;
 if(keys.has('ArrowUp')||keys.has('w'))y-=1;if(keys.has('ArrowDown')||keys.has('s'))y+=1;
 const len=Math.hypot(x,y);if(len>.08){x/=Math.max(1,len);y/=Math.max(1,len);const speed=sprint||keys.has('Shift')?230:145;const nx=clamp(player.x+x*speed*dt,-690,690),nz=clamp(player.z+y*speed*dt,-540,540);if(land(nx,nz)){player.x=nx;player.z=nz;}player.angle=Math.atan2(x,-y);}
 paintMain();paintMini();if(mapOpen)paintFull();updateWaypointChip();requestAnimationFrame(tick);
}
function setupJoystick(){
 const joy=document.querySelector('#joystick'),stick=document.querySelector('#stick');let active=null;const max=34;
 function update(e){const r=joy.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),len=Math.hypot(dx,dy),s=len>max?max/len:1,x=dx*s,y=dy*s;stick.style.transform='translate('+x+'px,'+y+'px)';moveX=x/max;moveY=y/max;}
 joy.addEventListener('pointerdown',e=>{e.preventDefault();active=e.pointerId;joy.setPointerCapture(active);update(e);});
 joy.addEventListener('pointermove',e=>{if(e.pointerId===active)update(e);});
 function release(e){if(e.pointerId===active){active=null;moveX=moveY=0;stick.style.transform='translate(0,0)';}}
 joy.addEventListener('pointerup',release);joy.addEventListener('pointercancel',release);
}
function start(){
 setupJoystick();
 addEventListener('keydown',e=>{keys.add(e.key);if(e.key.toLowerCase()==='m')setMap(!mapOpen);if(e.key==='Escape')setMap(false);});
 addEventListener('keyup',e=>keys.delete(e.key));addEventListener('blur',()=>keys.clear());
 const sprintBtn=document.querySelector('#jump');sprintBtn.textContent='RUN';sprintBtn.addEventListener('pointerdown',e=>{e.preventDefault();sprint=true;});['pointerup','pointercancel','pointerleave'].forEach(ev=>sprintBtn.addEventListener(ev,()=>sprint=false));
 document.querySelector('#reset').addEventListener('click',()=>{player.x=-15;player.z=-5;player.angle=0;waypoint=null;});
 document.querySelector('#map-open').addEventListener('click',()=>setMap(true));document.querySelector('#map-close').addEventListener('click',()=>setMap(false));
 fullCanvas.addEventListener('click',e=>{const r=fullCanvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,1.5),w=r.width,h=r.height,pad=25,scale=Math.min((w-pad*2)/1500,(h-pad*2)/1180),ox=(w-1500*scale)/2,oy=(h-1180*scale)/2;const x=(e.clientX-r.left-ox)/scale-750,z=(e.clientY-r.top-oy)/scale-590;if(x>=-750&&x<=750&&z>=-590&&z<=590){waypoint={x,z};setMap(false);}});
 addEventListener('resize',()=>{resize();paintMain();paintMini();if(mapOpen)paintFull();});
 resize();paintMain();paintMini();loading.classList.add('done');requestAnimationFrame(tick);
}
try{start();}catch(err){console.error(err);errorBox.hidden=false;errorBox.textContent='The game could not start: '+err.message;loading.classList.add('done');}
})();