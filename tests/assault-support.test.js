import test from 'node:test'
import assert from 'node:assert/strict'
import {assaultSupportRounds} from '../game/combat.js'
import {assaultWeaponPurpose} from '../client/weapon-purpose.js'

test('an Assault rifle description follows the same rule as its rounds',()=>{
  for (const mode of ['practice','private','unranked','range','tour','training']) {
    for (const variant of ['regular','tower-race','loadout','lane-camp','ancient-assault']) {
      const options={mode,variant}
      const assault=variant==='ancient-assault' && ['practice','private','unranked'].includes(mode)
      for (const weapon of ['support','rifle','carbine','smg','marksman','scatter','heavy','pistol']) {
        const special=assault && weapon==='support'
        assert.equal(assaultSupportRounds(options,weapon),special)
        for (const es of [true,false]) {
          const purpose=assaultWeaponPurpose(options,weapon,es)
          if (special) assert.match(purpose,es?/torres sin escudo.*súbditos/:/open towers.*creep/)
          else assert.equal(purpose,'')
        }
      }
    }
  }
})
