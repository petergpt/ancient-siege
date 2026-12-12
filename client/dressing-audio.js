// A short roll of gauze and a smoother second pass repeat under the live dressing action.
export function createDressingAudio(ctx,output,locate) {
  const playing=new Map(),fading=new Set();
  const duration=.46,buffer=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*duration),ctx.sampleRate);
  const samples=buffer.getChannelData(0);
  const rub=(t,at,width)=>Math.exp(-(((t-at)/width)**2));
  let seed=7919,grain=0;
  for(let i=0;i<samples.length;i++){
    const t=i/ctx.sampleRate;
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const noise=seed/2147483648-1;
    grain=.72*grain+.28*noise;
    samples[i]=grain*(.75*rub(t,.105,.040)+.48*rub(t,.293,.068));
  }
  function start(id,remaining){
    const source=ctx.createBufferSource(),band=ctx.createBiquadFilter(),gain=ctx.createGain(),shadow=ctx.createBiquadFilter();
    source.buffer=buffer;source.loop=true;
    band.type='bandpass';band.frequency.value=2150;band.Q.value=.70;
    gain.gain.value=0;shadow.type='lowpass';shadow.Q.value=.66;
    const pan=ctx.createStereoPanner?.();
    source.connect(band);band.connect(gain);gain.connect(shadow);
    if(pan){shadow.connect(pan);pan.connect(output);}else shadow.connect(output);
    const item={id,source,band,gain,shadow,pan,next:0,ended:false};
    source.onended=()=>{item.ended=true;fading.delete(item);for(const n of [source,band,gain,shadow,pan])n?.disconnect();};
    source.start();source.stop(ctx.currentTime+remaining);playing.set(id,item);return item;
  }
  function stop(item,immediate=false){
    if(!item.ended){
      const now=ctx.currentTime;
      if(immediate){
        const volume=item.gain.gain;
        if(volume.cancelAndHoldAtTime)volume.cancelAndHoldAtTime(now);
        else{volume.cancelScheduledValues(now);volume.setValueAtTime(volume.value,now);}
        volume.linearRampToValueAtTime(0,now+.004);
        item.source.stop(now+.004);
      }
      else{
        item.gain.gain.cancelScheduledValues(now);item.gain.gain.setTargetAtTime(0,now,.004);
        item.source.stop(now+.018);fading.add(item);
      }
    }
    if(playing.get(item.id)===item)playing.delete(item.id);
  }
  function sync(players,observer,time,mono){
    const active=new Set();
    for(const p of players){
      if(p.hp<=0||p.role!=='medic'||(!p.dressingActive&&p.toolChannel?.kind!=='medic'))continue;
      const own=p.id===observer,origin=own?null:{x:p.x,y:p.y+1.15,z:p.z};
      const item=playing.get(p.id),now=ctx.currentTime;
      if(item&&now<item.next&&item.mono===mono){active.add(p.id);continue;}
      const place=locate(origin,28);
      if(!place.gain)continue;
      active.add(p.id);
      const remain=Number.isFinite(p.toolChannel?.until)?Math.max(.001,Math.min(2,p.toolChannel.until-time)):2;
      const loop=item??start(p.id,remain);
      if(loop.ended)continue;
      loop.next=now+.04;loop.mono=mono;
      loop.gain.gain.setTargetAtTime(.90*place.gain,now,.012);
      loop.shadow.frequency.setTargetAtTime(place.blocked?1280:15000/(1+3.5*Math.max(0,-place.front)),now,.015);
      loop.pan?.pan.setTargetAtTime(mono?0:place.pan,now,.012);
    }
    for(const item of playing.values())if(!active.has(item.id))stop(item);
  }
  function clear(immediate=false){
    if(immediate){for(const item of fading)stop(item,true);fading.clear();}
    for(const item of playing.values())stop(item,immediate);
  }
  return {sync,clear};
}
