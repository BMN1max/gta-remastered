/* Deterministic, frame-rate independent starter vehicle dynamics.
   Forward speed is negative in the existing Leonida world coordinate system. */
export const VEHICLE_TUNING=Object.freeze({massKg:1480,wheelbaseM:2.72,maxForwardMps:55.6,maxReverseMps:11.1,serviceBrakeMps2:10.5,handbrakeMps2:17,rollingDrag:.018,engineIdleRpm:850,engineRedlineRpm:6500,maxSteerRad:.55});
export function createVehicleState(){return{speed:0,steer:0,rpm:850,gear:'P',selectedGear:'D',engineOn:true};}
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
export function stepVehicle(state,input={}){const dt=clamp(Number(input.dt)||0,0,.05);if(!dt)return{...state,yawDelta:0};const accelerator=clamp(Number(input.accelerator)||0,0,1),brake=clamp(Number(input.brake)||0,0,1),steerInput=clamp(Number(input.steer)||0,-1,1),selected=['P','R','N','D'].includes(input.gear)?input.gear:state.selectedGear||'D';let speed=Number(state.speed)||0;
if(brake>0||selected==='P'||input.handbrake){const decel=input.handbrake?17:10.5*Math.max(brake,selected==='P'?1:0);speed=Math.sign(speed)*Math.max(0,Math.abs(speed)-decel*dt);}
else if(selected==='D'||selected==='R'){const direction=selected==='D'?-1:1,sameDirection=Math.sign(speed)===direction||Math.abs(speed)<.08;if(accelerator>0&&sameDirection){const limit=selected==='D'?55.6:11.1,ratio=Math.min(1,Math.abs(speed)/limit),accel=(selected==='D'?7.8:4.2)*(1-ratio*(selected==='D'?.72:.7));speed+=direction*accel*accelerator*dt;}else if(accelerator>0&&!sameDirection)speed=Math.sign(speed)*Math.max(0,Math.abs(speed)-10.5*dt);else speed*=Math.max(0,1-.018*60*dt);}else speed*=Math.max(0,1-.018*60*dt);
speed=clamp(speed,-55.6,11.1);const speedMps=Math.abs(speed),steer=state.steer+(steerInput-state.steer)*(1-Math.exp(-7*dt)),yawRate=Math.tan(steer*.55)*speed/2.72;
const gear=speedMps<.2?selected:selected==='R'?'R':selected==='N'?'N':String(speedMps<8?1:speedMps<16?2:speedMps<25?3:speedMps<36?4:speedMps<47?5:6),ratio=speedMps/(selected==='R'?11.1:55.6),rpm=selected==='P'||selected==='N'?850:clamp(850+accelerator*4200+ratio*2600,850,6500);
return{speed,steer,rpm,gear,selectedGear:selected,engineOn:state.engineOn!==false,yawDelta:yawRate*dt};}
