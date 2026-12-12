import assert from 'node:assert/strict'
import test from 'node:test'
import {createGame, snapshot, stepGame, setInput} from '../game/core.js'
import {FOUNTAINS} from '../game/map.js'
import {readInput} from '../server/protocol.js'
import {budgetPicks, canBorrowAtFountain, awaitingFountainLoan, fountainShop} from '../client/fountain-shop.js'

test('the same free loan action precedes both stock views and is absent from services',()=>{
  for(const [language,copy] of [['en','Borrow SMG · Free'],['es','Préstamo SMG · Gratis']]){
    const html=fountainShop(language,null,'tower-race')
    assert.equal((html.match(/data-press="loan"/g)??[]).length,1)
    const ledger=html.slice(html.indexOf('class="fountain-ledger"'),html.indexOf('class="fountain-rack"'))
    assert(ledger.includes(copy))
    assert.match(ledger,/type="button" id="fountain-loan" data-press="loan" hidden/)
    assert.doesNotMatch(html,/Loan available|Préstamo disponible/)
    assert.equal((html.match(/data-item="smg"/g)??[]).length,1,'Keep the paid choice for savings')
    assert.match(fountainShop(language,null,'tower-race','fountain',true),/data-fountain-catalog aria-expanded="false"/)
    assert.match(fountainShop(language,null,'tower-race','field',true),/data-fountain-catalog aria-expanded="true"/)
  }
})

test('only a live owner with a server offer and an empty primary below the cutoff sees a loan',()=>{
  const state={phase:'live',mode:'practice',observerId:'p0'}
  const owner={id:'p0',hp:100,team:0,...FOUNTAINS[0],credits:1249,loanEligible:true}
  assert(canBorrowAtFountain(state,owner))
  assert(!canBorrowAtFountain(state,null))
  for(const change of [{mode:'range'},{phase:'assembly'},{phase:'ended'},{result:{}},{paused:true},
      {waitingFor:1},{observerId:'p1'}])
    assert(!canBorrowAtFountain({...state,...change},owner),JSON.stringify(change))
  for(const change of [{credits:1250},{credits:4000},{loanEligible:false},{loanEligible:undefined},
      {hp:0},{primary:{id:'smg'}},{primary:{id:'smg',loan:true}},{connected:false},{x:owner.x+7.1}])
    assert(!canBorrowAtFountain(state,{...owner,...change}),JSON.stringify(change))
})

test('a live loan waits only for its own match, owner, life and unacknowledged input',()=>{
  const state={matchId:'1',ack:12},owner={id:'p0',deaths:1,ack:12}
  const claim={match:'1',owner:'p0',death:1,seq:13}
  assert(awaitingFountainLoan(state,owner,claim))
  assert(!awaitingFountainLoan(state,owner,null))
  assert(!awaitingFountainLoan({...state,ack:13},owner,claim))
  assert(!awaitingFountainLoan({...state,ack:undefined},{...owner,ack:14},claim))
  for(const change of [{match:'2'},{owner:'p1'},{death:2}])
    assert(!awaitingFountainLoan(state,owner,{...claim,...change}))
})

test('budget picks include affordable supplies, retain drafts and respect pack slots',()=>{
  const choices=(patch,basket=[])=>[...budgetPicks({credits:1000,...patch},'',basket,'tower-race')].sort()
  assert.deepEqual(choices({}),['flare','heavy','orb','smoke'])
  assert.deepEqual(choices({credits:200}),['flare'])
  assert.deepEqual(choices({credits:224},['flare']),['flare'])
  assert.deepEqual(choices({credits:0},['rifle']),['rifle'])
  assert.deepEqual(choices({utility:['flare','orb']}),['heavy'])
  assert.deepEqual(choices({utility:['flare']},['orb']),['heavy','orb'])
  assert.deepEqual(choices({credits:1300},['flare']),['flare','heavy','orb','smoke'])
  assert.deepEqual(choices({credits:0}),[])
})

test('a real Tower Race return yields one free SMG and forfeits the offer on departure',()=>{
  for(const leave of [false,true]){
    const g=createGame({mode:'practice',variant:'tower-race',seed:912})
    const p=g.players[0]
    for(const body of g.players)body.bot=false
    g.phase='live';g.time=2;p.protectionUntil=-1;p.credits=1000
    g.damage(p,100,g.players[5],'rifle')
    assert.equal(p.hp,0)
    for(let i=0;i<64*20&&!p.hp;i++)stepGame(g)
    const offer=()=>{
      const s=snapshot(g,p.id)
      return canBorrowAtFountain(s,s.players.find(x=>x.id===p.id))
    }
    assert.equal(p.credits,1000);assert(offer())
    if(leave){
      const {x,z}=p
      Object.assign(p,{x:0,z:0})
      stepGame(g)
      Object.assign(p,{x,z})
      stepGame(g)
      assert(!offer())
    }
    for(const seq of [1,2]){
      assert(setInput(g,p.id,readInput({seq,loan:true},'tower-race')))
      stepGame(g)
    }
    assert(!offer())
    assert.equal(p.credits,1000)
    assert.equal(g.events.filter(e=>e.type==='loan'&&e.actor===p.id).length,leave?0:1)
    if(leave)assert(!p.primary)
    else {assert.equal(p.primary.id,'smg');assert(p.primary.loan)}
  }
})
