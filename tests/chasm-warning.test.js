import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame, snapshot} from '../game/core.js'
import {tickField, damageField} from '../game/field.js'
import {primingChasm, chasmReadout, chasmRadioKey} from '../client/chasm-warning.js'

const tick = 1 / 64
function at(g,time) {
  g.time=time
  g.tick=Math.round((time+25)*64)
  tickField(g,tick)
}
const game=()=>Object.assign(createGame({mode:'private',seed:4310}),{phase:'live'})
function assertWindow(g,side,deadline) {
  for(const [time,remaining] of [[deadline-15-tick,null],[deadline-15,15],[deadline-9.25,10],[deadline-.25,1],[deadline,0]]){
    at(g,time)
    for(const p of [g.players[0],g.players[5]]){
      const view=snapshot(g,p.id),site=primingChasm(view)
      if(!remaining){assert.equal(site,null);continue}
      assert.equal(site.side,side)
      assert.equal(site.previewAt,deadline)
      assert.equal(site.id,'site-chasm-'+side)
      const name=side==='top'?'North':'South'
      assert.equal(chasmReadout(site,time),'Tormentor · '+name+' chasm · Opens in '+remaining+' s')
      assert.equal(chasmRadioKey(site),name+' Tormentor chasm priming')
      assert.equal(chasmReadout(site,time,'es'),'Tormentor · Sima '+(side==='top'?'norte':'sur')+' · Se abre en '+remaining+' s')
      assert.equal(view.field.filter(f=>f.type==='chasm'&&Number.isFinite(f.previewAt)).length,1)
      assert.equal(view.field.some(f=>f.type==='tormentor'),false)
      if(remaining===10)assert.equal(view.events.some(e=>e.type==='chasm_priming'),false,'late join after event lifetime')
    }
  }
  const event=g.events.filter(e=>e.type==='chasm_priming'&&e.at===deadline)
  assert.equal(event.length,1)
  assert.equal(event[0].t,deadline-15)
  assert.equal(event[0].side,side)
  assert.equal(g.events.filter(e=>e.type==='boss-awake'&&e.boss==='tormentor'&&e.t===deadline).length,1)
  assert.equal(g.field.find(f=>f.type==='chasm'&&f.side===side).previewAt,undefined)
  assert.equal(g.field.find(f=>f.type==='tormentor'&&f.hp>0).pit,side)
}

test('both seats receive the 15-second warning, then the opposite chasm after the real kill and eight-minute cooldown',()=>{
  const g=game()
  assertWindow(g,'bottom',900)
  const boss=g.field.find(f=>f.type==='tormentor')
  const far=snapshot(g,'p0').field.find(f=>f.type==='tormentor')
  assert.equal(far.hp,undefined)
  const carrier=g.players[0]
  Object.assign(carrier,{x:boss.x,y:boss.y,z:boss.z})
  at(g,930)
  assert.equal(damageField(g,boss,boss.hp,carrier),3600)
  assert.ok(g.field.some(x=>x.type==='horn'))
  assertWindow(g,'top',1410)
})

test('chasm readout ignores unrelated previews, invalid public states, expired deadlines and stopped matches',()=>{
  const active={kind:'site',type:'chasm',side:'bottom',previewAt:900}
  for(const wrong of [{kind:'boss'},{type:'rune'},{side:'unregistered'},{previewAt:Infinity},{previewAt:null},{previewAt:885}]){
    assert.equal(primingChasm({time:885,phase:'live',field:[{...active,...wrong}]}),null)
  }
  for(const phase of ['assembly','ended']){
    assert.equal(primingChasm({time:885,phase,field:[active]}),null)
  }
  assert.equal(chasmReadout(null,900),'')
})
