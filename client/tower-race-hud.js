import {isOpeningAssembly} from '../game/opening.js'

export function raceName(language, singleLane = false) {
  if (singleLane) return language === 'es' ? 'Asalto central' : 'Mid Rush'
  return language === 'es' ? 'Carrera de torres' : 'Tower Race'
}

// Teach the shield rule on the first quiet stretch of a solo run. Once
// contact starts the tower, danger and shot readouts take priority.
export function createRaceIntro(seen, markSeen) {
  let match, started = null
  return function intro(state, hero, language, {enabled, running, follow, touch} = {}) {
    if (seen || !state.towerRace || state.mode !== 'practice' || state.time < 4 ||
        state.time >= 15 || state.phase !== 'live' || state.paused || state.result ||
        !hero || hero.deaths > 0 || !(hero.hp > 0) || state.observerId !== hero.id) return ''
    if (match !== state.matchId) {
      match = state.matchId
      started = null
    }
    if (!enabled || hero.lastFired >= 0 || hero.lastDamaged >= 0 ||
        state.structures.some(t => t.type === 'tower' && t.hp > 0 && t.shieldOpen)) return ''
    if (started === null) started = state.time
    if (state.time - started >= 5) {
      seen = true
      markSeen()
      return ''
    }
    const es = language === 'es'
    if (running || !(touch || follow))
      return es ? 'Escolta a tus tropas para bajar los escudos' : 'Escort your troops to lower tower shields'
    const key = touch ? (es ? 'Correr' : 'Run lane') : follow
    return key + (es ? ' · Sigue a tus tropas para bajar escudos' : ' · Follow your troops to lower shields')
  }
}

export function towerRaceGoal(state, team, language, onRoad = false) {
  const es = language === 'es', value = state.towerRace.towerValue;
  // The route card already names the player's next objective. Keep the
  // scoring key at the horn, then leave the center free for local warnings.
  if (onRoad && state.time >= 4) return '';
  const scoring = es ? 'Torre +'+value+' · Baja directa de héroe +1' : 'Tower +'+value+' · Direct hero kill +1';
  if (onRoad) return scoring;
  const alive = b => b.type === 'tower' && b.hp > 0 && (!state.singleLane || b.lane === 'mid' || b.tier === 4);
  const open = state.structures.filter(b => alive(b) && b.shieldOpen);
  const lowest = list => list.reduce((cur,b) => !cur || b.hp/b.maxHp < cur.hp/cur.maxHp ? b : cur, null);
  const home = lowest(open.filter(b => b.team === team));
  const tower = home || lowest(open);
  // Show a way to change the lead when the clock gets short. Never replace
  // an open home tower, a committed run or a more immediate local warning.
  const {endsAt,totals}=state.towerRace;
  const left=endsAt-state.time, gap=totals?.[1-team]-totals?.[team];
  const swing=!home && left>0 && left<=45 && gap>0 && gap<=value &&
    state.structures.some(b=>b.team!==team && alive(b));
  const outcome=gap===value?(es?'empata':'to tie'):(es?'da la ventaja':'to lead');
  if(swing && !tower)return es?'Una torre '+outcome+' · +'+value:'One tower '+outcome+' · +'+value;
  if (!tower) return state.time < 8 ? scoring : '';
  const lane = es ? ({mid:'Central',top:'Superior',bottom:'Inferior'}[tower.lane] ?? 'Base') :
    (tower.lane ? tower.lane[0].toUpperCase()+tower.lane.slice(1) : 'Base');
  const action = home ? (es?'Defiende':'Defend') : (es?'Ataca':'Push');
  const post=tower.tier===4?(es?'torre interior':'inner tower'):lane+' T'+tower.tier;
  if(swing)return action+' '+post+' · +'+value+' '+(es?(gap===value?'para empatar':'para liderar'):outcome);
  return action+' '+post+' · '+(es?'Escudo abierto':'Shield open')+' · '+value+' '+(es?'puntos':'points');
}

export function towerRaceBreakdown(score, language, singleLane = false) {
  if (!score) return '';
  const es = language === 'es';
  const headings = es ? ['Equipo','Torres ×'+score.towerValue,'Bajas directas','Puntos'] :
    ['Team','Towers ×'+score.towerValue,'Direct hero kills','Points'];
  const rows = ['Radiant','Dire'].map((side,i) =>
    '<tr><th scope="row">'+side+'</th><td>'+score.towers[i]+'</td><td>'+score.finishes[i]+'</td><td><b>'+score.totals[i]+'</b></td></tr>').join('');
  return '<table class="tower-race-breakdown"><caption>'+raceName(language,singleLane)+'</caption><thead><tr>'+
    headings.map(s=>'<th scope="col">'+s+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table>';
}

export function matchClockValue(snapshot) {
  if(isOpeningAssembly(snapshot) && snapshot.time<0)return Math.ceil(-snapshot.time);
  if(snapshot.duel)return Math.max(0, Math.ceil(snapshot.duel.endsAt - snapshot.time));
  return snapshot.towerRace ? Math.max(0, Math.ceil(snapshot.towerRace.endsAt - snapshot.time)) : snapshot.time;
}
