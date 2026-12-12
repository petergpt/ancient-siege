import {endingSpanish} from './result-beat.js';
import {applyStateDelta} from '../game/wire.js';
import {overhead,recordedWorld} from './replay-scene.js';
import {courtCenter,courtMap} from './replay-court.js';

const el=(tag,txt)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;return n;};
const clock=t=>(t<0?'−':'')+Math.floor(Math.abs(t)/60)+':'+(Math.floor(Math.abs(t))%60).toString().padStart(2,'0');
function button(label,action){const b=el('button',label);b.onclick=action;return b;}
function option(text,value){const o=el('option',text);o.value=value;return o;}
function nearby(a,b,t){
  if(!b||!t||a.hp<=0||b.hp<=0||Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)>3)return a;
  const p={...a};
  for(const k of ['x','y','z','yaw','pitch'])if(Number.isFinite(a[k])&&Number.isFinite(b[k])){
    const d=b[k]-a[k];p[k]=a[k]+t*(k==='yaw'?Math.atan2(Math.sin(d),Math.cos(d)):d);
  }
  return p;
}
function blend(a,b,t){
  if(!b||t<=0)return a;
  const s={...a,time:a.time+(b.time-a.time)*t};
  for(const key of ['players','creeps','field']){
    const byId=new Map(b[key].map(p=>[p.id,p]));
    s[key]=a[key].map(p=>nearby(p,byId.get(p.id),t));
  }
  return s;
}

export function playWindow(manifest,moment){
  if(!moment || moment.matchId!==manifest.matchId || !Number.isSafeInteger(moment.tick) ||
      moment.tick<0 || moment.tick>manifest.finalTick || !(manifest.step>0) ||
      !manifest.roster.some(p=>p.id===moment.owner) ||
      (moment.follow!=null&&!manifest.roster.some(p=>p.id===moment.follow)) ||
      (moment.camera!=null&&!manifest.roster.some(p=>p.id===moment.camera&&p.team===moment.team)))return null
  return {start:Math.max(0,moment.tick-Math.round((moment.camera?5:3)/manifest.step)),
    stop:Math.min(manifest.finalTick,moment.tick+Math.round(2/manifest.step))}
}

// Event ticks can fall between two poses. Start on the first recorded pose
// that includes the event. The terminal sample can be shorter than a stride.
export function frameForEvent(manifest,tick){
  if(!Number.isSafeInteger(tick)||tick<0||!Number.isSafeInteger(manifest.finalTick)||tick>manifest.finalTick||
      !Number.isSafeInteger(manifest.interval)||manifest.interval<=0)return null
  return Math.min(manifest.finalTick,Math.ceil(tick/manifest.interval)*manifest.interval)
}

// Verification can outlast a visit to the results. Leave the timeline and
// rematch available and never open an old play over another match or dialog.
async function preparePlay(moment,load,life,tr) {
  const trigger=moment.button,record=trigger.closest('.result-record')
  if(!record?.isConnected)return null
  record.parentElement.querySelector('[data-cancel-play]')?.click()
  const panel=el('div'),message=el('span'),cancel=button(tr('Cancel','Cancelar'),()=>{
    life.abort();panel.remove()
  })
  panel.className='play-preparation';cancel.dataset.cancelPlay=''
  message.setAttribute('role','status')
  // A finished verification stays reachable while reading a long timeline.
  panel.append(message,cancel);record.after(panel)
  message.textContent=clock(moment.at)+' · '+tr(
    'Verifying the match. The first replay can take a few minutes.',
    'Verificando la partida. La primera repetición puede tardar unos minutos.')
  try{
    const recording=await load()
    if(!panel.isConnected || life.signal.aborted)return null
    if(document.activeElement!==trigger || document.querySelector('dialog[open]')){
      message.textContent=clock(moment.at)+' · '+tr('Replay ready','Repetición lista')
      const watch=button(tr('Watch now','Ver ahora'),()=>{trigger.focus();trigger.click()})
      watch.dataset.preparedPlay=''
      panel.insertBefore(watch,cancel)
      return null
    }
    panel.remove()
    return recording
  }catch(error){
    if(!life.signal.aborted){
      message.textContent=error.message
      cancel.textContent=tr('Dismiss','Cerrar')
    }
    return null
  }
}

