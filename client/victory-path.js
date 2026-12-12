// Public structures only. The two columns always describe the side defending
// those buildings. The player can change teams or watch a different ally.
import {nextVanguard} from '../game/vanguard.js'
import {SIEGE_RULES} from '../game/siege.js'
import {guardBoard} from './battle-cry-hud.js'
const roads=['top','mid','bottom']
const names=es=>es?['Superior','Central','Inferior']:['Top','Mid','Bottom']
const alive=b=>b.hp>0
const open=b=>alive(b)&&b.shieldOpen
const hp=b=>Math.max(0,Math.ceil(b.hp))
const pct=b=>Math.min(100,Math.max(alive(b)?1:0,Math.round(100*b.hp/b.maxHp)))
const sides=['Radiant','Dire']
const tiles={scout:0,warden:25,medic:50,quartermaster:75,trickster:100}
export function portrait(player){
  return (tiles[player?.role]??0)+'% '+(player?.team===1?100:0)+'%'
}
export function publicFront(state,team){
  if(state.variant!=='ancient-assault')return null
  const gate=state.sockets?.find(s=>s.team===team)
  if(!gate?.ancientMaxHp)return null
  const buildings=(state.structures??[]).filter(b=>b.team===team)
  const inner=buildings.filter(b=>b.type==='tower'&&b.tier===4)
  const lanes=roads.map(lane=>{
    const row=buildings.filter(b=>b.lane===lane)
    const towers=row.filter(b=>b.type==='tower'&&b.tier<=3).sort((a,b)=>a.tier-b.tier)
    const racks=row.filter(b=>b.type==='barracks').sort((a,b)=>Number(a.barracks==='ranged')-Number(b.barracks==='ranged'))
    return {towers,racks,clear:racks.length===2&&!racks.some(alive)}
  })
  if(inner.length!==2||lanes.some(l=>l.towers.length!==3||l.racks.length!==2))return null
  const core={hp:gate.ancientHp,maxHp:gate.ancientMaxHp,shieldOpen:gate.shieldOpen}
  const clear=lanes.findIndex(l=>l.clear)
  const stage=!alive(core)?'fallen':gate.ancientAwaitingWave?'renew':gate.exposed?'ancient':clear>=0?'inner':'lane'
  return {team,inner,lanes,core,stage,clear}
}
// Multiple lanes can open together. Name the most damaged legal front and
// keep the full choice in the overview. Break ties in map order.
function weakOpening(f,es){
  let choice
  f.lanes.forEach(({towers,racks},i)=>{
    for(const b of [...towers,...racks])if(open(b)&&(!choice||b.hp<choice.b.hp))choice={i,b}
  })
  if(!choice)return
  const {i,b}=choice
  const post=b.type==='tower'?'T'+b.tier:es?'Cuartel':'Barracks'
  return {text:names(es)[i]+' '+post+' · '+hp(b)+(es?' PV':' HP'),post:b.id}
}
export function frontDisplay(f,es){
  if(!f)return {text:''}
  const count=f.inner.filter(alive).length
  switch(f.stage){
    case 'fallen':return {text:es?'Ancestro destruido':'Ancient destroyed'}
    case 'renew':return {text:es?'Falta otra oleada':'New wave needed'}
    case 'ancient':return {text:(es?'Ancestro ':'Ancient ')+pct(f.core)+'% · '+(open(f.core)?es?'abierto':'open':es?'escudo':'shield')}
    case 'inner':return {text:(es?'Interior · ':'Inner · ')+count+'/2'}
  }
  const opening=weakOpening(f,es)
  if(opening)return {text:'◇ '+opening.text,post:opening.post}
  const exposed=f.lanes.filter(l=>!l.towers.some(alive))
  if(exposed.length)return {text:es?'Cuarteles en primera línea':'Barracks on front line'}
  const n=f.lanes.reduce((total,l)=>total+l.towers.filter(alive).length,0)
  const towers=n+'/9'
  return {text:(es?'Torres de carril · ':'Lane towers · ')+towers,towers}
}
export function frontLabel(f,es){return frontDisplay(f,es).text}
export function waveClock(state,es){
  if(state.phase!=='live'||state.result||state.time<0)return ''
  const leader=nextVanguard(state.time,state.variant,state.singleLane)
  if(leader&&leader.at-state.time<=15&&leader.at<SIEGE_RULES.surge){
    const lane=state.singleLane?'':' '+names(es)[roads.indexOf(leader.lane)]
    return (es?'Vanguardia':'Vanguard')+lane+' · '+Math.ceil(leader.at-state.time)+' s'
  }
  if(state.variant!=='ancient-assault')return ''
  const {horn,surge}=SIEGE_RULES
  const next=(Math.floor(state.time/horn)+1)*horn
  // Last scheduled wave is before 40:00. A launch can still hit the lane cap.
  if(next>=SIEGE_RULES.timeLimit)return ''
  const engines=next>=surge||state.siegePlan?.at===next
  return (engines?(es?'Asedio':'Siege'):(es?'Oleada':'Wave'))+' · '+Math.ceil(next-state.time)+' s'
}
function advice(f,ours,es){
  const lane=names(es)[f.clear]
  if(f.stage==='fallen')return es?'El Ancestro ha caído.':'The Ancient has fallen.'
  if(f.stage==='renew')return ours?(es?'Frena la nueva oleada rival.':'Stop the next enemy wave.'):(es?'Lleva otra oleada por un carril despejado.':'Bring a newer wave down a cleared lane.')
  if(f.stage==='ancient'){
    if(open(f.core))return ours?(es?'Defiende el Ancestro. Elimina la escolta.':'Defend the Ancient. Clear the escort.'):(es?'Escudo abierto. Ataca el Ancestro.':'Shield open. Attack the Ancient.')
    return ours?(es?'Detén la escolta antes de que llegue al Ancestro.':'Keep the escort away from your Ancient.'):(es?'Escolta una oleada hasta el Ancestro.':'Escort a wave to the Ancient.')
  }
  if(f.stage==='inner')return ours?(es?'Defiende la base. Paso libre por '+lane+'.':'Defend the base. '+lane+' is breached.'):(es?'Pasa por '+lane+' hasta las torres interiores.':'Take '+lane+' to the inner towers.')
  const opening=weakOpening(f,es)
  if(opening)return opening.text+' · '+(ours?(es?'Elimina la escolta rival.':'Clear the enemy escort.'):(es?'Escudo abierto. Protege la oleada.':'Shield open. Protect your wave.'))
  const front=f.lanes.findIndex(l=>!l.towers.some(alive))
  if(front>=0)return (ours?(es?'Defiende los cuarteles':'Defend the barracks'):(es?'Despeja los cuarteles':'Clear the barracks'))+' · '+names(es)[front]
  return ours?(es?'Frena las oleadas antes de que abran un escudo.':'Stop enemy waves before they open a shield.'):(es?'Escolta una oleada. Abre un carril hasta la base.':'Escort a wave. Clear one lane to the base.')
}
function pip(b,name,es){
  const status=(!alive(b)?(es?'Destruido':'Destroyed'):hp(b)+' / '+b.maxHp+' '+(es?'PV':'HP')+' · '+(open(b)?es?'Abierto':'Open':es?'Escudo':'Shielded'))
  return '<i class="fort'+(!alive(b)?' gone':open(b)?' open':'')+'" style="--life:'+pct(b)+'%" aria-label="'+name+' · '+status+'" role="img" title="'+name+' · '+status+'"></i>'
}
function laneRow(row,i,es){
  const t=row.towers.find(alive)
  const front=t??row.racks.find(open)??row.racks.find(alive)
  const label=row.clear?(es?'Paso libre':'Clear'):(t?'T'+t.tier:(es?'Cuartel':'Barracks'))+' · '+hp(front)
  return '<div class="fort-row"><b>'+names(es)[i]+'</b><span>'+row.towers.map(b=>pip(b,'T'+b.tier,es)).join('')+'</span><span>'+
    row.racks.map(b=>pip(b,es?(b.barracks==='melee'?'Cuartel cuerpo a cuerpo':'Cuartel a distancia'):(b.barracks==='melee'?'Melee barracks':'Ranged barracks'),es)).join('')+
    '</span><strong class="'+(row.clear?'breach':open(front)?'vulnerable':'')+'">'+(front&&open(front)?'◇ ':'')+label+'</strong></div>'
}
function defenses(f,ours,es){
  const core=f.core
  return '<section class="defenses"><div class="fort-row fort-key"><b>'+(es?'Carril':'Lane')+'</b><span>'+(es?'Torres':'Towers')+'</span><span>'+(es?'Cuarteles':'Barracks')+'</span><strong>'+(es?'Frente · PV':'Front · HP')+'</strong></div>'+
    f.lanes.map((row,i)=>laneRow(row,i,es)).join('')+
    '<div class="base-line"><b>'+(es?'Interior':'Inner')+'</b><span>'+f.inner.map((b,i)=>pip(b,(es?'Interior ':'Inner ')+(i+1),es)).join('')+'</span><div class="core-life'+(open(core)?' vulnerable':'')+'"><b>'+(open(core)?'◇ ':'')+(es?'Ancestro':'Ancient')+'</b> '+hp(core)+' / '+core.maxHp+'<i style="--life:'+pct(core)+'%"></i></div></div>'+
    '<p>'+advice(f,ours,es)+'</p></section>'
}
export function matchBoard(state,me,es,rosters,radio,score,elapsed){
  const fronts=[0,1].map(t=>publicFront(state,t))
  const assault=fronts.every(Boolean)
  // Stacked screens and reading order start at home. Wide screens keep
  // Radiant on the left, matching the map and the live team strip.
  const teams=[me.team,1-me.team].map(t=>{
    const name=sides[t]
    const ours=t===me.team
    const players=state.players.filter(p=>p.team===t)
    const up=players.filter(p=>p.alive??p.hp>0).length
    const side=ours?(es?'Tu equipo':'Your team'):(es?'Rival':'Opponent')
    const standing=up+'/'+players.length+(es?' con vida':' alive')
    return '<section class="board-team" data-side="'+t+'" aria-label="'+name+' · '+side+'">'+
      '<header><strong>'+name+'</strong><span>'+side+'</span><b>'+standing+'</b></header>'+
      (assault?defenses(fronts[t],ours,es):'')+rosters[t]+'</section>'
  }).join('')
  const goal=es?'Abre un carril, derriba las dos torres interiores y destruye el Ancestro. A media vida, lleva otra oleada.':'Clear one lane, take both inner towers and destroy the Ancient. At half health, bring a newer wave.'
  const wave=waveClock(state,es)
  const key=assault?'<small>◇ = '+(es?'Escudo abierto':'Shield open')+'</small>':''
  return '<div class="match-board" lang="'+(es?'es':'en')+'"><div class="board-rule"><time>'+elapsed+'</time>'+
    '<span class="board-wave">'+wave+'</span>'+key+'<div class="board-radio">'+radio+
    '<button type="button" data-panel="map">'+(es?'Mapa táctico':'Tactical map')+' <span aria-hidden="true">→</span></button></div></div>'+
    '<div class="board-content">'+score+guardBoard(state,me,es)+'<div class="board-sides">'+teams+'</div>'+
    (assault?'<p class="board-goal">'+goal+'</p>':'')+'</div></div>'
}

