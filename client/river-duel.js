import {shopItemName} from './personal-supplies.js'
import {portrait} from './victory-path.js'

// A static midpoint and the owner's own pose are enough to keep both opening
// positions in view. Following a rival would give away movement behind cover.
export function duelCamera(duel,owner,aspect,look,zoom){
  const {x,z,span,width=span*.8,depth=span*.8}=duel.crossing
  // The near bank is magnified by perspective. Leave space for both bottom
  // HUD corners and the far player's health bar, even at a compact aspect.
  const scale=zoom*Math.max(1.05,depth/11.6+.25,width/(11.4*Math.max(.35,aspect))+.24)
  const dx=x-owner.x,dz=z-owner.z
  const extent=Math.min(1,span*.51/Math.max(.1,Math.hypot(dx,dz)))
  return {zoom:scale,look:{x:dx*extent+look.x,z:dz*extent+.5+depth*.055+look.z}}
}

export function duelReview(duel,team,es){
  const rows=duel.rounds.map((round,i)=>{
    const {hits,shots}=round.stats[team]
    const win=round.winner===team
    const result=round.winner==null?(es?'Tiempo':'Time'):win?(es?'Ganada':'Won'):(es?'Perdida':'Lost')
    const gun=shopItemName(round.weapon,es)
    const elapsed=round.duration.toFixed(1).replace('.',es?',':'.')
    const accuracy=shots?hits+'/'+shots+(es?' aciertos':' hits'):(es?'Sin disparos':'No shots')
    return '<li><span>'+(i+1)+'</span><b data-weapon="'+round.weapon+'" class="fountain-gun" aria-hidden="true"></b>'+
      '<strong>'+gun+'</strong><span>'+accuracy+'</span>'+
      '<time>'+elapsed+' s</time><em data-result="'+(round.winner==null?'draw':win?'won':'lost')+'">'+result+'</em></li>'
  }).join('')
  return rows?'<ol class="duel-review" aria-label="'+(es?'Rondas':'Rounds')+'">'+rows+'</ol>':''
}

export function duelBoard(state,me,es,clock){
  const d=state.duel
  const rule=es?'Gana con '+d.target+' bajas':'First to '+d.target+' kills'
  const side=team=>'<div class="duel-side" data-side="'+team+'"><i class="board-face" style="background-position:'+
    portrait({role:me.role,team})+'" aria-hidden="true"></i><span>'+(team===me.team?(es?'Tú':'You'):'Rival')+
    '</span><strong>'+d.scores[team]+'</strong></div>'
  // Use the same Radiant / Dire order as the live score, on either bank.
  return '<div class="match-board duel-board" lang="'+(es?'es':'en')+'"><div class="board-rule"><time>'+clock+'</time>'+
    '<strong>'+rule+'</strong></div><div class="board-content"><div class="duel-strip">'+side(0)+
    '<div class="duel-now"><span>'+(es?'Ronda ':'Round ')+d.round+'</span><b>'+shopItemName(d.weapon,es)+'</b></div>'+
    side(1)+'</div>'+duelReview(d,me.team,es)+'</div></div>'
}
