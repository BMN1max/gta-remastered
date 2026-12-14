/* Original procedural audio starter pack. All sounds are synthesized locally; no third-party game audio. */
export function createGameAudio(){
 let ctx=null,master=null,ambient=null,engineOsc=null,engineGain=null,stepTimer=0,unlocked=false;
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 function tone(freq,duration,type='sine',volume=.08,slide=0){
  if(!ctx||!master)return;
  const o=ctx.createOscillator(),g=ctx.createGain(),now=ctx.currentTime;
  o.type=type;o.frequency.setValueAtTime(freq,now);if(slide)o.frequency.exponentialRampToValueAtTime(Math.max(25,freq+slide),now+duration);
  g.gain.setValueAtTime(.0001,now);g.gain.exponentialRampToValueAtTime(volume,now+.012);g.gain.exponentialRampToValueAtTime(.0001,now+duration);
  o.connect(g);g.connect(master);o.start(now);o.stop(now+duration+.03);
 }
 function noise(duration,volume=.035,filter=900){
  if(!ctx||!master)return;
  const n=Math.max(1,Math.floor(ctx.sampleRate*duration)),buf=ctx.createBuffer(1,n,ctx.sampleRate),data=buf.getChannelData(0);
  for(let i=0;i<n;i++)data[i]=(Math.random()*2-1)*(1-i/n);
  const src=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain();src.buffer=buf;f.type='lowpass';f.frequency.value=filter;
  g.gain.setValueAtTime(volume,ctx.currentTime);g.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+duration);
  src.connect(f);f.connect(g);g.connect(master);src.start();
 }
 async function unlock(){
  if(unlocked)return;const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
  ctx=new AC();master=ctx.createGain();master.gain.value=.42;master.connect(ctx.destination);
  if(ctx.state==='suspended')await ctx.resume();unlocked=true;
  // Soft outdoor air bed, intentionally quiet for mobile speakers.
  const n=ctx.sampleRate*3,buf=ctx.createBuffer(1,n,ctx.sampleRate),d=buf.getChannelData(0);
  for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*.12;
  ambient=ctx.createBufferSource();const lp=ctx.createBiquadFilter(),ag=ctx.createGain();ambient.buffer=buf;ambient.loop=true;lp.type='lowpass';lp.frequency.value=420;ag.gain.value=.045;ambient.connect(lp);lp.connect(ag);ag.connect(master);ambient.start();
 }
 function setDriving(amount){
  if(!unlocked)return;amount=clamp(amount,0,1);
  if(amount>.02&&!engineOsc){engineOsc=ctx.createOscillator();engineGain=ctx.createGain();engineOsc.type='sawtooth';engineOsc.frequency.value=52;engineGain.gain.value=.0001;engineOsc.connect(engineGain);engineGain.connect(master);engineOsc.start();}
  if(engineOsc){engineOsc.frequency.setTargetAtTime(48+amount*105,ctx.currentTime,.12);engineGain.gain.setTargetAtTime(amount>.02?.045:0,ctx.currentTime,.18);}
 }
 function setFootsteps(moving,sprinting,speed,dt=1/60){
  if(!unlocked||!moving)return;stepTimer-=dt;if(stepTimer>0)return;stepTimer=sprinting?.28:.43;
  noise(.09,sprinting?.075:.045,sprinting?650:420);tone(sprinting?95:125,.055,'triangle',.025,-28);
 }
 return {unlock, setDriving, setFootsteps,
  jump(){tone(180,.12,'triangle',.045,160);},
  horn(){tone(220,.48,'sawtooth',.11,-8);tone(277,.48,'sawtooth',.075,-10);},
  click(){tone(720,.045,'sine',.025,-180);},
  setMasterVolume(v){if(master)master.gain.setTargetAtTime(clamp(v,0,1),ctx.currentTime,.04);}
 };
}