export async function openPlayback(session,objectives=[],language='en',moment=null,reduce=false,anchor=null){
  const es=language==='es', tr=(en,spanish)=>es?spanish:en;
  if(document.querySelector('#pose-replay'))return;
  const d=el('dialog'),title=el('h2',tr('Battlefield replay','Repetición del campo de batalla')),status=el('p',tr('Verifying the recorded match…','Verificando la partida grabada…'));
  d.id='pose-replay';d.lang=es?'es':'en';d.setAttribute('aria-labelledby','pose-title');title.id='pose-title';
  const close=button(tr('Close playback','Cerrar reproducción'),()=>d.close());
  close.className='film-close';
  close.setAttribute('aria-label',close.textContent);
  const header=el('header'),back=el('span',tr('Recorded match','Partida grabada'));
  header.className='film-head';back.className='film-label';
  status.setAttribute('role','status');
  if(moment){
    d.classList.add('moment-replay');
    title.textContent=clock(moment.at)+' · '+moment.text;
  }else if(anchor)title.textContent=anchor.label;
  header.append(close,back,title,status);d.append(header);
  if(!moment){document.body.append(d);d.showModal();}
  const auth={Authorization:'Bearer '+session.token},base='/api/replays/'+encodeURIComponent(session.matchId)+'/poses/';
  const life=new AbortController(),chunks=new Map();
  let view=null,loadingView=null,raf=null,closed=false,stageObserver;
  d.onclose=()=>{
    closed=true;life.abort();stageObserver?.disconnect();
    for(const c of chunks.values())c.request.abort();
    chunks.clear();if(raf!==null)cancelAnimationFrame(raf);
    view?.dispose();d.remove();
  };
  const get=async(item,signal=life.signal)=>{
    const r=await fetch(base+item,{headers:auth,signal});
    if(!r.ok)throw Error(r.status===429?tr('Replay processing is busy. Close and reopen playback shortly.','La repetición se está procesando. Cierra y vuelve a abrir la reproducción en unos instantes.'):tr('The verified replay is unavailable (','La repetición verificada no está disponible (')+r.status+').');
    return r.json();
  };
  try{
    const loadRecording=async()=>[await get('manifest'),await get('geometry')];
    const recording=moment?await preparePlay(moment,loadRecording,life,tr):await loadRecording();
    if(!recording)return;
    const [m,geometry]=recording;
    if(closed)return;
    if(moment){document.body.append(d);d.showModal();}
    const clip=playWindow(m,moment);
    if(moment&&!clip)throw Error(tr('This play is unavailable in the recording.','Esta jugada no está disponible en la grabación.'));
    const at=anchor?frameForEvent(m,anchor.tick):0;
    if(at===null)throw Error(tr('This event is outside the recording.','Este suceso no está en la grabación.'));
    const stage=el('div'),map=el('canvas'),world=el('canvas'),controls=el('div'),seat=el('select'),speed=el('select'),seek=el('input'),stamp=el('output'),jump=el('select');
    stage.className='film-stage';
    map.style.cssText='max-width:100%;height:100%;object-fit:contain';world.style.cssText='width:100%;height:100%;object-fit:contain';
    map.setAttribute('aria-label',tr('Recorded overhead battlefield','Campo de batalla grabado en vista cenital'));world.setAttribute('aria-label',tr('Recorded operator first person','Vista grabada en primera persona del operador'));
    world.hidden=true;stage.append(map,world);
    const center=clip&&moment.camera?courtCenter(geometry,1-moment.team):null;
    const court=center?el('canvas'):null,courtLabel=tr('Ancient map','Mapa del Ancestro');
    let drawCourt;
    if(court){
      court.className='film-court';court.hidden=true;
      court.setAttribute('aria-label',tr('Recorded courtyard. The gold ring marks the featured operator.',
        'Patio grabado. El anillo dorado señala al operador de la jugada.'));
      stage.append(court);
    }
    const caption=el('span',clip?clock(moment.at)+' · '+moment.text:'');
    caption.className='play-caption';caption.hidden=true;caption.setAttribute('role','status');
    if(clip)stage.append(caption);
    // A long view can make the first break hard to see. Read the attacked
    // Ancient directly from each recorded frame, including the settled ruin.
    const site=clip&&moment.camera?el('div'):null;
    const health=el('meter'),siteLabel=el('span');
    if(site){
      site.className='play-site';site.hidden=true;site.dataset.team=String(1-moment.team);
      health.setAttribute('aria-hidden','true');site.append(siteLabel,health);stage.append(site);
    }
    controls.className='film-controls';
    seat.setAttribute('aria-label',tr('Replay camera','Cámara de la repetición'));seat.append(option(tr('Overhead','Vista cenital'),''));
    if(court)seat.append(option(courtLabel,'court'));
    const cameras=new Map();
    for(const p of m.roster){
      const choice=option((p.team?'Dire':'Radiant')+' · '+p.name,p.id);
      cameras.set(p.id,choice);seat.append(choice);
    }
    speed.setAttribute('aria-label',tr('Playback speed','Velocidad de reproducción'));for(const s of [.25,.5,1,2,4])speed.append(option((es?String(s).replace('.',','):s)+'×',s));speed.value='1';
    const echo=clip&&moment.follow&&Number.isFinite(moment.stepAt)&&Number.isFinite(moment.degrees)
    const stepTick=echo?moment.tick-Math.round((moment.at-moment.stepAt)/m.step):0
    if(echo)speed.value='0.5'
    seek.type='range';seek.min=0;seek.max=m.finalTick;seek.step=1;seek.value=0;seek.style.width='100%';seek.setAttribute('aria-label',tr('Replay tick','Paso de la repetición'));
    jump.setAttribute('aria-label',tr('Jump to objective','Saltar a un objetivo'));jump.append(option(tr('Jump to objective…','Saltar a un objetivo…'),''));
    for(const objective of objectives){
      const frame=frameForEvent(m,objective.tick);
      if(frame!==null)jump.append(option(objective.label,frame));
    }
    jump.hidden=jump.options.length===1;
    stamp.setAttribute('aria-label',tr('Playback position','Posición de reproducción'));
    const drawMap=overhead(map,geometry,language,moment?.owner);
    let tick=0,playing=false,oldTime=0,lastDraw=-1,lastSeat=null,pending=false,stopAt=null;
    let ready=false,resized=false,displayed=null;
    // A paused replay only needs work when its camera, layout or data change.
    function requestPaint(){
      if(ready&&!closed&&raf===null)raf=requestAnimationFrame(paint);
    }
    function resizeStage(){resized=true;requestPaint();}
    const play=button(tr('Play','Reproducir'),()=>{if(tick>=m.finalTick)move(0);setPlaying(!playing);});
    function setPlaying(v){playing=v;play.textContent=v?tr('Pause','Pausar'):tr('Play','Reproducir');oldTime=performance.now();if(v)requestPaint();}
    function move(v){tick=Math.max(0,Math.min(m.finalTick,v));seek.value=Math.round(tick);lastDraw=-1;pending=false;stopAt=null;oldTime=performance.now();requestPaint();}
    const previous=button(tr('Previous frame','Fotograma anterior'),()=>{setPlaying(false);move((Math.ceil(tick/m.interval)-1)*m.interval);});
    const next=button(tr('Next frame','Fotograma siguiente'),()=>{setPlaying(false);move((Math.floor(tick/m.interval)+1)*m.interval);});
    const transport=el('div'),options=el('div');
    transport.className='film-transport';options.className='film-options';
    const labelled=(name,control)=>{
      const label=el('label',name);label.append(control);return label;
    };
    for(const [control,mark] of [[previous,'|◀'],[next,'▶|']]){
      control.title=control.textContent;control.setAttribute('aria-label',control.title);
      control.textContent=mark;control.className='film-frame';
    }
    transport.append(play,previous,next);
    options.append(labelled(tr('Camera','Cámara'),seat),labelled(tr('Speed','Velocidad'),speed));
    if(!jump.hidden)options.append(labelled(tr('Objective','Objetivo'),jump));
    controls.append(transport,options);
    if(clip){
      const restart=()=>{move(clip.start);stopAt=clip.stop;pending=true;setPlaying(true);};
      const again=button(tr('Replay this play','Repetir jugada'),restart);
      again.className='primary';again.dataset.restartPlay='';transport.prepend(again);restart();
    }else {play.className='primary';move(at);}
    // A failed prefetch is inert until the playhead reaches it. Keep the
    // failed entry until an explicit retry so a bad response cannot spin.
    const problem=el('div'),message=el('span');
    problem.hidden=true;problem.className='play-problem';message.setAttribute('role','alert');
    let failed=null,resume=false;
    const retry=button(tr('Retry playback','Reintentar reproducción'),()=>{
      const i=Math.floor(tick/m.chunkTicks);
      if(!failed||chunks.get(i)!==failed)return;
      chunks.delete(i);failed=null;problem.hidden=true;play.disabled=false;
      pending=true;lastDraw=-1;setPlaying(resume);load(i);
    });
    retry.dataset.retryPlayback='';problem.append(message,retry);
    const timeline=el('div');timeline.className='film-seek';timeline.append(seek,stamp);
    d.append(problem,stage,timeline,controls);const number = n => n.toLocaleString(es?'es-ES':undefined);
    status.textContent=tr('Verified ','Registro verificado ')+m.build+' · '+number(m.verifiedEvents)+
      tr(' events · ',' sucesos · ')+number(m.frames)+tr(' pose frames',' fotogramas de posición');
    if(clip){
      status.title=status.textContent;
      status.textContent=court?tr('Verified replay · Choose Ancient map to see the courtyard. A gold ring marks the featured operator.',
        'Repetición verificada · Elige Mapa del Ancestro para ver el patio. El anillo dorado señala al operador de la jugada.'):
        tr('Verified replay · Switch cameras or drag the timeline to explore the full match.',
        'Repetición verificada · Cambia de cámara o mueve el cursor para ver toda la partida.');
      if(echo)status.textContent=tr('The rival turned toward an Echo step. They may have had another reason.',
        'El rival giró hacia un paso del eco. Puede que tuviera otro motivo.')
    }else if(anchor){
      status.title=status.textContent;
      status.textContent=tr('Verified replay · Paused at the first recorded frame at or after this event.',
        'Repetición verificada · En pausa en el primer fotograma grabado desde este suceso.');
    }
    seek.oninput=()=>{setPlaying(false);move(Number(seek.value));};
    jump.onchange=()=>{if(jump.value!==''){setPlaying(false);move(Number(jump.value));jump.value='';}};
    async function selectCamera(){
      const inCourt=!!court&&seat.value==='court';
      if(court)court.hidden=!inCourt;
      lastDraw=-1;map.hidden=!!seat.value;world.hidden=!seat.value||inCourt;
      requestPaint();
      if(!seat.value||inCourt||view||loadingView)return;
      loadingView=(async()=>{
        if(m.visual&&/^[0-9a-f]{20}$/.test(m.visual)){
          const rendererURL=['','v',m.visual,'client','view.js'].join('/');
          try{
            const mod=await import(rendererURL);
            if(closed)return null;
            return mod.createView(world);
          }catch{status.textContent=tr('Using the recorded terrain and collision geometry.','Se usa el terreno grabado con su geometría de colisión.');}
        }
        if(closed)return null;
        status.textContent=tr('First person uses the recorded terrain and collision geometry.','La vista en primera persona usa el terreno grabado con su geometría de colisión.');
        return recordedWorld(world,geometry);
      })();
      try{
        const created=await loadingView;if(closed){created?.dispose();return;}
        view=created;view.setAudio?.({muted:true});
        if(!world.hidden){view.resize?.();lastDraw=-1;}
      }catch(e){
        loadingView=null;
        if(!world.hidden){
          status.textContent=tr('First-person renderer unavailable. ','Vista en primera persona no disponible. ')+e.message;
          seat.value='';map.hidden=false;world.hidden=true;lastDraw=-1;
        }
      }finally{requestPaint();}
    }
    seat.onchange=selectCamera;
    if(clip && m.visual){
      // Allow an immediate switch to overhead while the archived camera loads.
      const first=Math.floor(tick/m.chunkTicks);
      load(first);load(first+1);
      seat.value=moment.camera??moment.follow??moment.owner;
      void selectCamera();
    }
    function load(i){
      if(i<0||i>=m.chunks||chunks.has(i))return;
      const request=new AbortController(),entry={request,states:null};chunks.set(i,entry);
      get(i,request.signal).then(packets=>{
        if(closed||request.signal.aborted)return;
        if(!Array.isArray(packets)||!packets.length)throw Error(tr('Empty recording','Grabación vacía'));
        let state;entry.states=packets.map(packet=>{
          state=packet.type==='state'?packet.state:applyStateDelta(state,packet.delta);
          if(!state)throw Error(tr('Invalid recorded frame','Fotograma grabado no válido'));return state;
        });
      }).catch(()=>{if(!request.signal.aborted&&!closed)entry.failed=true;})
        .finally(()=>{if(!request.signal.aborted)requestPaint();});
    }
    // Hold the recorded final pose while the Ancient settles. This adds no
    // simulated time. A seek or a camera change starts a fresh hold.
    const reducedMotion=reduce||!!moment?.reducedMotion||matchMedia('(prefers-reduced-motion: reduce)').matches;
    let settleUntil=0;
    function paint(now){
      raf=null;
      if(closed)return;
      const waitingForCamera=!world.hidden&&!view;
      const elapsed=oldTime?Math.max(0,now-oldTime)/1000:0;oldTime=now;
      if(playing&&!pending&&!waitingForCamera)tick=Math.min(m.finalTick,tick+(stopAt===null?elapsed:Math.min(.125,elapsed))*Number(speed.value)/m.step);
      if(stopAt!==null&&tick>=stopAt){tick=stopAt;stopAt=null;setPlaying(false);}
      const i=Math.floor(tick/m.chunkTicks);
      for(const [key,c] of chunks)if(key<i||key>i+1){c.request.abort();chunks.delete(key);}
      load(i);load(i+1);
      const entry=chunks.get(i),states=entry?.states;
      if(entry?.failed && failed!==entry){
        failed=entry;resume=playing;setPlaying(false);play.disabled=true;
        message.textContent=tr('Could not load this part of the replay.','No se pudo cargar esta parte de la repetición.');
        retry.dataset.chunk=String(i);problem.hidden=false;
      }else if(!entry?.failed && failed){
        failed=null;play.disabled=false;problem.hidden=true;
      }
      pending=!states||waitingForCamera;
      if(waitingForCamera){
        caption.hidden=true;if(site)site.hidden=true;
        stamp.textContent=entry?.failed?'':tr('Loading first-person camera…','Cargando cámara en primera persona…');
        return;
      }
      caption.hidden=!clip||!states||tick<(echo?stepTick:moment.tick)||tick>clip.stop;
      if(echo&&!caption.hidden){
        const delay=(moment.at-moment.stepAt).toFixed(2).replace('.',es?',':'.')
        const text=tick<moment.tick?tr('False step','Paso falso'):
          tr('Turned ','Giró ')+moment.degrees+'° · '+delay+tr(' s after the step',' s después del paso')
        if(caption.textContent!==text)caption.textContent=text
      }
      if(site&&!states)site.hidden=true;
      if(states){
        const changed=lastDraw!==tick||lastSeat!==seat.value;
        if(changed){
          const index=Math.min(states.length-1,Math.floor((tick-i*m.chunkTicks)/m.interval));
          const a=states[index],b=states[index+1]??chunks.get(i+1)?.states?.[0];
          displayed=tick>=m.finalTick?states.at(-1):blend(a,b,b?Math.min(1,Math.max(0,(tick-a.tick)/(b.tick-a.tick))):0);
          settleUntil=tick>=m.finalTick&&!reducedMotion?now+760:0;
        }
        if(changed||resized||settleUntil){
          // Resizing a still must retain even a between-sample pose, without
          // advancing the animation clock or restarting the final collapse.
          const full=displayed,dt=resized&&!changed&&!settleUntil?0:Math.min(.08,elapsed);
          resized=false;
          // Include the first frame after the deadline even on a slow display.
          if(now>=settleUntil)settleUntil=0;
          if(site){
            const target=full.sockets?.find(s=>s.team===1-moment.team);
            site.hidden=tick<clip.start||tick>clip.stop||!(target?.ancientMaxHp>0)||
              !Number.isFinite(target.ancientHp)||(tick>=moment.tick&&target.ancientPhase==='whole');
            if(!site.hidden){
              const side=target.team?'Dire':'Radiant';
              const name=es?'Ancestro de '+side:side+' Ancient';
              const phase=target.ancientPhase==='destroyed'?tr('Destroyed','Destruido'):
                target.ancientPhase==='fractured'?tr('Fractured','Fracturado'):'';
              const hp=target.ancientHp+' / '+target.ancientMaxHp+tr(' HP',' PV');
              const label=[name,phase,target.ancientHp?hp:''].filter(Boolean).join(' · ');
              if(siteLabel.textContent!==label)siteLabel.textContent=label;
              health.max=target.ancientMaxHp;health.value=target.ancientHp;
            }
          }
          if(!seat.value)drawMap(full);
          else if(court&&seat.value==='court'){
            drawCourt??=courtMap(court,geometry,center,1-moment.team,moment.camera,es);
            drawCourt(full);
          }
          else if(view){const p=full.players.find(v=>v.id===seat.value);if(p)view.render(full,p.id,{...p,recordedPlayback:true,fov:site&&p.id===moment.camera?62:78,bob:reducedMotion?0:.2,shake:0,reducedMotion,graphics:'low'},dt);}
          // A camera follows a seat. The final roster may name someone who
          // took that seat later. Label it with the recorded frame instead.
          if(changed)for(const p of full.players){
            const option=cameras.get(p.id);
            const label=(p.team?'Dire':'Radiant')+' · '+p.name;
            if(option&&option.textContent!==label)option.textContent=label;
          }
          const selected=full.players.find(p=>p.id===seat.value);
          stamp.textContent=clock(full.time)+' / '+clock(m.finalTime??m.result.time??(m.startTime+m.finalTick*m.step))+tr(' · Tick ',' · Paso ')+Math.round(tick)+' / '+m.finalTick+
            (selected?' · '+selected.name+' · '+Math.ceil(selected.hp)+tr(' HP',' PS'):seat.value==='court'?' · '+courtLabel:tr(' · Overhead',' · Vista cenital'))+
            (tick>=m.finalTick?' · '+(es?endingSpanish(m.result.reason):m.result.reason):'');
          d.dataset.tick=String(Math.round(tick));d.dataset.seat=seat.value||'overhead';d.dataset.frame=String(full.tick);
          lastDraw=tick;lastSeat=seat.value;seek.value=Math.round(tick);
        }
        if(playing&&tick>=m.finalTick)setPlaying(false);
      }else stamp.textContent=entry?.failed?'':tr('Loading recorded frames…','Cargando fotogramas grabados…');
      if(states&&(playing||settleUntil))requestPaint();
    }
    if(typeof ResizeObserver==='function'){
      stageObserver=new ResizeObserver(resizeStage);
      stageObserver.observe(stage);
    }else window.addEventListener('resize',resizeStage,{signal:life.signal});
    ready=true;requestPaint();
  }catch(e){if(!closed)status.textContent=e.message;}
}
