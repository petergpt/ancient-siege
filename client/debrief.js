import {analyzeStrategy,retainStrategyEvent,strategyText} from '../game/strategy.js';
import {BUILDINGS} from '../game/map.js';
import {eventSpanish,strategySpanish} from './replay-text.js';
const spanishGroups = {'Objectives':'Objetivos','Territory':'Territorio','Firefights':'Enfrentamientos','Economy':'Economía',
  'Field objectives':'Objetivos del campo de batalla','Team decisions':'Decisiones de equipo','Ancients':'Ancestros'};
const groups={
 'Objectives':['structure_destroyed','boss-defeated','planted','defused','detonation','result'],
 'Territory':['structure_destroyed','shield','wave'],
 'Firefights':['elimination','respawn'],
 'Economy':['purchase','refund','loan'],
 'Field objectives':['boss-defeated','boss-awake','aegis_claimed','horn_claimed','horn_used','boss-migration'],
 'Team decisions':['strategy_pick','strategy_trade','strategy_raid'],
 'Ancients':['plant_start','channel_cancel','planted','defuse_start','defused','detonation','result']
};
const el=(t,text)=>{const e=document.createElement(t);if(text!=null)e.textContent=text;return e;};
const clock=n=>(n<0?'−':'')+Math.floor(Math.abs(n)/60)+':'+String(Math.floor(Math.abs(n)%60)).padStart(2,'0');
const title=s=>String(s??'').replaceAll('_',' ').replaceAll('-',' ');
// Callsigns belong to operator roles. Undo assembly swaps to recover the ten
// original bots, then follow the recorded seats in ledger order.
function replaySeatNames(roster, changes) {
  const calls=Object.fromEntries(roster.filter(p=>/^p(?:[0-9]|1[01])$/.test(p.id)&&p.callsign).map(p=>[p.id,p.callsign]));
  function swap({from,to}){[calls[from],calls[to]]=[calls[to],calls[from]];}
  for(let i=changes.length-1;i>=0;i--)if(changes[i].type==='role-swap')swap(changes[i].data);
  const initial=Object.fromEntries(Object.entries(calls).filter(([,name])=>name).map(([id,name])=>[id,name+' (bot)']));
  const history=[];
  let names=initial;
  for(const {type,data,tick,after} of changes){
    const next={...names};
    if(type==='seat'){
      next[data.playerId]=data.name||null;
      if(data.vacated){
        const callsign=calls[data.playerId];
        next[data.playerId]=callsign?callsign+' (bot)':null;
      }
    }else{
      swap(data);
      if(data.fromUsesCallsign)next[data.from]=calls[data.from];
      if(data.toUsesCallsign)next[data.to]=calls[data.to];
    }
    if(Object.keys(next).some(id=>next[id]!==names[id])){
      names=next;history.push({tick,after,names});
    }
  }
  return event=>{
    if(!Number.isSafeInteger(event.tick)||!Number.isSafeInteger(event.id))return {};
    // The authority can record a seat change between two events at the same
    // integer tick. A later flush can also contain an earlier event tick.
    for(let i=history.length-1;i>=0;i--){
      const change=history[i];
      if(event.tick>change.tick||(event.tick===change.tick&&event.id>change.after))return change.names;
    }
    return initial;
  };
}
function replayDescription(e,namesAt,events,spanish){
  const unnamed=spanish?'un operador':'an operator';
  if(e.type.startsWith('strategy_')){
    const names={};
    // A pick belongs to the elimination, and a raid to the people who
    // actually landed its hits. The subsequent tower loss can be much later.
    if(e.type==='strategy_pick'){
      const pick=events.find(row=>row.type==='elimination'&&row.t===e.pickAt&&row.actor===e.actor&&row.target===e.target);
      for(const id of [e.actor,e.target])names[id]=(pick&&namesAt(pick)[id])||unnamed;
    }else{
      const labels=new Map(e.participants.map(id=>[id,new Set()]));
      for(const row of events){
        if(row.type==='hit'&&row.target===e.boss&&row.t>=e.raidStart&&row.t<=e.raidEnd&&labels.has(row.actor))
          labels.get(row.actor).add(namesAt(row)[row.actor]||unnamed);
      }
      for(const [id,actors] of labels)names[id]=(spanish ? new Intl.ListFormat('es').format([...actors]) : [...actors].join(' and ')) || unnamed;
    }
    return spanish ? strategySpanish(e,names) : strategyText(e,names);
  }
  const names=namesAt(e);
  if(spanish)return eventSpanish(e,names,BUILDINGS.find(s=>s.id===e.entity));
  const subjects=[names[e.actor??e.player],e.target&&names[e.target]].filter(Boolean);
  const fields=[e.entity,e.item,e.items?.join(', '),e.boss,e.socket,e.lane,e.type==='wave'?'Wave '+e.wave:null,e.type==='shield'?(e.open?'open':'closed'):null,e.reason];
  const detail=subjects.concat(fields.filter(Boolean).map(title));
  return title(e.type)+(detail.length?'   ·   '+detail.join(' / '):'');
}
export async function parseLedger(response,players,matchId,language='en'){
  // Keep the original replay events. Only seat changes and role exchanges
  // affect the historical names; per-tick inputs never enter this index.
  let partial='',headerId,lastEvent=0;
  const decoder=new TextDecoder(),reader=response.body.getReader(),events=[],changes=[];
  const types=new Set(Object.values(groups).flat());
  function index(line){
    if(!/"type":"(?:event|seat|role-swap|header)"/.test(line))return;
    const r=JSON.parse(line),e=r.data;
    if(r.type==='header'){headerId=e.matchId;return;}
    if(r.type==='seat'||r.type==='role-swap'){
      if(Number.isSafeInteger(r.tick))changes.push({type:r.type,data:e,tick:r.tick,after:lastEvent});
      return;
    }
    if(r.type!=='event')return;
    if(Number.isSafeInteger(e.id))lastEvent=e.id;
    if(types.has(e.type)||retainStrategyEvent(e))events.push(e);
  }
  for(;;){
    const {done,value}=await reader.read();partial+=done?decoder.decode():decoder.decode(value,{stream:true});
    let end;while((end=partial.indexOf('\n'))>=0){index(partial.slice(0,end));partial=partial.slice(end+1);}
    if(done)break;
  }
  if(partial)index(partial);
  const namesAt=headerId&&headerId===matchId?replaySeatNames(players,changes):()=>({});
  const es=language==='es',describe=e=>replayDescription(e,namesAt,events,es);
  const label=e=>reviewLabel(e,describe(e),es,e.type==='elimination'?namesAt(e):undefined);
  return {events,describe,label};
}
// Only recorded events carry an exact authority tick. Derived strategy
// notes remain readable without implying a precise frame that was never logged.
export function reviewAnchor(event,description){
  return !event.type?.startsWith('strategy_')&&Number.isSafeInteger(event.tick)&&event.tick>=0&&Number.isFinite(event.t)
    ?{tick:event.tick,label:clock(event.t)+' · '+description}:null;
}

