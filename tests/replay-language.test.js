import assert from 'node:assert/strict'
import test from 'node:test'
import {parseLedger} from '../client/debrief.js'
import {eventSpanish, strategySpanish} from '../client/replay-text.js'
import {endingSpanish, resultBeat} from '../client/result-beat.js'

const roster = [{id:'p0',team:0,callsign:'Finch',name:'Guest'}, {id:'p5',team:1,callsign:'Rook'}]
const header = {type:'header',tick:0,data:{matchId:'recorded-match'}}
const seat = (tick,name) => ({type:'seat',tick,data:{playerId:'p0',name}})
const plant = (id,tick) => ({type:'event',tick,data:{type:'planted',id,tick,t:tick/64-25,team:0,player:'p0',socket:'socket1'}})
const rows = [header,seat(0,'Finch'),plant(7,73377),seat(73377,'Guest'),plant(8,73377)]
const read = (language, matchId) => parseLedger(new Response(rows.map(r=>JSON.stringify(r)).join('\n')),roster,matchId,language)

test('Spanish timeline binds the name at the original event and keeps ledger values, order and same-tick handoffs',async()=>{
  const es=await read('es','recorded-match')
  const en=await read('en','recorded-match')
  assert.deepEqual(es.events,rows.filter(r=>r.type==='event').map(r=>r.data))
  assert.deepEqual(en.events,es.events)
  assert.deepEqual(es.events.map(es.describe),['Carga colocada · Finch · Ancestro de Dire','Carga colocada · Guest · Ancestro de Dire'])
  assert.deepEqual(en.events.map(en.describe),['planted   ·   Finch / socket1','planted   ·   Guest / socket1'])
  assert.equal(es.events[0].t,1121.515625)
  const wrong=await read('es','other-match')
  assert.equal(wrong.describe(wrong.events[0]),'Carga colocada · Radiant · Ancestro de Dire')
})

test('redacted objective rows distinguish team, site, action and outcome without adding an operator',()=>{
  assert.equal(eventSpanish({type:'channel_cancel'}),'Interacción interrumpida')
  assert.equal(eventSpanish({type:'channel_cancel',action:'defuse',socket:'socket0'}),'Desactivación interrumpida · Ancestro de Radiant')
  assert.equal(eventSpanish({type:'defused',team:1,socket:'socket1'}),'Carga desactivada · Dire · Ancestro de Dire')
  assert.equal(eventSpanish({type:'detonation',socket:'socket1',team:0}),'Carga detonada · Ancestro de Dire')
  assert.equal(eventSpanish({type:'result',winner:0,reason:'detonation'}),'Resultado · Victoria de Radiant · Detonación')
  assert.equal(eventSpanish({type:'result',winner:null,reason:'double detonation'}),'Resultado · Ambos Ancestros detonaron')
  assert.equal(eventSpanish({type:'shield',entity:'socket0',open:true}),'Escudo abierto · Ancestro de Radiant')
  assert.equal(eventSpanish({type:'structure_destroyed',entity:'tower-0-inner-1',defender:0,tier:4,lane:'mid'}),
    'Estructura destruida · Torre interior 2 · Radiant · carril central')
})

test('economy, combat and strategy use the recorded actors without translating names or source IDs',()=>{
  const names={p0:'Mid Gate',p5:'Open'}
  assert.equal(eventSpanish({type:'purchase',actor:'p0',items:['smg','flare']},names),'Compra · Mid Gate · Subfusil compacto, Bengala')
  assert.equal(eventSpanish({type:'elimination',actor:'p0',target:'p5'},names),'Eliminación · Mid Gate · Open')
  assert.equal(strategySpanish({type:'strategy_raid',boss:'roshan',participants:['p0','p5'],damage:326,raidStart:1,raidEnd:5.5},names),
    'Ataque a Roshan · Mid Gate y Open · 326 de daño confirmado en 4,5 s')
})

test('result headline and final playback reason preserve the recorded training outcomes',()=>{
  const reason='Training complete · Mid tower held. A teammate holds the Aegis.'
  const state={result:{reason,winner:null,time:100},lesson:{}}
  const es=endingSpanish(reason)
  assert.equal(es,'Ejercicio completado · La torre central resistió · Un compañero tiene la Égida')
  assert.equal(resultBeat(state,roster[0],[],'es').headline,es)
  assert.equal(resultBeat(state,roster[0],[],'en').headline,reason)
})
