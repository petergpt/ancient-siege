import test from 'node:test'
import assert from 'node:assert/strict'
import {assaultRewards,assaultThresholds,roles,waveXpRules} from '../game/hero-talents.js'
import {earningGuide,nextBenefit,showTalents} from '../client/hero-talents.js'

test('the level page is available to the living owner from assembly, including before the first XP',()=>{
  let requests=0
  const body={querySelector(){requests++}}
  const state={variant:'ancient-assault',phase:'assembly',observerId:'p1'}
  const owner={role:'medic',id:'p1',hp:100,matchXp:{level:1,xp:0}}
  showTalents(body,state,owner,'en')
  assert.equal(requests,1)
  showTalents(body,{...state,phase:'live'},owner,'es')
  assert.equal(requests,2)
  for(const changes of [{result:{}},{variant:'tower-race'},{observerId:'p2'},{phase:'ended'}])
    showTalents(body,{...state,...changes},owner,'en')
  for(const changes of [{hp:0},{matchXp:null},{role:'unknown'}])
    showTalents(body,state,{...owner,...changes},'en')
  assert.equal(requests,2)
})

test('remaining XP points to the next concrete benefit, with a different fourth level for every role',()=>{
  for(const es of [false,true]){
    const fourth=new Set()
    for(const role of Object.keys(roles)){
      const text=assaultThresholds.map((xp,i)=>nextBenefit(role,{
        xp:xp+5,level:i+1,target:assaultThresholds[i+1]??null
      },es))
      for(let i=0;i<4;i++){
        const left=assaultThresholds[i+1]-assaultThresholds[i]-5
        assert(text[i].startsWith(left+(es?' XP para el nivel ':' XP to level ')+(i+2)))
      }
      assert.match(text[1],es?/Recarga.*10 %/:/cooldown.*10%/)
      assert.match(text[0],es?/talento/:/talent/)
      assert.match(text[1],/\+250 CR/)
      assert.match(text[2],/\+400 CR/)
      assert.doesNotMatch(text[3],/CR/)
      fourth.add(text[2])
      assert.match(text[3],es?/dos refuerzos.*baliza/:/two reinforcements.*beacon/)
      assert.equal(nextBenefit(role,{level:5,xp:assaultThresholds[4],target:null},es),'')
    }
    assert.equal(fourth.size,Object.keys(roles).length)
  }
})

test('both earning guides list every current reward and distinguish repeatable actions from limited awards',()=>{
  const ordered=values=>values.sort((a,b)=>a-b)
  for(const es of [false,true]){
    const guide=earningGuide(es)
    const payouts=[...guide.matchAll(/<li><b>\+(\d+)<\/b>/g)].map(m=>Number(m[1]))
    assert.deepEqual(ordered(payouts),ordered(Object.values(assaultRewards)))
    const hint=(level,earned=false)=>earningGuide(es,level,earned).match(/<summary>(.*?)<\/summary>/)[1]
    const early=hint(waveXpRules.throughLevel),late=hint(waveXpRules.throughLevel+1)
    assert.equal(early,hint(1))
    assert(early.includes(assaultRewards.wave+' XP'))
    assert.match(early,es?/cada oleada.*grito/:/each wave clash.*battle cry/)
    const earned=hint(1,true)
    assert.match(earned,es?/por oleada/:/per wave/)
    assert.doesNotMatch(earned,/grito|cry/)
    assert.doesNotMatch(late,/oleada|wave/)
    assert.match(guide,es?/primer grito que alcance/:/first cry that reaches/)
    assert(late.includes('+'+assaultRewards.laneAssist)&&late.includes('+'+assaultRewards.finish))
    assert(guide.includes(waveXpRules.range+' m')&&guide.includes(waveXpRules.activeSeconds+' s'))
    assert.match(guide,es?/Una vez por compañero/:/Once per teammate/)
    assert.match(guide,es?/Una vez por torre/:/Once per tower/)
    assert.match(guide,es?/Cada partida empieza/:/Each match starts/)
    assert.match(guide,/20 m.*6 s/)
  }
})
