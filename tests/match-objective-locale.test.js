import test from 'node:test'
import assert from 'node:assert/strict'
import {matchObjective,matchPhase} from '../client/ui.js'
import {homeDefense} from '../client/home-defense.js'

function match(team=0) {
  const me={id:'p'+team*5,team,hp:100,connected:true,x:0,z:0}
  const sockets=[0,1].map(team=>({team,id:'socket'+team,x:0,z:0,armedAt:null,exposed:false}))
  const state={phase:'live',time:50,mode:'practice',observerId:me.id,players:[me],structures:[],sockets}
  const keys={interact:'J',fire:'LMB',map:'M'}
  const read=(language,owner=me)=>matchObjective(state,owner,key=>keys[key],language)
  const pair=(en,es)=>{assert.equal(read('en'),en);assert.equal(read('es'),es)}
  return {state,me,keys,read,pair,own:sockets[team],enemy:sockets[1-team]}
}

test('phase preserves the assembly clock and both five-minute boundaries in each language',()=>{
  for (const [time,en,es] of [[-1/64,'Assembly','Preparación'],[0,'Day','Día'],[299.99,'Day','Día'],
      [300,'Night','Noche'],[599.99,'Night','Noche'],[600,'Day','Día']]) {
    assert.equal(matchPhase(time,'en'),en);assert.equal(matchPhase(time,'es'),es)
  }
})

test('terminal, pause, waiting and the two opening objectives retain precedence and original English',()=>{
  const {state,pair}=match()
  Object.assign(state,{phase:'ended',paused:true,waitingFor:2,time:-1})
  pair('Match complete','Partida terminada')
  state.phase='live';state.result={winner:null};pair('Match complete','Partida terminada')
  delete state.result
  for (const mode of ['practice','range','training','tour']) {
    state.mode=mode
    pair('Match paused','Partida en pausa')
  }
  state.mode='private';pair('Match paused by host','El anfitrión ha pausado la partida')
  state.mode='practice'
  state.paused=false;pair('Waiting for players','Esperando jugadores')
  state.waitingFor=0;pair('Buy equipment at your fountain','Compra equipo en tu fuente')
  state.time=39.99;pair('Escort your opening wave','Escolta tu primera oleada')
  state.time=40;pair('Escort a wave to open a tower shield','Escolta una oleada para abrir el escudo de una torre')
})

test('only the current legal structure nearest the owner provides its lane and kind',()=>{
  for (const team of [0,1]) for (const [lane,name] of [['top','superior'],['mid','central'],['bottom','inferior']])
    for(const type of ['tower','barracks']){
      const {state,pair}=match(team), other=1-team
      const target={lane,type,hp:200,shieldOpen:true,team:other,x:5,z:0}
      state.structures=[{...target,team,x:0},{...target,shieldOpen:false,x:1},{...target,hp:0,x:2},
        {...target,lane:'mid',type:'tower',x:30},target]
      pair('Their '+lane[0].toUpperCase()+lane.slice(1)+' '+type+' shield is open',
        (type==='tower'?'Torre':'Cuartel')+' '+name+' rival · Escudo abierto')
    }
})

test('exposed but closed, expired, out-of-reach and actionable sockets retain their different instructions and physical key',()=>{
  for(const team of [0,1]){
    const {state,me,keys,enemy,pair}=match(team)
    Object.assign(enemy,{exposed:true,reason:'clock expired'})
    pair('Too late to arm the device','Se agotó el tiempo para armar la carga')
    enemy.reason='escort required';pair('Escort a wave to the enemy socket','Escolta una oleada hasta el punto de colocación enemigo')
    Object.assign(enemy,{shieldOpen:true,reason:'ready'});me.x=1.51
    pair('Reach the enemy socket to plant','Acércate al punto enemigo para colocar la carga')
    me.x=1.5;pair('Hold J to plant the device','Mantén J para colocar la carga')
    keys.interact='MB4';pair('Hold MB4 to plant the device','Mantén MB4 para colocar la carga')
    me.rearmUntil=state.time+1;pair('Wait to plant the device','Espera para colocar la carga')
    state.time=me.rearmUntil;pair('Hold MB4 to plant the device','Mantén MB4 para colocar la carga')
    me.hp=0;pair('Enemy Ancient exposed','Ancestro enemigo expuesto')
    me.hp=80;me.connected=false;pair('Enemy Ancient exposed','Ancestro enemigo expuesto')
    me.connected=true;state.observerId='other';pair('Enemy Ancient exposed','Ancestro enemigo expuesto')
    enemy.armedAt=state.time;pair('Defend the armed device','Defiende la carga armada')
  }
})

