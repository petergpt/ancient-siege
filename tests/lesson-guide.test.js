import test from 'node:test'
import assert from 'node:assert/strict'
import { BUILDINGS, TRAINING_ROUTES } from '../game/map.js'
import { lessonGuide } from '../client/lesson-guide.js'

const key = action => ({ map: 'L', interact: 'J', forward: 'W', fire: 'LMB' })[action]

for (const team of [0, 1]) test('rotation offers both navigable destinations for team ' + team, () => {
  const [start, next] = TRAINING_ROUTES[team]
  const me = { ...start, team, yaw: Math.atan2(next.x - start.x, start.z - next.z) }
  const state = { mode: 'training', lesson: { title: 'Call the rotation', goal: next }, structures: BUILDINGS }
  const guide = lessonGuide(state, me, key)
  assert.equal(guide.options.length, 2)
  assert.match(guide.text, /Head straight onto the gold route/)
  assert.match(guide.text, new RegExp('Mid outer tower ' + (team ? 'NE' : 'SW')))
  assert.match(guide.text, /Open L for both routes/)
  for (const choice of guide.options) {
    assert.ok(choice.route.length >= 2)
    const end = choice.route.at(-1)
    assert.ok(Math.hypot(end.x - choice.point.x, end.z - choice.point.z) < .02)
  }
  assert.equal(lessonGuide({ mode: 'practice' }, me, key), null)
})

test('both timed channels use the selected binding in objective and instruction', () => {
  for (const [title, action] of [['Plant at the Ancient', 'plant'], ['Disarm the charge', 'defuse']]) {
    const guide = lessonGuide({mode:'training',lesson:{title,text:'Hold Interact'}}, {x:0,z:0}, key)
    assert.equal(guide.title, 'Hold J to ' + action)
    assert.match(guide.text, /Hold J/)
  }
})

test('Spanish lessons use the selected controls, localized headings and compass',()=>{
  const me={x:0,z:0,yaw:0}
  const training={mode:'training',lesson:{title:'Cross the mid ramp',goal:{x:-7,z:-7}}}
  const first=lessonGuide(training,me,key,'es')
  assert.equal(first.title,'Cruza la rampa central')
  assert.match(first.text,/con W.*NO · 10\sm/)
  assert.match(lessonGuide(training,me,key,'es',true).text,/palanca/)
  for(const [step,title,action] of [[4,'Plant at the Ancient','Coloca'],[5,'Disarm the charge','Desactiva']]){
    const near={mode:'training',lesson:{step,title,goal:me}}
    assert.match(lessonGuide(near,me,key,'es').text,/Mantén J/)
    assert.match(lessonGuide(near,me,key,'es',true).text,/Mantén Usar/)
    const far=lessonGuide(near,{...me,x:10},key,'es',true)
    assert.match(far.label,new RegExp(action))
    assert.match(far.text,/mantén Usar/)
  }
  const tour={mode:'tour',lesson:{title:'Upper river pit',goal:{x:5,z:-6}}}
  const visit=lessonGuide(tour,me,key,'es',true)
  assert.equal(visit.title,'Foso superior del río')
  assert.match(visit.text,/Toca el minimapa/)
  assert.doesNotMatch(visit.text,/Pulsa L|Open/)
  assert.match(lessonGuide(tour,me,key,'en',true).text,/Tap the minimap/)
})
