import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createGame,snapshot} from '../game/core.js'
import {heightAt} from '../game/map.js'
import {measureSmoke} from '../game/smoke.js'
import {receiptText,recapText,recapAttack,personalFinishGroup,finishGroupText,beginReceiptSession,renderEngagementFeedback,observePriorCreepFinish} from '../client/engagement-feedback.js'

test('victim recaps translate named non-operator attacks while preserving the authorized facts',()=>{
  const tower={kind:'tower',at:49.046875,hits:3,span:1.21875,attack:'Tower bolt'}
  assert.equal(recapAttack(tower,'es'),'Proyectil de torre')
  assert.equal(recapAttack(tower,'en'),'Tower bolt')
  assert.equal(recapText(tower,'es'),'Último golpe · Torre · Proyectil de torre · dirección desconocida\nDaño reciente (todas las fuentes) · 3 impactos en 1.2 s')
  for(const [kind,attack,label] of [['creep','Ranged bolt','Proyectil a distancia'],['creep','Siege round','Disparo de asedio'],['neutral','Tormentor pulse','Pulso del Tormentor'],['field','Battlefield damage','Daño del campo de batalla']]){
    assert.equal(recapAttack({kind,attack},'es'),label)
  }
  const operator={kind:'operator',name:'Tower bolt',attack:'Compact SMG',hits:4,span:1.921875,bearing:'ahead'}
  assert.match(recapText(operator,'es'),/Operador Tower bolt · Compact SMG · de frente/)
  assert.equal(recapAttack({...operator,attack:'Tower bolt'},'es'),'Tower bolt')
  assert.equal(recapAttack({kind:'neutral',attack:'Previously recorded attack'},'es'),'Previously recorded attack')
})

const at=(p,x,z)=>Object.assign(p,{x,y:heightAt(x,z),z,yaw:0,pitch:0})
const own=(g,p)=>snapshot(g,p.id).players.find(v=>v.id===p.id)
function encounter() {
  const g=createGame({mode:'bot'})
  g.phase='live';g.time=15
  const [p,q]=g.players,enemy=g.players[5]
  at(p,0,3);at(q,0,4);at(enemy,0,-1)
  const creep=at({id:'test-ranged',kind:'creep',type:'ranged',hp:10,maxHp:100,team:1,lane:'mid'},0,0)
  g.creeps.push(creep)
  return {g,p,q,enemy,creep}
}
function smoke(g) {
  const cloud={id:'s',kind:'smoke',team:1,x:0,y:heightAt(0,0)+1.25,z:1.5,radius:4,burst:true,ends:g.time+10,burstAt:g.time-1}
  cloud.limits=measureSmoke(cloud,g.structures);g.effects.push(cloud)
}

