import test from 'node:test'
import assert from 'node:assert/strict'
import {armoryConfirmation} from '../client/armory-confirmation.js'

const state = {matchId:'round-a',ack:924,phase:'live'}
const order = {matchId:state.matchId,ownerId:'p7',kind:'basket',seq:520,revision:14,items:['rifle','smoke']}
const receipt = {revision:15,inputSeq:520,type:'purchase',items:['rifle','smoke'],cost:2600,balance:400}
const owner = {id:'p7',credits:400,armoryReceipt:receipt}
const confirm = (r,patch={}) => armoryConfirmation(order,state,{...owner,armoryReceipt:{...receipt,...r},...patch})

test('accepted live purchase and dead queued basket use the owner transaction sequence', () => {
  for (const type of ['purchase','queued']) {
    const decision=confirm({type})
    assert.equal(decision.accepted,true)
    assert.equal(decision.receipt.inputSeq,520)
  }
})

test('an advancement of the wire ACK, same contents, other seat or match cannot trigger a return', () => {
  assert.equal(armoryConfirmation(null,state,owner),null)
  assert.equal(armoryConfirmation(order,state,{...owner,armoryReceipt:null}),null)
  assert.equal(armoryConfirmation(order,{...state,matchId:'next'},owner),null)
  assert.equal(confirm({}, {id:'p8'}),null)
  for(const patch of [{inputSeq:undefined},{inputSeq:519},{inputSeq:521},{revision:14},{revision:13},
    {type:'refund'},{type:'loan'},{items:[]},{items:['smoke','rifle']},{items:['rifle','flare']}]) {
    assert.equal(confirm(patch),null)
  }
})

test('a matching refusal leaves the panel actionable and an unrelated notice leaves confirmation pending', () => {
  const decision=confirm({type:'notice',action:'armory',reason:'afford',message:'Insufficient credits'})
  assert.equal(decision.accepted,false)
  assert.equal(decision.receipt.message,'Insufficient credits')
  assert.equal(confirm({type:'notice',action:'report'}),null)
  assert.equal(confirm({type:'notice',action:'armory',inputSeq:519}),null)
})

test('a queued order which settles at reinforcement before the next snapshot still correlates; it needs one submission', () => {
  const freshState={...state,ack:533}
  assert.equal(armoryConfirmation(order,freshState,{...owner,hp:100}).accepted,true)
  assert.equal(armoryConfirmation({...order,seq:522},freshState,{...owner,hp:100}),null)
})

test('one-click loan requires the same explicit request, owner, round and death', () => {
  const loan={...order,kind:'loan',death:3,items:[]}
  const election={death:3,requested:true,status:'pending',inputSeq:520}
  const choice=(patch,s=state) => armoryConfirmation(loan,s,{...owner,loanElection:{...election,...patch}})
  assert.deepEqual(choice({}),{accepted:true,loan:true})
  assert.deepEqual(choice({status:'granted'}),{accepted:true,loan:true})
  assert.deepEqual(choice({status:'ineligible'}),{accepted:false,loan:true})
  for(const patch of [{death:2},{inputSeq:519},{requested:false},{status:'declined'}]) assert.equal(choice(patch),null)
  assert.equal(choice({}, {...state,matchId:'other'}),null)
  assert.equal(armoryConfirmation(order,state,{...owner,armoryReceipt:null,loanElection:election}),null)
})
