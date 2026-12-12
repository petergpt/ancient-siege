import test from 'node:test'
import assert from 'node:assert/strict'
import {reviewAnchor,reviewLabel} from '../client/debrief.js'
import {frameForEvent} from '../client/replay-player.js'
import {courtCenter} from '../client/replay-court.js'

test('a timestamp links to a recorded tick, keeping the localized event description',()=>{
  const event={tick:9047,t:116.359375,type:'structure_destroyed'}
  assert.deepEqual(reviewAnchor(event,'Cayó la torre'),{tick:9047,label:'1:56 · Cayó la torre'})
  assert.deepEqual(reviewAnchor({tick:0,t:-25},'Opening'),{tick:0,label:'−0:25 · Opening'})
  for(const invalid of [{t:10,type:'strategy_pick'},{tick:12},{tick:-1,t:10},{tick:1.5,t:10},{tick:55,t:Infinity}])
    assert.equal(reviewAnchor(invalid,'unavailable'),null)
  assert.equal(reviewAnchor({tick:256,t:4,type:'strategy_trade'},'Interpretation'),null)
})

test('review only names verified sites and keeps the localized ledger description',()=>{
  const tower={type:'structure_destroyed',entity:'tower-1-inner-1'}
  assert.equal(reviewLabel(tower,'Fallback',false),'Dire · Inner tower 2 fell')
  assert.equal(reviewLabel(tower,'Cayó la torre interior',true),'Cayó la torre interior')
  assert.equal(reviewLabel({...tower,entity:'barracks-0-mid-melee'},'Fallback',false),'Radiant · Mid melee barracks fell')
  assert.equal(reviewLabel({...tower,entity:'unknown'},'Fallback',false),'Fallback')
  assert.equal(reviewLabel({type:'result',winner:0,reason:'Ancient destroyed'},'',false),'Radiant won · Ancient destroyed')
  assert.equal(reviewLabel({type:'result',winner:null},'Draw',false),'Draw')
  const hit={type:'elimination',actor:'p4',target:'p8'}
  assert.equal(reviewLabel(hit,'',true,{p4:'M',p8:'A'}),'M eliminó a A')
  assert.equal(reviewLabel(hit,'',false,{p8:'A'}),'A was eliminated')
  assert.equal(reviewLabel(hit,'Anonymous',false,{}),'Anonymous')
})

test('the close map requires the matching recorded Ancient, including zero coordinates',()=>{
  const dire={id:'core-1',x:0,z:-80}
  const geometry={obstacles:[{id:'tower-0-inner-0',x:10,z:20},dire]}
  assert.equal(courtCenter(geometry,1),dire)
  assert.equal(courtCenter(geometry,0),null)
  assert.equal(courtCenter(geometry,null),null)
  assert.equal(courtCenter({},0),null)
  assert.equal(courtCenter({obstacles:[{...dire,x:NaN}]},1),null)
})

test('event navigation shows the first pose that includes the event, including the short final interval',()=>{
  const m={interval:8,finalTick:57341}
  for(const [tick,frame] of [[0,0],[1,8],[8,8],[9047,9048],[57336,57336],[57337,57341],[57341,57341]])
    assert.equal(frameForEvent(m,tick),frame)
  for(const tick of [undefined,-1,NaN,'7',7.1,57342])assert.equal(frameForEvent(m,tick),null)
  assert.equal(frameForEvent({...m,interval:0},50),null)
  assert.equal(frameForEvent({...m,finalTick:undefined},50),null)
})