test('visible creep names the finished unit; nearby recipients see their own capped share and actual team total',()=>{
  const {g,p,q,creep,enemy}=encounter()
  p.credits=5996
  g.damage(creep,10,p)
  const [a]=own(g,p).engagementReceipts, [b]=own(g,q).engagementReceipts
  assert.equal(a.unit,'ranged');assert.equal(a.unitId,creep.id);assert.equal(a.finisher,p.id)
  assert.deepEqual([a.delta,b.delta,a.teamAward,b.teamAward],[4,15,19,19])
  for(const [person,row] of [[p,a],[q,b]]){
    const ledger=g.events.find(e=>e.id===row.creditId)
    assert.deepEqual([ledger.actor,ledger.delta,ledger.balance],[person.id,row.delta,person.credits])
  }
  for(const viewer of [q,enemy])assert.equal(snapshot(g,viewer.id).players.find(v=>v.id===p.id).engagementReceipts,undefined)
  assert.deepEqual(receiptText(snapshot(g,p.id),p,a),{headline:'You eliminated ranged creep',award:'You +4 CR · nearby team +19 CR total'})
  g.time+=4.01;assert.equal(own(g,p).engagementReceipts,undefined)
})
test('smoke permits the already-known lane payout alone; later visibility cannot resolve the target',()=>{
  const {g,p,q,creep}=encounter();smoke(g)
  q.credits=6000;g.damage(creep,10,p);g.effects.length=0
  const [r]=own(g,p).engagementReceipts
  assert.deepEqual(Object.keys(r).sort(),['at','kind','delta','teamAward','creditId'].sort())
  assert.equal(r.kind,'lane');assert.equal(own(g,q).engagementReceipts,undefined)
})
test('kill and assist show public victim name and confirmed private award; impact recap uses the actual rifle and original bearing',()=>{
  const {g,p,q,enemy}=encounter()
  // Face enemy at the moment damage lands. Subsequent spectator poses cannot refine it.
  enemy.yaw=Math.PI; p.weapon='rifle'
  g.damage(enemy,30,q,'pistol');g.time+=.375;g.damage(enemy,70,p,'rifle')
  const r=own(g,enemy).deathRecap, a=own(g,p).engagementReceipts[0], b=own(g,q).engagementReceipts[0]
  assert.deepEqual([r.kind,r.attack,r.hits,r.span,r.bearing],['operator','Service rifle',2,.375,'ahead'])
  assert.match(recapText(r),/2 hits in 0.4 s/)
  assert.deepEqual([a.target,a.delta,a.role,b.target,b.delta,b.role],[enemy.id,120,'kill',enemy.id,60,'assist'])
  enemy.yaw=0;p.weapon='pistol'
  assert.deepEqual(own(g,enemy).deathRecap,r)
  assert.equal(snapshot(g,p.id).players.find(v=>v.id===enemy.id).deathRecap,undefined)
})
test('concealed shot keeps location and exact weapon out of the recap even after the smoke clears',()=>{
  const {g,p,enemy}=encounter();smoke(g);g.damage(p,100,enemy,'marksman')
  g.effects.length=0
  const r=own(g,p).deathRecap
  assert.equal(r.bearing,undefined);assert.equal(r.attack,'Gunfire');assert.equal(r.hits,1)
  assert.equal(r.kind,'operator');assert.equal(r.name,enemy.name)
})
test('tower finishing bolt names the actual source while the operator receives distinct kill credit',()=>{
  const {g,p,enemy}=encounter(),tower=g.structures.find(b=>b.team===enemy.team&&b.type==='tower')
  g.damage(p,80,enemy,'rifle');g.time+=.3;g.damage(p,28,tower)
  const r=own(g,p).deathRecap
  assert.equal(r.kind,'tower');assert.equal(r.attack,'Tower bolt');assert.equal(r.name,undefined)
  const [credit]=own(g,enemy).engagementReceipts
  assert.deepEqual([credit.role,credit.delta,credit.finisher],['credit',120,'tower'])
  assert.match(receiptText(snapshot(g,enemy.id),enemy,credit).headline,/Kill credit on Finch.*finished by Tower/)
  const event=g.events.find(e=>e.type==='elimination')
  assert.equal(event.actor,enemy.id);assert.equal(event.source,tower.id)
})
test('a living distant finisher earns a capped personal share and preserves the nearby share',()=>{
  const {g,p,q,creep}=encounter()
  // Move the source outside the share. Keep the same clear firing axis.
  at(p,4.1,20.6);p.yaw=Math.atan2(-p.x,p.z);q.yaw=Math.PI
  g.damage(creep,10,p)
  const [r]=own(g,p).engagementReceipts??[]
  assert.ok(r);assert.equal(r.outside,undefined);assert.equal(r.delta,15);assert.ok(r.creditId)
  assert.equal(r.teamAward,30);assert.equal(own(g,q).engagementReceipts[0].delta,30)
})

