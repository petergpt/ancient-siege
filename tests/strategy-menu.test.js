import test from 'node:test'
import assert from 'node:assert/strict'
import {matchBoard} from '../client/victory-path.js'
import {overviewRoster} from '../client/ui.js'
import {mapOrders,postDetail} from '../client/map-orders.js'
import {siegeOffer} from '../client/siege-orders.js'
import {nextSiege} from '../game/siege-plan.js'

test('both scoreboards count public survivors, keep the local mark and omit private rival gear and credits',()=>{
  for(const es of [false,true])for(const team of [0,1]){
    const me={id:'self',team,role:'scout',name:'Me',alive:true,credits:0,weapon:'ally-kit'}
    const ally={id:'pal',team,role:'warden',name:'Player <A>',alive:false,hp:100,bot:true}
    const rival={id:'away',team:1-team,role:'medic',name:'Rival',alive:true,hp:0,weapon:'rival-kit',credits:9387}
    const state={players:[me,ally,rival],phase:'live',time:61,variant:'ancient-assault'}
    const rows=[0,1].map(side=>overviewRoster(state,me,side,es))
    const html=matchBoard(state,me,es,rows,'<button data-panel="comms">Radio</button>','','1:01')
    assert.match(html,/Player &lt;A&gt;/)
    assert.match(html,es?/1\/2 con vida/:/1\/2 alive/)
    assert.match(html,es?/1\/1 con vida/:/1\/1 alive/)
    assert.match(html,es?/BOT · Caído/:/BOT · Down/)
    assert.match(html,es?/OLEADA · 29 s/i:/Wave · 29 s/)
    assert.match(html,/ally-kit/)
    assert.doesNotMatch(html,/rival-kit|9[,. ]?387/)
    assert.match(html,es?/Mapa táctico/:/Tactical map/)
    for(const panel of ['map','comms'])assert(html.indexOf('data-panel="'+panel+'"')<html.indexOf('board-sides'))
  }
})

test('shared headings distinguish the three paired lane actions and the public transfer in either language',()=>{
  for(const es of [false,true]){
    const html=mapOrders(es)
    assert.match(html,es?/Solo equipo/:/Team only/)
    assert.match(html,es?/Defender[\s\S]*Avanzar/:/Defend[\s\S]*Push/)
    assert.equal((html.match(/data-lane-hold=/g)||[]).length,3)
    assert.equal((html.match(/data-lane-order=/g)||[]).length,3)
    assert.equal((html.match(/aria-describedby="answer-note"/g)||[]).length,2)
    const plan={...nextSiege(1),orders:[null,null],launched:[null,null]}
    assert.match(siegeOffer(plan,1,0,null,es).hint,es?/Ambos equipos/:/Both teams/)
    assert.match(siegeOffer(plan,1,0,'mid',es).hint,es?/pública y definitiva/:/public and final/)
    assert.equal(postDetail({type:'barracks',hp:44.1},es),es?'Cuartel · 45 PV':'Barracks · 45 HP')
    assert.equal(postDetail({type:'ancient'},es),es?'Ancestro':'Ancient')
    assert.equal(postDetail(null,es),'')
  }
})
