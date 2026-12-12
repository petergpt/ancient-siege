import test from 'node:test'
import assert from 'node:assert/strict'
import {contextualSupply,nearbyInstruction,nearbyObjectiveHint} from '../client/ui.js'

const owner = {id:'p7', team:1, hp:58, connected:true, x:0, z:0,
  slot:'primary', primary:{id:'smg', mag:22, reserve:84}}
const ammo = {id:'lane-ammo-1', kind:'pickup', type:'ammo', charge:1, x:1, z:0}
const state = {phase:'live', time:25, observerId:owner.id, field:[ammo]}
const hint = (player=owner, snapshot=state, language='en', held=[]) =>
  nearbyObjectiveHint(snapshot, player, null, language==='es'?'J':'E', held, '', null, language)

test('the loaded owner can weigh the lane case hold against the reserve they can actually receive',()=>{
  assert.equal(hint(), 'Hold E for 0.75 s · 28 Compact SMG reserve rounds')
  assert.equal(hint({...owner,equipmentInteractHeld:true},state,'es',['J']),
    'Suelta J, luego mantén J durante 0,75 s · 28 cartuchos de reserva · Subfusil compacto')
  const almostFull={...owner,primary:{...owner.primary,reserve:111}}
  assert.equal(hint(almostFull), 'Hold E for 0.75 s · 1 Compact SMG reserve round')
  assert.equal(hint(almostFull,state,'es'), 'Mantén J durante 0,75 s · 1 cartucho de reserva · Subfusil compacto')
})

test('an eligible lane or camp case names the first carried weapon with reserve room from any slot',()=>{
  for(const slot of ['knife','primary','sidearm']){
    const player={...owner,slot,sidearm:{id:'pistol',mag:4,reserve:58}}
    for(const drop of [ammo,{...ammo,id:'camp-case',expires:50}]){
      const snapshot={...state,field:[drop]}
      assert.equal(hint(player,snapshot),'Hold E for 0.75 s · 28 Compact SMG reserve rounds')
      assert.equal(hint({...player,primary:{...owner.primary,reserve:112}},snapshot),'Hold E for 0.75 s · 2 Service pistol reserve rounds')
    }
  }
})

test('reserve terms require an eligible scoped case and a living owner with room in a carried firearm',()=>{
  for(const player of [{...owner,hp:0},{...owner,connected:false},
    {...owner,primary:{...owner.primary,reserve:112}}]) assert.doesNotMatch(hint(player),/reserve/)
  for(const snapshot of [{...state,observerId:'p6'},{...state,paused:true},{...state,result:{}},{...state,field:[]},
    ...[{charge:0},{charge:undefined},{taken:true},{x:2.01}].map(row=>({...state,field:[{...ammo,...row}]}))])
    assert.doesNotMatch(hint(owner,snapshot),/reserve/)
  assert.equal(nearbyObjectiveHint(state,owner,null,'E',[],'Recover dropped rifle'),'Recover dropped rifle')
})

test('a local case on a cold HUD takes priority over automatic fountain guidance and preserves a pinned route',()=>{
  const player={...owner,slot:'knife',primary:null,sidearm:{id:'pistol',mag:0,reserve:0}}
  const camp={...ammo,id:'field-drop-59',expires:50}
  const view={...state,field:[camp]}
  const fountain={kind:'fountain',text:'Dire fountain buy zone · 91 m S'}
  const context=(s=view,p=player,gear='')=>nearbyInstruction(s,p,null,'E',[],gear)
  const offer=context()
  assert.equal(offer.text,'Hold E for 0.75 s · 15 Service pistol reserve rounds')
  assert.equal(contextualSupply(offer,fountain,'auto'),true)
  assert.equal(contextualSupply(offer,fountain,'fountain'),false)
  assert.equal(contextualSupply(offer,{kind:'watcher'},'watcher:site-watcher-top'),false)
  for(const s of [{...view,observerId:'p2'},{...view,field:[]},{...view,time:50},
    {...view,field:[{...camp,taken:true}]},{...view,field:[{...camp,charge:0}]}]){
    assert.doesNotMatch(nearbyObjectiveHint(s,player,null,'E'),/reserve rounds/)
    assert.equal(contextualSupply(context(s),fountain,'auto'),false)
  }
  assert.equal(contextualSupply(context(view,{...player,sidearm:{...player.sidearm,reserve:60}}),fountain,'auto'),false)
  assert.equal(contextualSupply(context(view,player,'Recover dropped rifle'),fountain,'auto'),false)
})
