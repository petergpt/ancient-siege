import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {WEAPONS, initPlayerCombat} from '../game/combat.js'

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
const form = html.match(/<form id="starter-shop"[\s\S]*?<\/form>/)?.[0]

test('the first HTML armory matches the funded starting wallet and every versioned gun', () => {
  const owner = initPlayerCombat({})
  assert(form)
  assert.equal(Number(form.match(/data-credits="(\d+)"/)[1]), owner.credits)
  const cards = [...form.matchAll(/<input\b[^>]+\bdata-starter-weapon="[^"]+"[^>]*>/g)].map(match=>match[0])
  assert.equal(cards.length, Object.keys(WEAPONS).length)
  assert.equal(cards.filter(card=>card.includes(' checked')).length, 1)
  for (const id of Object.keys(WEAPONS)) {
    const gun = WEAPONS[id], card = cards.find(card=>card.includes('data-starter-weapon="'+id+'"'))
    assert(card, id)
    assert(card.includes('data-price="'+gun.price+'"'))
    assert(card.includes('data-name="'+gun.name+'"'))
    assert(card.includes(gun.mag+' / '+gun.reserve+'"'))
    assert.equal(card.includes(' disabled'),gun.price>owner.credits)
  }
  assert(form.includes('data-starter-free'))
  assert.equal(WEAPONS[owner.sidearm.id].price,0)
  assert.equal(form.match(/<strong data-starter-title>([^<]+)/)[1],WEAPONS.rifle.name)
  assert(form.includes('data-starter-balance>'+(owner.credits-WEAPONS.rifle.price).toLocaleString('en-US')+' CR<'))
})

test('the camera choices form a separate group with first person selected on a fresh visit', () => {
  const choices = [...form.matchAll(/<input\b[^>]+\bdata-camera-view="([^"]+)"[^>]*>/g)]
  assert.deepEqual(choices.map(match=>match[1]), ['first-person', 'overhead'])
  assert(choices.every(match=>match[0].includes('name="starter-camera"') && match[0].includes('type="radio"')))
  assert.match(choices[0][0], /\bchecked\b/)
  assert.doesNotMatch(choices[1][0], /\bchecked\b/)
})