// The clock ticks under a held Tab. Keep the radio button mounted through
// pointer down and up, and leave unchanged rosters and their scroll position alone.
export function refreshBoard(current,html){
  const template=current.ownerDocument.createElement('template')
  template.innerHTML=html
  const next=template.content.firstElementChild
  const head=current.firstElementChild,updated=next.firstElementChild
  if(current.lang!==next.lang||head.children.length!==updated.children.length){
    current.replaceWith(next)
    return
  }
  for(let i=head.children.length-1;i>=0;i--){
    const old=head.children[i],fresh=updated.children[i]
    if(!old.isEqualNode(fresh))old.replaceWith(fresh)
  }
  if(!current.lastElementChild.isEqualNode(next.lastElementChild))
    current.lastElementChild.replaceWith(next.lastElementChild)
}

// Keep the live strip small. Recompute a side only on a new published snapshot.
export function fieldStatus(id){
  let last,language
  const set=(node,value)=>{if(node.textContent!==value)node.textContent=value}
  return (state,observed,es)=>{
    const face=id('field-face'),stamp=portrait(observed)
    if(face.dataset.tile!==stamp){face.dataset.tile=stamp;face.style.backgroundPosition=stamp}
    const wave=id('wave-clock'),label=waveClock(state,es).replace(/ s$/,'\u00a0s')
    set(wave,label);if(wave.hidden===!!label)wave.hidden=!label
    if(language===es&&last?.structures===state.structures&&last?.sockets===state.sockets&&last?.variant===state.variant)return
    last=state;language=es
    for(const [team,side] of ['rad','dire'].entries()){
      const row=id(side+'-lineup'),f=publicFront(state,team),{text,towers,post}=frontDisplay(f,es)
      if(row.dataset.front!==text)row.dataset.front=text
      if(post!==row.dataset.frontPost){
        if(post)row.dataset.frontPost=post
        else delete row.dataset.frontPost
      }
      if(row.dataset.towers!==towers){
        if(towers)row.dataset.towers=towers
        else delete row.dataset.towers
      }
      const danger=!!f&&(open(f.core)||f.inner.some(open)||text.startsWith('◇'))
      if(row.hasAttribute('data-breach')!==danger)row.toggleAttribute('data-breach',danger)
    }
  }
}