test('the ready plant uses the held alternate after equipment rearm and yields to the owner’s actual channel',()=>{
  for (const team of [0,1]){
    const {state,me,enemy,own,pair}=match(team)
    Object.assign(enemy,{exposed:true,shieldOpen:true,reason:'ready'})
    me.equipmentInteractHeld=true
    assert.equal(matchObjective(state,me,()=> 'J','en',['MB4','J']),'Release MB4 + J, then hold MB4 to plant the device')
    assert.equal(matchObjective(state,me,()=> 'J','es',['MB4','J']),'Suelta MB4 + J, luego mantén MB4 para colocar la carga')
    enemy.channel={type:'plant',playerId:me.id,start:49,end:53}
    me.siegeChannel='plant'
    pair('','')
    own.armedAt=50
    pair('Defuse your Ancient','Desactiva la carga de tu Ancestro')
    own.armedAt=null
    delete enemy.channel
    delete me.siegeChannel
    pair('Hold J to plant the device','Mantén J para colocar la carga')
  }
})

test('armed objectives keep own-site priority, private recipient and ally-cover distinction on both sides',()=>{
  for(const team of [0,1]){
    const {state,me,own,enemy,pair}=match(team)
    enemy.armedAt=49;pair('Defend the armed device','Defiende la carga armada')
    own.armedAt=49;pair('Hold J to defuse the device','Mantén J para desactivar la carga')
    const ally={id:'other',team,hp:100,siegeChannel:'defuse'}
    state.players.push(ally);pair('Cover the defuser','Cubre a quien desactiva la carga')
    me.siegeChannel='defuse';pair('Defuse your Ancient','Desactiva la carga de tu Ancestro')
    me.siegeChannel=null;ally.team=1-team;pair('Hold J to defuse the device','Mantén J para desactivar la carga')
  }
})

test('local defuse retains its bound key through reload; only its confirmed owner channel replaces it',()=>{
  for(const team of [0,1]){
    const {state,me,own,pair}=match(team)
    own.armedAt=49;own.fuseEnd=50.25;me.reloadUntil=53;me.x=1.5
    pair('Hold J to defuse the device','Mantén J para desactivar la carga')
    me.equipmentInteractHeld=true
    assert.equal(matchObjective(state,me,()=> 'J','es',['MB4']),'Suelta MB4, luego mantén MB4 para desactivar la carga')
    me.x=1.5001;pair('Defuse your Ancient','Desactiva la carga de tu Ancestro')
    me.x=1;me.rearmUntil=state.time+1;pair('Defuse your Ancient','Desactiva la carga de tu Ancestro')
    me.rearmUntil=state.time;me.siegeChannel='defuse'
    pair('Defuse your Ancient','Desactiva la carga de tu Ancestro')
    own.channel={type:'defuse',playerId:me.id,start:49,end:54};pair('','')
    state.observerId='other';pair('Defuse your Ancient','Desactiva la carga de tu Ancestro')
    state.observerId=me.id;me.hp=0;pair('Defuse your Ancient','Desactiva la carga de tu Ancestro')
    me.hp=30;me.connected=false;pair('Defuse your Ancient','Desactiva la carga de tu Ancestro')
  }
})

test('home defense localizes the title and situation for the same threatened side and target',()=>{
  for(const team of [0,1]){
    const {state,me,own}=match(team),side=['Radiant','Dire'][team]
    const tower={team,tier:4,hp:150,shieldOpen:true},other={...tower,shieldOpen:false}
    const openTower=['Shield open. Clear the escort wave.','Escudo abierto. Elimina la escolta.']
    const check=(en,es,englishSituation,spanishSituation)=>{
      const english=homeDefense(state,me),spanish=homeDefense(state,me,'es')
      assert.equal(english.title,en); assert.equal(spanish.title,es)
      assert.equal(english.situation, englishSituation); assert.equal(spanish.situation, spanishSituation)
      assert.equal(english.target,spanish.target)
    }
    state.structures=[tower,other];check(side+' inner towers vulnerable','Torres interiores de '+side+' vulnerables',...openTower)
    other.hp=0;check(side+' · Last inner tower','Última torre interior de '+side,...openTower)
    own.exposed=true;check(side+' Ancient exposed','Ancestro de '+side+' expuesto','Socket shield closed. Stop the next escort wave.','Escudo cerrado. Detén la próxima escolta.')
    own.armedAt=49;assert.equal(homeDefense(state,me,'es'),null)
  }
})

test('the objective localizes range counts and delegates other lessons',()=>{
  const {state,pair}=match()
  state.mode='range';state.range={hits:7,shots:10,kills:4}
  pair('Range · 7 hits / 10 shots · 4 eliminations','Campo · 7 impactos / 10 disparos · 4 bajas')
  state.range={hits:1,shots:1,kills:1}
  pair('Range · 1 hit / 1 shot · 1 elimination','Campo · 1 impacto / 1 disparo · 1 baja')
  delete state.range;state.mode='training';state.lesson={title:'Plant at the Ancient',text:'Hold Interact.'}
  pair('Hold J to plant','Mantén J para colocar la carga')
  state.lesson={title:'Disarm the charge',text:'Hold Interact.'}
  pair('Hold J to defuse','Mantén J para desactivar la carga')
})
