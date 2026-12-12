import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {rampartSlot} from '../client/rampart.js'
import {WEAPONS} from '../game/firearms.js'
import {initPlayerCombat} from '../game/combat.js'

const roles=['scout','warden','quartermaster','medic','trickster']
test('every selection centres the right hero, preserves arrow order and turns both flanks inward',()=>{
  for (let selected=0;selected<roles.length;selected++){
    const slots=roles.map((_,i)=>rampartSlot(selected,i))
    assert.equal(slots[selected].offset,0)
    assert.deepEqual(slots.map(s=>s.offset).sort((a,b)=>a-b),[-2,-1,0,1,2])
    for(const [i,{offset,flip}] of slots.entries()){
      assert.equal((selected+offset+5)%5,i)
      assert.equal((i>=3)!==flip,offset<0)
    }
  }
})

test('both factions have distinct alpha masters, compact cutouts and every affordable loadout',()=>{
  const seen=new Set()
  const check=(name,height)=>{
    const buf=readFileSync(new URL('../assets/rampart/'+name+'.webp',import.meta.url))
    assert.equal(buf.toString('ascii',8,16),'WEBPVP8X',name)
    assert.ok(buf[20]&16,name+' has alpha')
    assert.equal(buf.readUIntLE(27,3)+1,height,name)
    const hash=createHash('sha256').update(buf).digest('hex')
    assert.ok(!seen.has(hash),name+' duplicate')
    seen.add(hash)
  }
  const {credits}=initPlayerCombat({})
  for (const side of ['radiant','dire']) for (const role of roles) {
    const stem=side+'-'+role
    check(stem+'-sm',1024)
    for(const [id,gun] of Object.entries(WEAPONS)){
      if (gun.price>credits)continue
      if (id==='rifle') check(stem,2560)
      else check(stem+'-'+id,1536)
    }
  }
  for(const id of Object.keys(WEAPONS))check('gun-'+id,630)
})
