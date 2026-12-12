import {localPlay} from './match-host.js'
import {assaultEnding} from './result-beat.js'
import {assaultMoments} from './assault-moments.js'
import {supportStats} from './support-feedback.js'
import {raceTowerDamage} from './lane-record.js'

function conclusion(path,beat,es,{esc,clock}){
  if(!path.length)return (beat.base?'<p id="result-base"><time>'+clock(beat.base.t)+'</time> '+esc(beat.base.text)+'</p>':'')+
    (beat.plant?'<p class="result-plant"><time>'+clock(beat.plant.t)+'</time> '+esc(beat.plant.text)+'</p>':'')
  const sharedFinish=path.filter(row=>row.kind==='ancient').length===2
  const steps=path.map(row=>{
    const by=row.by?'<small>'+esc(row.by)+'</small>':''
    const time=Number.isFinite(row.at)?'<time>'+clock(row.at)+'</time>':''
    const team=row.team===undefined?'':' data-team="'+row.team+'"'
    if(localPlay||!row.camera)return '<li'+team+'><div>'+time+'<strong>'+esc(row.title)+'</strong>'+by+'</div></li>'
    const side=row.team?'Dire':'Radiant'
    const watch=sharedFinish?(es?'Ver golpe de '+side:'Watch '+side+'’s hit'):
      row.kind==='ancient'?(es?'Ver golpe final':'Watch final hit'):(es?'Ver fractura':'Watch fracture')
    return '<li'+team+'><button type="button" data-finish-play="'+row.key+'" aria-label="'+esc(watch+' · '+clock(row.at)+' · '+row.by)+'">'+
      time+'<strong>'+watch+'</strong>'+by+'</button></li>'
  })
  return '<section class="result-path" aria-label="'+(es?'Desenlace':'How it ended')+'"><ol>'+steps.join('')+'</ol></section>'
}

export function resultOverview(state,me,beat,es,format){
  const {esc,clock,icon}=format
  const damage=raceTowerDamage(state,me)
  const tower=damage===null?'':'<div class="result-tower-damage"><dt>'+
    (es?'Daño a torres':'Tower damage')+'</dt><dd>'+damage+'</dd></div>'
  const stats=[
    damage===null?[me.kills,es?'eliminaciones':'eliminations',es?'eliminación':'elimination']:
      [me.kills,es?'bajas':'kills',es?'baja':'kill'],
    [me.deaths,es?'muertes':'deaths',es?'muerte':'death'],
    [me.assists,es?'asistencias':'assists',es?'asistencia':'assist'],
  ].filter(([n])=>Number.isInteger(n)&&n>=0)
  if(damage===null)stats.push(...supportStats(me,es))
  const joined=me.matchXp?.reinforcement?.joined
  if(state.variant==='ancient-assault'&&Number.isSafeInteger(joined)&&joined>0)
    stats.push([joined,es?'refuerzos':'reinforcements',es?'refuerzo':'reinforcement'])
  const owner=esc(me.name||'')
  const path=assaultEnding(state,me,es)
  const moments=assaultMoments(state,me,es)
  // An owner's final hit already has a prominent review button above.
  const plays=localPlay?[]:moments?.rows.filter(row=>!path.some(step=>step.camera===me.id&&step.tick===row.tick)).map(row=>
    '<li><button type="button" data-play-tick="'+row.tick+'" aria-label="'+esc((es?'Ver jugada':'Watch play')+' · '+clock(row.at)+' · '+row.text)+'">'+
    '<time>'+clock(row.at)+'</time><span>'+icon(row.icon)+esc(row.text)+'</span><i aria-hidden="true"></i></button></li>')
  return '<section id="result-beat" aria-labelledby="result-decision"'+(beat.site?' data-site="'+beat.site+'"':'')+'>'+
    conclusion(path,beat,es,format)+
    '<div class="result-personal"><div class="result-contribution" data-team="'+me.team+'">'+
      '<span class="result-portrait" data-role="'+esc(me.role??'')+'" aria-hidden="true"></span>'+
      '<div class="result-identity"><strong>'+owner+'</strong><span>'+esc(beat.role??'')+'</span>'+
      (moments?'<span class="result-rank">'+esc(moments.rank)+'</span>':'')+'</div>'+
      '<dl aria-label="'+(es?'Totales del operador':'Operator totals')+'">'+tower+stats.map(([n,plural,singular])=>
        '<div><dt>'+(n===1?singular:plural)+'</dt><dd>'+n+'</dd></div>').join('')+'</dl>'+
    '</div>'+
    (moments?'<section class="result-plays" aria-labelledby="result-plays-title"><h3 id="result-plays-title">'+
      (plays.length?moments.heading:moments.rows.length?(es?'Tu aportación':'Your contribution'):es?'Próxima partida':'Next match')+'</h3>'+
      (plays.length?'<ol>'+plays.join('')+'</ol>':'<p>'+esc(moments.rows.map(row=>row.text).join(' · ')||moments.tip)+'</p>')+'</section>':'')+
    '</div></section>'
}