test('a distant finisher gets the full uncontested pool once, including a partial or capped wallet',()=>{
  for(const [balance,paid] of [[100,50],[5998,2],[6000,0]]) {
    const {g,p,q,creep}=encounter()
    at(p,4.1,20.6);p.yaw=Math.atan2(-p.x,p.z);at(q,50,50)
    p.credits=balance;creep.type='siege'
    const before=g.events.length
    assert.equal(g.damage(creep,9,p,'rifle'),9)
    assert.equal(p.credits,balance)
    assert.equal(g.damage(creep,1,p,'rifle'),1)
    assert.equal(g.damage(creep,15,p,'rifle'),0)
    const [r]=own(g,p).engagementReceipts
    assert.equal(r.delta,paid);assert.equal(r.teamAward,0);assert.equal(p.credits,balance+paid)
    assert.equal(r.outside,undefined);assert.equal(r.finisher,p.id)
    assert.equal(g.events.slice(before).filter(e=>e.type==='credits'&&e.actor===p.id).length,Number(paid>0))
  }
})
test('a smoke-hidden payment gives the spectator no finisher receipt or target identity',()=>{
  const {g,p,q,creep,enemy}=encounter()
  at(p,4.1,20.6);p.yaw=Math.atan2(-p.x,p.z)
  q.hp=0;q.spectating=p.id;smoke(g)
  g.damage(creep,10,p,'rifle')
  const [receipt]=own(g,p).engagementReceipts
  assert.equal(receipt.kind,'lane');assert.equal(receipt.delta,30)
  for(const key of ['unit','unitId','finisher','x','z'])assert.equal(receipt[key],undefined)
  const watched=snapshot(g,q.id)
  assert.equal(watched.observerId,p.id)
  const opponent=snapshot(g,enemy.id)
  for(const recipient of [watched,opponent])assert.equal(recipient.players.find(o=>o.id===p.id).engagementReceipts,undefined)
  assert.equal(own(g,q).engagementReceipts,undefined)
  const teamEvent=watched.events.find(e=>e.type==='credits'&&e.actor===p.id)
  assert.equal(teamEvent.delta,30)
  for(const key of ['unit','unitId','target','finisher','x','y','z'])assert.equal(teamEvent[key],undefined)
  assert(!opponent.events.some(e=>e.type==='credits'&&e.actor===p.id))
})
test('posthumous, disconnected, non-roster, allied and NPC sources cannot earn a distant personal bounty',()=>{
  for(const disposition of ['dead','disconnected','stale','friendly','wave']) {
    const {g,p,q,creep}=encounter()
    at(p,4.1,20.6);at(q,50,50);const before=p.credits
    if(disposition==='dead')p.hp=0
    if(disposition==='disconnected')p.connected=false
    if(disposition==='friendly')creep.team=p.team
    const source=disposition==='stale'?{...p}:disposition==='wave'?{...p,id:'allied-melee',kind:'creep'}:p
    g.damage(creep,10,source,'rifle')
    assert.equal(p.credits,before);assert.equal(own(g,p).engagementReceipts,undefined)
  }
})

test('scoped defender gains no weapon or bearing from a clear-line source outside the optic',()=>{
  const {g,p,enemy}=encounter()
  p.scoped=true;p.weapon='marksman';p.yaw=.4
  g.damage(p,100,enemy,'rifle')
  assert.equal(own(g,p).deathRecap.bearing,undefined)
  assert.equal(own(g,p).deathRecap.attack,'Gunfire')
})

test('bolt recap uses the observed launch side; a moved creep cannot reveal an unseen release point',()=>{
  const {g,p,creep}=encounter()
  at(p,0,6);at(creep,-1.7,1)
  const launch={x:1.7,y:heightAt(1.7,1),z:1}
  g.damage(p,100,creep,launch)
  assert.equal(own(g,p).deathRecap.bearing,'front right')
  const next=encounter()
  next.g.damage(next.p,100,next.creep,{x:0,y:next.p.y,z:8})
  assert.equal(own(next.g,next.p).deathRecap.bearing,undefined)
})


const personalFinish=(unitId,unit,delta,teamAward,extra={})=>({
  kind:'creep',at:22.8125,finisher:'p0',unitId,unit,delta,teamAward,...extra
})

