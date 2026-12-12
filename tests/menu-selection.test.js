import test from 'node:test'
import assert from 'node:assert/strict'
import {initialSelection, starterEntry} from '../client/menu-selection.js'

const entry = query => starterEntry(initialSelection(query))

test('Mid Rush is a solo shortcut and never leaks into a queue or private room', () => {
  assert.deepEqual(entry(''),{variant:'tower-race', roster:'5v5', mode:'practice', room:''})
  assert.deepEqual(entry('?mode=mid-rush'),{...entry(''),singleLane:true})
  for(const party of ['create','join','unranked']){
    const opts=starterEntry({party,choice:'mid-rush',room:'ABCDEF'})
    assert.equal(opts.variant,'tower-race')
    assert.equal(opts.singleLane,undefined)
  }
  for(const suffix of ['&room=AB1234','&roster=6v6','&mode=tower-race'])
    assert.equal(entry('?mode=mid-rush'+suffix).singleLane,undefined)
})

test('mode links resolve to the native variant and roster', () => {
  for (const variant of ['regular', 'ancient-assault', 'tower-race', 'loadout', 'lane-camp']) {
    assert.deepEqual(entry('?mode=' + variant), {variant, roster:'5v5', mode:'practice', room:''})
  }
  assert.deepEqual(entry('?mode=loadout&roster=6v6'), {variant:'loadout', roster:'6v6', mode:'practice', room:''})
  assert.equal(entry('?mode=tower-race&roster=6v6').roster, '5v5')
  assert.deepEqual(entry('?mode=unknown&roster=6v6'), entry(''))
})

test('room links select the private party while preserving the mode', () => {
  assert.deepEqual(entry('?room=c0FFee&mode=lane-camp'), {
    variant:'lane-camp', roster:'5v5', mode:'private', room:'C0FFEE',
  })
  for (const room of ['', 'ABCDE', 'ABCXYZ', 'ABCDEF0']) {
    assert.deepEqual(entry('?room=' + room), entry(''))
  }
})
