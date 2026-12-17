import assert from 'node:assert/strict';
import {createVehicleState,stepVehicle} from '../vehicle-dynamics.js';
const run=(state,input,seconds,hz=60)=>{const dt=1/hz;for(let i=0;i<seconds*hz;i++)state=stepVehicle(state,{...input,dt});return state;};
const d=run(createVehicleState(),{gear:'D',accelerator:1},4);assert.ok(d.speed < -8);assert.ok(d.rpm>850);
const a=run(createVehicleState(),{gear:'D',accelerator:1},8),b=run(createVehicleState(),{gear:'D',accelerator:1},8,30);assert.ok(Math.abs(a.speed-b.speed)<.5);
assert.ok(Math.abs(run(a,{gear:'D',brake:1},2).speed)<Math.abs(a.speed));
const r=run(createVehicleState(),{gear:'R',accelerator:1},2);assert.ok(r.speed>0&&r.gear==='R');
assert.ok(Math.abs(run(a,{gear:'N'},1).speed)<Math.abs(a.speed));assert.ok(Math.abs(run(a,{gear:'P'},5).speed)<.2);
console.log('vehicle dynamics: 7 assertions passed');