test('two different owner finishes at the same time retain both names and the one common outside reason',()=>{
  const melee=personalFinish('first','melee',0,0,{outside:true})
  const ranged=personalFinish('second','ranged',0,0,{outside:true})
  const group=personalFinishGroup(ranged,[melee,melee,ranged],'p0')
  assert.equal(group.finishes.length,2)
  assert.deepEqual(finishGroupText(group,'en'),{
    headline:'You eliminated 2 creeps · Melee + Ranged',award:'Outside 20 m · nearby team +0 CR total'})
  assert.deepEqual(finishGroupText(group,'es'),{
    headline:'Eliminaste 2 súbditos · Cuerpo a cuerpo + A distancia',award:'Fuera de 20 m · Equipo cercano: +0 CR en total'})
  assert.equal(personalFinishGroup(ranged,[{...melee,at:ranged.at-1/64},ranged],'p0'),ranged)
})

test('concurrent remote finishes can each exceed the nearby pool and keep both real deltas',()=>{
  const ranged=personalFinish('r','ranged',30,0,{creditId:100})
  const siege=personalFinish('s','siege',50,0,{creditId:101})
  const group=personalFinishGroup(siege,[ranged,siege],'p0')
  assert.deepEqual(group.finishes,[ranged,siege])
  assert.deepEqual(finishGroupText(group,'en'),{
    headline:'You eliminated 2 creeps',award:'Ranged +30 CR / Siege +50 CR · nearby team +0 CR total'})
  assert.deepEqual(finishGroupText(group,'es'),{
    headline:'Eliminaste 2 súbditos',award:'A distancia +30 CR / Asedio +50 CR · Equipo cercano: +0 CR en total'})
  assert.equal(personalFinishGroup(siege,[{...ranged,teamAward:-1},siege],'p0'),siege)
})

test('partial, capped, outside and repeated unit outcomes keep their individual amounts and summed team credit',()=>{
  const melee=personalFinish('a','melee',4,24)
  const ranged=personalFinish('b','ranged',0,20)
  const siege=personalFinish('c','siege',0,10,{outside:true})
  const secondMelee=personalFinish('d','melee',4,4)
  const group=personalFinishGroup(siege,[melee,ranged,secondMelee,siege],'p0')
  assert.deepEqual(finishGroupText(group,'en'),{
    headline:'You eliminated 4 creeps',
    award:'Melee ×2 +4 CR each / Ranged · Wallet full / Siege · Outside 20 m · nearby team +58 CR total'})
  const paid=personalFinish('b','ranged',10,15)
  assert.deepEqual(finishGroupText(personalFinishGroup(paid,[melee,paid],'p0'),'es'),{
    headline:'Eliminaste 2 súbditos',
    award:'Cuerpo a cuerpo +4 CR / A distancia +10 CR · Equipo cercano: +39 CR en total'})
  assert.deepEqual(finishGroupText(personalFinishGroup(secondMelee,[melee,secondMelee],'p0'),'en'),{
    headline:'You eliminated 2 creeps · Melee ×2',award:'+4 CR per finish · nearby team +28 CR total'})
})

test('anonymous lane income, an ally finish, an operator assist and repeats cannot supply a missing personal target',()=>{
  const melee=personalFinish('a','melee',15,30)
  const ranged=personalFinish('b','ranged',15,30)
  const lane={kind:'lane',at:ranged.at,delta:15,teamAward:30}
  const ally=personalFinish('c','siege',15,45,{finisher:'p1'})
  const assist={kind:'operator',at:ranged.at,role:'assist',target:'p8',delta:60}
  assert.equal(personalFinishGroup(melee,[melee,melee,lane,ally,assist],'p0'),melee)
  assert.equal(personalFinishGroup(ally,[melee,ranged,ally],'p1'),ally)
  assert.equal(personalFinishGroup(lane,[melee,ranged,lane],'p0'),lane)
  const group=personalFinishGroup(ally,[melee,lane,ranged,ally],'p0')
  assert.deepEqual(group.finishes,[melee,ranged])
  assert.equal(group.share,ally)
})