export function reviewLabel(event,fallback,es,names={}){
  if(event.type==='elimination'&&names[event.target]){
    const actor=names[event.actor],target=names[event.target];
    if(!actor||event.actor===event.target)return es?'Cayó '+target:target+' was eliminated';
    return actor+(es?' eliminó a ':' eliminated ')+target;
  }
  if(es)return fallback;
  if(event.type==='result'&&[0,1].includes(event.winner))
    return (event.winner?'Dire':'Radiant')+' won · '+title(event.reason);
  if(event.type!=='structure_destroyed')return fallback;
  const target=BUILDINGS.find(b=>b.id===event.entity);
  if(!target)return fallback;
  const name=target.type==='barracks'?target.lane+' '+target.barracks+' barracks':
    target.tier===4?'inner tower '+(Number(target.id.split('-').at(-1))+1):target.lane+' tower T'+target.tier;
  return (target.team?'Dire':'Radiant')+' · '+name[0].toUpperCase()+name.slice(1)+' fell';
}

export async function openDebrief(session,players,language='en',reducedMotion=false){
  const es=language==='es',tr=(en,spanish)=>es?spanish:en;
  if(document.querySelector('#replay-review'))return;
  const d=el('dialog'),life=new AbortController();
  d.id='replay-review';d.lang=es?'es':'en';
  const close=el('button',tr('Close','Cerrar')),heading=el('h2',tr('Match replay','Repetición de la partida'));
  const header=el('header'),kicker=el('span',tr('Match record','Registro de la partida'));
  const info=el('div',tr('Reading the recorded match…','Leyendo la partida grabada…'));
  info.className='film-info';
  info.setAttribute('role','status');
  heading.id='replay-review-title';d.setAttribute('aria-labelledby',heading.id);
  header.className='film-banner';kicker.className='film-label';close.className='film-close';
  close.setAttribute('aria-label',close.textContent);
  close.onclick=()=>d.close();d.onclose=()=>{life.abort();d.remove();};
  header.append(close,kicker,heading,info);d.append(header);document.body.append(d);d.showModal();
  const url='/api/replays/'+encodeURIComponent(session.matchId),options={signal:life.signal,headers:{Authorization:'Bearer '+session.token}};
  try{
    const res=await fetch(url,options);
    if(!res.ok)throw Error(tr('Match recording is unavailable (','La grabación de la partida no está disponible (')+res.status+').');
    const {events,label}=await parseLedger(res,players,session.matchId,language);
    if(!d.open)return;
    const end=events.findLast(e=>e.type==='result');
    if([0,1].includes(end?.winner)&&['Ancient destroyed','detonation'].includes(end.reason))
      d.dataset.site=end.winner===0?'Dire':'Radiant';
    if([0,1].includes(end?.winner))kicker.textContent=(end.winner?'Dire':'Radiant')+tr(' won',' ganó');
    if(Number.isFinite(end?.t))kicker.textContent+='   ·   '+clock(end.t);
    info.textContent=tr('Watch the full match or select a recorded event to jump to its frame.',
      'Mira la partida completa o elige un suceso grabado para ir a ese momento.');
    events.push(...analyzeStrategy(events,players));
    const objectives=events.filter(e=>groups.Objectives.includes(e.type))
      .map(e=>reviewAnchor(e,label(e))).filter(Boolean);
    const actions=el('div'),filters=el('div'),pager=el('div'),count=el('span');
    actions.className='film-actions';filters.className='film-filters';pager.className='film-pages';
    count.setAttribute('aria-live','polite');
    const select=el('select'),list=el('ol'),save=el('button',tr('Download recorded match','Descargar la partida grabada'));
    select.setAttribute('aria-label',tr('Timeline filter','Filtro de la cronología'));
    for(const name of ['Objectives','Ancients','Team decisions','Territory','Firefights','Field objectives','Economy']){
      const option=el('option',es?spanishGroups[name]:name);option.value=name;select.append(option);
    }
    const page=el('input');page.type='range';page.min=0;page.step=1;page.setAttribute('aria-label',tr('Timeline page','Página de la cronología'));
    const previous=el('button','‹'),next=el('button','›');
    previous.setAttribute('aria-label',tr('Previous page','Página anterior'));
    next.setAttribute('aria-label',tr('Next page','Página siguiente'));
    const notice=el('div');notice.hidden=true;notice.setAttribute('role','alert');notice.className='film-error';
    const problem=error=>{if(d.open){notice.hidden=false;notice.textContent=error.message;}};
    async function watch(anchor=null){
      notice.hidden=true;
      try{
        const {openPlayback}=await import('./replay-player.js');
        if(d.open&&d.isConnected)await openPlayback(session,objectives,language,null,reducedMotion,anchor);
      }catch(error){problem(error);}
    }
    function draw(reset=false){
      const rows=events.filter(e=>groups[select.value].includes(e.type));
      if(select.value==='Objectives')rows.reverse();
      page.max=Math.max(0,Math.ceil(rows.length/30)-1);
      if(reset)page.value=0;
      const index=Number(page.value),first=index*30;
      pager.hidden=page.max==='0';previous.disabled=index===0;next.disabled=index===Number(page.max);
      count.textContent=rows.length?String(first+1)+'–'+Math.min(first+30,rows.length)+(es?' de ':' of ')+rows.length:'';
      list.replaceChildren();list.start=first+1;
      for(const e of rows.slice(first,first+30)){
        const description=label(e),anchor=reviewAnchor(e,description);
        const row=el('li'),line=el(anchor?'button':'div');
        line.append(el('time',clock(e.t)),el('span',description));
        if(anchor){
          line.dataset.reviewTick=String(anchor.tick);
          line.setAttribute('aria-label',tr('Go to ','Ir a ')+anchor.label);
          line.onclick=()=>watch(anchor);
        }
        row.append(line);list.append(row);
      }
      if(!rows.length)list.append(el('li',tr('No events in this category.','No hay sucesos en esta categoría.')));
    }
    select.onchange=()=>draw(true);page.oninput=()=>draw();
    previous.onclick=()=>{page.stepDown();draw();};next.onclick=()=>{page.stepUp();draw();};
    save.onclick=async()=>{
      notice.hidden=true;save.disabled=true;
      try{
        const r=await fetch(url,options);
        if(!r.ok)throw Error(tr('Could not download the match. Try again.','No se pudo descargar la partida. Inténtalo de nuevo.'));
        const file=await r.blob();
        if(!d.open)return;
        const link=el('a');link.href=URL.createObjectURL(file);link.download='ancient-siege-'+session.matchId+'.ndjson';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000);
      }catch(error){problem(error);}finally{save.disabled=false;}
    };
    const playback=el('button',tr('Watch battlefield replay','Ver repetición del campo de batalla'));
    playback.className='primary';playback.onclick=()=>watch();
    const category=el('label',tr('Timeline','Cronología'));category.append(select);
    actions.append(playback,save);pager.append(previous,page,next);filters.append(category,pager,count);
    const id=el('footer');id.append(el('p',tr('Match ','Partida ')+session.matchId));
    d.append(actions,notice,filters,list,id);draw(true);
  }catch(error){if(d.open)info.textContent=error.message;}
}
