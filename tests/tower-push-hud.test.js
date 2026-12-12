import test from 'node:test'
import assert from 'node:assert/strict'
import {towerPushText} from '../client/tower-push.js'

const state = {time:183, phase:'live', matchId:'m', observerId:'p'}
const owner = {id:'p', connected:true, hp:90, deaths:1, credits:6000}
const picture = {phase:'self', ownerId:'p', viewedId:'p', matchId:'m', deaths:1}
const push = {start:180, until:360, eligibleAt:183, damage:0, awarded:0, completedAt:null}
function draw(record = push, time = state.time, lang = 'en', frame = picture) {
  return towerPushText({...state,time}, {...owner,towerPush:record}, frame, lang)
}

test('each live window announces and shows personal damage until expiry, including the short final window', () => {
  for (let start=180; start<=2340; start+=180) {
    const until = Math.min(start+180,2400)
    const record = {...push,start,until,eligibleAt:start+3}
    assert.equal(draw(record,start-0.01),'')
    assert.match(draw(record,start),/^In 3 s · With your wave, hit exposed towers · 0\/25 HP · Up to 50 CR$/)
    assert.match(draw(record,start+2.9,'es'),/^En 1 s · Con tu oleada, daña torres expuestas · 0\/25 PV · Hasta 50 CR$/)
    assert.match(draw(record,start+3),/^With your wave/)
    assert.match(draw({...record,damage:24.9},until-0.01,'es',{...picture,overhead:true}),/24\/25 PV/)
    assert.equal(draw(record,until),'')
  }
})

test('mid-window join announces until the personal eligibility time', () => {
  const joined = {...push,eligibleAt:253}
  assert.match(draw(joined,250),/^In 3 s/)
  assert.match(draw(joined,253),/^With your wave/)
  assert.equal(draw({...joined,damage:1},252),'')
})

test('four-second receipt uses the exact projected delta, including partial and capped awards', () => {
  for (const awarded of [0,13,50]) {
    const done = {...push,damage:25,awarded,completedAt:200}
    assert.equal(draw(done,199.99),'')
    assert.equal(draw(done,200),'Tower push complete · +'+awarded+' CR')
    assert.equal(draw(done,203.99,'es'),'Asedio completado · +'+awarded+' CR')
    assert.equal(draw(done,204),'')
    assert.equal(draw({...done,completedAt:359},360),'')
  }
})

test('silence for foreign, stale, paused, disconnected, dead or non-live views', () => {
  const me = {...owner,towerPush:push}
  for (const diff of [{phase:'assembly'},{phase:'ended'},{paused:true},{result:{}},{time:NaN},{observerId:'q'},{matchId:''}])
    assert.equal(towerPushText({...state,...diff},me,picture,'en'),'')
  for (const diff of [{hp:0},{connected:false},{towerPush:null}])
    assert.equal(towerPushText(state,{...me,...diff},picture,'en'),'')
  for (const diff of [{phase:'fall'},{ownerId:'q'},{viewedId:'q'},{deaths:0},{matchId:'old'}])
    assert.equal(draw(push,183,'en',{...picture,...diff}),'')
  assert.equal(draw(push,183,'es',null),'')
})

test('invalid or inconsistent owner records stay silent', () => {
  for (const diff of [{start:179},{start:181},{until:359},{eligibleAt:182},{eligibleAt:360},{eligibleAt:NaN},
    {damage:-1},{damage:26},{damage:NaN},{damage:25},{completedAt:185},{awarded:1},
    ...[{completedAt:182},{awarded:51},{awarded:-1},{awarded:1.5}].map(bad=>({damage:25,completedAt:185,...bad}))])
    assert.equal(draw({...push,...diff},186),'')
})