// Actual F010C8 geometry and paid/zero-receipt shapes from the first Mid fight.
const ownerAtFirstBurst={id:'p7',team:1,hp:94,deaths:0,x:-6.455039756552599,y:1.5421686746987953,z:6.431412713128242,yaw:-2.270000000000002,pitch:-.684}
const frontline={id:'c:0:mid:1:2',kind:'creep',team:0,type:'melee',x:-6.66,y:1.54,z:6.51,hp:25}
const previousFinish={kind:'creep',unit:'melee',unitId:'c:0:mid:1:0',finisher:'p7',at:21.25,delta:0,teamAward:0,outside:true}
const laterHit={type:'hit',id:3327,tick:3201,t:25.03125,actor:'p7',target:frontline.id,amount:20}

function receiptDOM(t){
  const create=()=>({
    dataset:{},children:[],textContent:'',
    replaceChildren(...children){this.children=children},
    append(...nodes){this.children.push(...nodes.filter(n=>typeof n!=='string'))},
    insertBefore(node,reference){
      node.remove()
      const at=reference?this.children.indexOf(reference):this.children.length
      this.children.splice(at,0,node);node.parent=this
    },
    remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this)},
    get firstElementChild(){return this.children[0]},get lastElementChild(){return this.children.at(-1)}
  })
  const box=create(),messages=[],status={ariaNotify:msg=>messages.push(msg)}
  const original=globalThis.document
  globalThis.document={createElement:create,createTextNode:s=>s,getElementById:id=>
    id==='engagement-receipt'?box:id==='engagement-announcement'?status:null}
  t.after(()=>{if(original)globalThis.document=original;else delete globalThis.document})
  let previous
  const paint=(tick,{lang='en',receipt=previousFinish,unit=frontline,hit=null,ownScene=true,draw=true,owner={},scope={}}={})=>{
    const me={...ownerAtFirstBurst,...owner,engagementReceipts:Array.isArray(receipt)?receipt:[receipt]}
    const state={time:(tick-1599)/64,tick,observerId:me.id,matchId:'recorded-first-fight',phase:'live',players:[me],effects:[],structures:[],creeps:unit?[unit]:[],events:hit?[hit]:[],...scope}
    if(ownScene)observePriorCreepFinish(box,previous,state,me)
    previous=state
    if(draw)renderEngagementFeedback(state,me,()=>'',lang,{ownScene})
    return box.firstElementChild?.firstElementChild?.textContent
  }
  return {box,messages,paint,welcome:()=>beginReceiptSession(box,null,'p7','recorded-first-fight')}
}

test('a new in-sight hit on the other living frontline dates the existing personal row, without a new award',t=>{
  const {box,messages,paint,welcome}=receiptDOM(t)
  paint(2958,{receipt:[]})
  assert.equal(paint(2959),'You eliminated melee creep')
  const row=box.firstElementChild,originalAmount=row.lastElementChild.textContent
  assert.equal(originalAmount,'Outside 20 m · nearby team +0 CR total')
  paint(3198)
  assert.equal(paint(3202,{hit:laterHit}),'Your prior kill · Melee creep')
  assert.equal(paint(3205,{unit:null,lang:'es'}),'Tu baja previa · súbdito cuerpo a cuerpo')
  assert.equal(box.firstElementChild,row)
  welcome()
  assert.equal(paint(3208,{hit:laterHit}),'Your prior kill · Melee creep')
  assert.equal(row.lastElementChild.textContent,originalAmount)
  assert.equal(messages.length,1)
  assert.equal(paint(3216),undefined)
  const ranged={...previousFinish,unit:'ranged',unitId:'c:0:mid:1:3',at:25.65625,outside:false,delta:30,teamAward:30}
  assert.equal(paint(3243,{receipt:ranged}),'You eliminated ranged creep')
  assert.equal(messages.length,2)
})

