import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createGame,setInput,snapshot,snapshotFrame} from '../game/core.js'
import {damageField,tickField} from '../game/field.js'
import {heightAt} from '../game/map.js'
import {privatePickupId} from '../game/lane-ammo.js'
import {nearbyObjectiveHint} from '../client/ui.js'
import {seatPlayer} from '../server/protocol.js'

const owner='p5'
function fixture(tier='small'){
 const g=createGame({variant:'loadout',mode:'practice',difficulty:'regular',seed:1515314530})
 g.time=60;g.tick=5440;g.phase='live';tickField(g,1/64)
 const site=g.field.find(e=>e.id==='site-camp-'+tier+'-3-top')??g.field.find(e=>e.tier===tier&&e.kind==='site')
 assert(site?._pack?.length)
 const p=g.players[5],pack=[...site._pack]
 for(const n of pack.slice(0,-1))damageField(g,n,n.hp,p)
 assert(!g.field.some(e=>e.type==='dressing'))
 damageField(g,pack.at(-1),pack.at(-1).hp,p)
 const dress=g.field.find(e=>e.type==='dressing'),ammo=g.field.find(e=>e.type==='ammo')
 return {g,p,site,dress,ammo}
}
function place(p,dressing,hp){Object.assign(p,{x:dressing.x,y:heightAt(dressing.x,dressing.z),z:dressing.z,hp,vx:0,vz:0,slot:'knife',weapon:'knife'})}
function ticks(g,n){for(let i=0;i<n;i++){g.tick++;g.time+=1/64;tickField(g,1/64)}}
const own=s=>s.players.find(v=>v.id===owner)
const text=(g,language='en')=>{const s=snapshot(g,owner);return nearbyObjectiveHint(s,own(s),null,'J',[],'',null,language)}
test('clear reward leaves existing charges and permits one locally visible capped treatment to either team',()=>{
 for(const tier of ['small','medium','hard','ancient']){
   const {g,p,ammo,dress}=fixture(tier)
   assert.equal(ammo.charge,{small:1,medium:2,hard:3,ancient:4}[tier])
   if(!['small','medium'].includes(tier)){assert(!dress);continue}
   assert(dress&&Math.hypot(dress.x-ammo.x,dress.z-ammo.z)>.5)
   for(const h of [100,93]){
      place(p,dress,h)
      if(h===100){assert(!text(g).includes('dressing'));continue}
      assert.match(text(g),/J.*Camp dressing.*\+7 HP/);assert.match(text(g,'es'),/J.*Vendaje.*\+7 PS/)
   }
   p.input={interact:true};const challenger=g.players[6];place(challenger,dress,20);challenger.input={interact:true}
   ticks(g,48);assert.equal(p.hp,93);ticks(g,1);assert.equal(p.hp,100);assert.equal(challenger.hp,20)
   assert.equal(ammo.charge,tier==='small'?1:2);assert.equal(g.field.filter(e=>e.type==='dressing').length,0)
   assert(!g.events.some(e=>e.type==='camp_dressed'))
   assert.deepEqual(own(snapshot(g,owner)).campDressing,{at:g.time,amount:7})
   assert.match(text(g),/\+7 HP/);assert.match(text(g,'es'),/\+7 PS/)
   assert(!snapshot(g,challenger.id).events.some(e=>e.type==='camp_dressed'))
   assert(!snapshot(g,'p0').events.some(e=>e.type==='camp_dressed'))
 }
})
test('clear leaves aid at the site until expiry; holding at a distance or through flash yields no treatment',()=>{
 const {g,p,dress,ammo}=fixture()
 place(p,dress,60);p.x+=3;p.input={interact:true};ticks(g,53);assert.equal(p.hp,60)
 place(p,dress,60);p.flashUntil=g.time+21;ticks(g,52)
 assert(!snapshot(g,owner).field.some(e=>e.id===dress.id));assert(!text(g).includes('dressing'));assert.equal(p.hp,60)
 ticks(g,20*64);assert(!g.field.some(e=>e.id===dress.id||e.id===ammo.id));assert.equal(p.hp,60)
})
test('movement, fire, damage and release each interrupt the actual hold and a renewed .75 s treatment succeeds',()=>{
 for(const cancel of ['move','fire','damage','release']){
  const {g,p,dress}=fixture();place(p,dress,50);p.input={interact:true};ticks(g,25);assert(p.fieldChannel)
  if(cancel==='damage')g.damage(p,4,g.field.find(e=>e.kind==='neutral'&&e.hp>0))
  if(cancel==='move')p.input.mx=1;if(cancel==='fire')p.input.fire=true;if(cancel==='release')p.input.interact=false
  ticks(g,1);assert.equal(p.fieldChannel,null);assert(!dress.taken)
  p.input={interact:true};ticks(g,48);assert(!dress.taken);ticks(g,1);assert(dress.taken);assert.equal(p.hp,cancel==='damage'?66:70)
 }
})
test('one held key cannot switch from dressing to ammunition; release and deliberate second hold grant stock ammo',()=>{
 const {g,p,dress,ammo}=fixture();place(p,dress,50)
 p.slot='sidearm';p.weapon='pistol';p.sidearm.reserve=0;p.input={interact:true}
 ticks(g,120);assert(dress.taken);assert.equal(p.hp,70);assert.equal(p.sidearm.reserve,0);assert.equal(ammo.charge,1)
 p.input={};ticks(g,1);p.input={interact:true};ticks(g,49)
 assert.equal(p.sidearm.reserve,15);assert.equal(ammo.charge,0)
})
test('a new owner keeps the bot’s capped recovery and depleted pickup without inheriting its private confirmation',()=>{
 const {g,p,dress,ammo}=fixture(),slot={playerId:p.id,ack:-1,name:'Rook'}
 assert(p.bot)
 place(p,dress,93);p.input={interact:true};ticks(g,49)
 const expected={at:g.time,amount:7},wallet=p.credits,reserve=p.sidearm.reserve
 assert.deepEqual(own(snapshot(g,p.id)).campDressing,expected)
 assert.equal(p.hp,100);assert(dress.taken)
 seatPlayer(g,slot,true)
 assert.equal(p.bot,false);assert.equal(own(snapshot(g,p.id)).campDressing,undefined)
 assert.doesNotMatch(text(g),/Camp dressing · \+7 HP/);assert.doesNotMatch(text(g,'es'),/Vendaje del campamento · \+7 PS/)
 assert.equal(p.hp,100);assert.equal(p.credits,wallet);assert.equal(p.sidearm.reserve,reserve)
 assert(!g.field.some(q=>q.id===dress.id));assert.equal(ammo.charge,1)
 seatPlayer(g,slot,false);ticks(g,8);seatPlayer(g,slot,true)
 assert.equal(own(snapshot(g,p.id)).campDressing,undefined)
})
test('a reserved human who made the claim can resume the original confirmation until its exact expiry',()=>{
 const {g,p,dress}=fixture(),slot={playerId:p.id,ack:0}
 seatPlayer(g,slot,true);place(p,dress,67)
 assert(setInput(g,p.id,{seq:1,interact:true}));ticks(g,49);slot.ack=1
 const expected={at:g.time,amount:20}
 assert.equal(p.hp,87);assert.deepEqual(own(snapshot(g,p.id)).campDressing,expected)
 seatPlayer(g,slot,false);assert(!p.connected);assert(!p.bot)
 assert.equal(own(snapshot(g,p.id)).campDressing,undefined)
 ticks(g,8);seatPlayer(g,slot,true)
 assert.deepEqual(own(snapshot(g,p.id)).campDressing,expected)
 assert.equal(text(g),'Camp dressing · +20 HP');assert.equal(text(g,'es'),'Vendaje del campamento · +20 PS')
 ticks(g,71);seatPlayer(g,slot,true)
 assert.deepEqual(own(snapshot(g,p.id)).campDressing,expected)
 ticks(g,1);seatPlayer(g,slot,true)
 assert.equal(g.time,expected.at+1.25);assert.equal(own(snapshot(g,p.id)).campDressing,undefined)
 assert.equal(p.hp,87)
})
test('a bot-controlled interval also invalidates an earlier human grant before the next bind',()=>{
 const {g,p,dress}=fixture(),slot={playerId:p.id,ack:0}
 seatPlayer(g,slot,true);place(p,dress,67)
 assert(setInput(g,p.id,{seq:1,interact:true}));ticks(g,49)
 assert.equal(own(snapshot(g,p.id)).campDressing.amount,20)
 // Live disconnected reservations stay human. Simulate a controller handoff explicitly.
 p.bot=true;ticks(g,1);seatPlayer(g,slot,true)
 assert.equal(own(snapshot(g,p.id)).campDressing,undefined);assert.equal(p.hp,87)
})

test('a dressing discloses its active hold only to the owner and only while the pickup is visible',()=>{
 const {g,p,dress}=fixture();
 place(p,dress,50);p.input={interact:true};ticks(g,1)
 assert(privatePickupId(dress.id));const frame=snapshotFrame(g);
 for(const peer of g.players){
   const row=snapshot(g,peer.id,frame).players.find(q=>q.id===p.id)
   assert.equal(row.fieldChannel?.id===dress.id,peer===p)
 }
 p.flashUntil=g.time+1
 const current=snapshot(g,p.id,frame)
 assert(!current.field.some(e=>e.id===dress.id));assert(!own(current).fieldChannel)
})
