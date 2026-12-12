import test from 'node:test'
import assert from 'node:assert/strict'
import { loanTerms, reinforcementLoan } from '../client/reinforcement.js'

const dead = { deaths: 3, hp: 0, respawnAt: 120 }
const returned = { deaths: 3, hp: 100, respawnAt: 0 }
const receipt = (status, extra = {}) => ({
  death: 3,
  requested: status !== 'declined',
  status,
  ...extra,
})

test('the optional loan stays open for all pad choices and paid baskets', () => {
  assert.match(loanTerms, /After queued purchases.*empty primary.*under 1,250/)
  for (const destination of ['fountain', 'top', 'mid', 'bottom']) {
    for (const credits of [500, 1250, 6000]) {
      const seat = { ...dead, credits, queuedBuy: ['rifle'], reinforcement: { destination } }
      const open = reinforcementLoan(seat, 115)
      assert.equal(open.choosing, true)
      assert.equal(open.selected, '')
      assert.match(open.text, /Fountain or forward/)
      const pending = reinforcementLoan({ ...seat, loanElection: receipt('pending') }, 116)
      assert.equal(pending.selected, 'request')
      assert.match(pending.text, /requested/)
      const declined = reinforcementLoan({ ...seat, loanElection: receipt('declined') }, 117)
      assert.equal(declined.selected, 'decline')
      assert.match(declined.text, /change your choice/)
    }
  }
})

test('the recorded outcome survives reopening with a different current wallet or primary', () => {
  const reopen = (status, extra) => reinforcementLoan({
    ...returned, credits: 5600, primary: { id: 'carbine' }, loanElection: receipt(status, extra),
  }, 145)
  assert.match(reopen('granted').text, /SMG issued at reinforcement/)
  assert.equal(reopen('granted', { source: 'fountain', at: 125 }).text, 'Bound Compact SMG claimed at the Fountain.')
  assert.equal(reopen('granted').choosing, false)
  assert.match(reopen('declined').text, /declined/)
  assert.match(reopen('ineligible', { reason: 'primary' }).text, /primary slot was filled/)
  assert.match(reopen('ineligible', { reason: 'credits', balance: 1250 }).text, /1,250 credits at reinforcement/)
  assert.match(reopen('ineligible', { reason: 'credits' }).text, /1,250 or more credits/)
})

test('a fresh life, an Aegis reform and a previous death do not offer stale decisions', () => {
  assert.equal(reinforcementLoan(returned, 145), null)
  assert.equal(reinforcementLoan({ ...dead, reviveAt: 118 }, 117), null)
  assert.equal(reinforcementLoan({ ...returned, deaths: 4, loanElection: receipt('granted') }, 145), null)
  assert.equal(reinforcementLoan({ ...dead, deaths: 4, loanElection: receipt('granted') }, 117).selected, '')
})