test('cold, spectated, stale, unseen, same-body, other-class, grouped and ally cases cannot qualify a previous finish',t=>{
  const {paint,welcome,messages}=receiptDOM(t)
  const ordinary='You eliminated melee creep'
  assert.equal(paint(3202,{hit:laterHit}),ordinary)
  assert.equal(paint(3205,{hit:laterHit}),ordinary)
  for(const change of [
    {hit:{...laterHit,actor:'p8'}},{unit:null},{unit:{...frontline,hp:0}},{unit:{...frontline,team:1}},
    {unit:{...frontline,type:'ranged'}},{unit:{...frontline,x:frontline.x+20}},{hit:{...laterHit,amount:0}},
    {unit:{...frontline,id:previousFinish.unitId},hit:{...laterHit,target:previousFinish.unitId}},
    {owner:{flashUntil:26}},{ownScene:false},{scope:{observerId:'p5'}},{scope:{paused:true}},
    {owner:{deaths:1}},{hit:{...laterHit,tick:3198,t:24.984375}}
  ]){
    // Fresh independent owner session at the same state, including equal numeric revisions.
    const box=document.getElementById('engagement-receipt')
    beginReceiptSession(box,null,'other','other-match');welcome();paint(3198)
    assert.equal(paint(3202,{hit:laterHit,...change}),ordinary)
    assert.equal(paint(3205,{hit:laterHit}),ordinary)
  }
  const box=document.getElementById('engagement-receipt')
  beginReceiptSession(box,null,'other','other-match');welcome();paint(3198)
  welcome()
  assert.equal(paint(3202,{hit:laterHit}),ordinary)
  beginReceiptSession(box,null,'other','other-match');welcome()
  const ally={...previousFinish,finisher:'p3',delta:15,teamAward:30,outside:false}
  paint(3198,{receipt:ally})
  assert.equal(paint(3202,{receipt:ally,hit:laterHit}),'Melee creep eliminated')
  const group=[previousFinish,{...previousFinish,unitId:'c:0:mid:1:1'}]
  beginReceiptSession(box,null,'other','other-match');welcome();paint(3198,{receipt:group})
  assert.match(paint(3202,{receipt:group,hit:laterHit}),/^You eliminated 2 creeps/)
  assert.equal(messages.length,0)
})

test('a receipt missed by the HUD cannot gain sight on a later packet; the next eligible hit can date the row before the next paint',t=>{
  const {paint,messages}=receiptDOM(t)
  paint(3198)
  const hiddenHit={...laterHit,tick:3202,t:25.046875}
  paint(3202,{hit:hiddenHit,unit:null,draw:false})
  // The original hit is still on the wire, in the young-event window. Its
  // first packet lacked the victim. This later body cannot authorize it.
  assert.equal(paint(3205,{hit:hiddenHit}),'You eliminated melee creep')
  const fresh={...laterHit,id:3424,tick:3206,t:25.109375}
  paint(3208,{hit:fresh,draw:false})
  assert.equal(paint(3211,{hit:fresh}),'Your prior kill · Melee creep')
  assert.equal(messages.length,0)
})

test('newer personal and capped awards keep their own identity and exactly one announcement',t=>{
  const {paint,messages}=receiptDOM(t)
  const capped={...previousFinish,outside:false,delta:0,teamAward:15,creditId:undefined}
  paint(2958,{receipt:[]})
  paint(2959,{receipt:capped})
  paint(3198,{receipt:capped})
  paint(3202,{receipt:capped,hit:laterHit})
  assert.deepEqual(messages,['You eliminated melee creep · Wallet full · nearby team +15 CR total'])
  const next={...previousFinish,at:25.078125,unitId:'other-melee',delta:30,teamAward:30,outside:false,creditId:3600}
  assert.equal(paint(3204,{receipt:[capped,next],hit:laterHit}),'You eliminated melee creep')
  assert.equal(messages.length,2)
  assert.equal(messages[1],'You eliminated melee creep · nearby team +30 CR total')
})

