import test from 'node:test'
import assert from 'node:assert/strict'
import {openingPushText} from '../client/opening-push.js'

const state = {phase:'live', time:20, matchId:'match', observerId:'p1'}
const start = {until:180, count:0, awarded:0, completedAt:null}
const owner = {id:'p1', hp:100, deaths:0}
const picture = {phase:'self', ownerId:'p1', viewedId:'p1', matchId:'match', deaths:0}
function text(push, snapshot = {}, frame = picture, lang = 'en') {
  return openingPushText({...state,...snapshot}, {...owner,openingPush:push}, frame, lang)
}

test('opening progress follows the owner in assembly and both live cameras', () => {
  assert.match(text(start,{phase:'assembly',time:-12}), /Last-hit visible lane creeps · 0\/2/)
  for (const overhead of [true,false]) {
    assert.match(text({...start,count:1},{},{...picture,overhead},'es'), /a la vista · 1\/2 · Hasta 100 CR$/)
  }
  assert.equal(text(start,{time:180}), '')
})

test('completion displays precisely the award through its four-second deadline', () => {
  for (const awarded of [0,17,100]) {
    const done = {...start,count:2,awarded,completedAt:179.9}
    assert.equal(text(done,{time:183.89}), 'Opening push complete · 2/2 · +'+awarded+' CR')
    assert.equal(text(done,{time:183.9}), '')
    assert.equal(text(done,{time:179}), '')
  }
})

test('withheld, inconsistent, foreign, dead and terminal projections are silent', () => {
  for (const push of [undefined,{...start,awarded:100},{...start,count:3},{...start,count:2}])
    assert.equal(text(push), '')
  for (const snapshot of [{result:{}},{phase:'ended'},{paused:true},{observerId:'p2'}])
    assert.equal(text(start,snapshot), '')
  for (const frame of [null,{...picture,ownerId:'p2'},{...picture,viewedId:'p2'},
    {...picture,matchId:'old'},{...picture,deaths:1},{...picture,phase:'fall'}])
    assert.equal(text(start,{},frame), '')
  assert.equal(openingPushText(state,{...owner,hp:0,openingPush:start},picture,'en'), '')
})