function duelSequence(t,{source='p1',deathKind='operator',deathCount=1,cold=false}={}) {
  const h=receiptDOM(t),payTime=tick=>(tick-1599)/64
  const foe={id:'p1',name:'Pack',team:0},other={id:'p2',name:'Lock',team:0}
  const draw=(tick,owner={},receipts=[],events=[],options={})=>h.paint(tick,{
    owner:{deaths:deathCount,hp:100,...owner},receipt:receipts,unit:null,...options,
    scope:{players:[{...ownerAtFirstBurst,...owner},foe,other],events,...options.scope}
  })
  if(!cold)draw(9600,{deaths:0})
  const at=payTime(9601)
  const death={hp:0,deathRecap:{kind:deathKind,name:'Pack',at}}
  draw(9602,death,[],[{id:90,tick:9601,t:at,type:'elimination',actor:'p1',source,target:'p7'}],
       {ownScene:false,scope:{observerId:'p5'}})
  draw(9640,death,[],[],{ownScene:false,scope:{observerId:'p5'}})
  draw(9700)
  const award=(target,role='kill',atTick=9741,delta=120)=>({kind:'operator',at:payTime(atTick),target,role,delta})
  return {...h,draw,award}
}

test('only a direct race finish replaces the generic unit label with one point, including payback',t=>{
  const d=duelSequence(t)
  const scope={players:[{id:'p1',name:'Pack'}],towerRace:{towerValue:5}}
  const win=d.award('p1')
  assert.deepEqual(receiptText(scope,{},win),{headline:'Eliminated Pack · +1 pt',award:'+120 CR'})
  assert.deepEqual(receiptText(scope,{},{...win,delta:0},'es'),{headline:'Eliminaste a Pack · +1 pto',award:'Cartera llena'})
  for(const lang of ['en','es'])for(const role of ['assist','credit'])
    assert.doesNotMatch(receiptText(scope,{},{...win,role,finisher:'tower'},lang).headline,/\+1 pt/)
  assert.equal(d.draw(9742,{},[win],[],{scope:{towerRace:scope.towerRace}}),'Payback · Pack · +1 pt')
  assert.deepEqual(d.messages,['Payback · Pack · +1 pt · +120 CR'])
})

test('a confirmed duel turns just the old killer’s own defeat receipt into Payback, retaining its one wallet award',t=>{
  const d=duelSequence(t)
  const lock=d.award('p2','kill',9701)
  assert.equal(d.draw(9702,{},[lock]),'Eliminated Lock · operator')
  const pack=d.award('p1')
  assert.equal(d.draw(9742,{},[pack]),'Payback · Pack')
  const row=d.box.firstElementChild
  assert.equal(row.dataset.duel,'payback')
  assert.equal(row.lastElementChild.textContent,'+120 CR')
  assert.equal(d.draw(9744,{},[pack],[],{lang:'es'}),'Revancha · Pack')
  assert.equal(d.box.firstElementChild,row)
  assert.deepEqual(d.messages,['Eliminated Lock · operator · +120 CR','Payback · Pack · +120 CR'])
  assert.equal(d.draw(9745,{},[pack],[],{ownScene:false,scope:{observerId:'p5'}}),'Eliminated Pack · operator')
  assert.equal(row.dataset.duel,undefined)
  const second=d.award('p1','kill',9760)
  assert.equal(d.draw(9761,{},[second]),'Eliminated Pack · operator')
})

test('a cold death, missing life, indirect source or withdrawn camera cannot create a comeback',t=>{
  for(const setup of [{cold:true},{source:'tower-1'},{deathKind:'tower'},{deathCount:2}]) {
    const d=duelSequence(t,setup)
    assert.equal(d.draw(9742,{},[d.award('p1')]),'Eliminated Pack · operator')
  }
  for(const role of ['assist','credit']) {
    const d=duelSequence(t)
    assert.doesNotMatch(d.draw(9742,{},[d.award('p1',role)]),/Payback/)
    assert.equal(d.draw(9752,{},[d.award('p1','kill',9751,0)]),'Payback · Pack')
    assert.equal(d.box.firstElementChild.lastElementChild.textContent,'Wallet full')
  }
  const d=duelSequence(t)
  d.welcome()
  assert.equal(d.draw(9742,{},[d.award('p1')]),'Eliminated Pack · operator')
})
