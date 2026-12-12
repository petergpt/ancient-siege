import assert from 'node:assert/strict'
import test from 'node:test'
import { createGame, setInput, snapshot, stepGame } from '../game/core.js'
import { tickField } from '../game/field.js'
import { WEAPONS } from '../game/combat.js'
import { satchelInteraction } from '../game/equipment-interaction.js'
import { heightAt } from '../game/map.js'
import { ammoPickupTerms, resupplyChoice } from '../client/recovery-choice.js'

const dt = 1/64
const steps = (g,n) => { for (let i=0;i<n;i++) stepGame(g,dt) }
const gun = (id,mag,reserve) => ({id,mag,reserve})

// The registered camp and native loot are created and cleared by field rules.
// Only the start time, claimant/player positions and carried kits are set up.
function setup(tier, variant, roster='5v5') {
  const mode = roster==='6v6' ? 'private' : 'practice'
  const g = createGame({seed:1515314530, difficulty:'regular', mode, variant, roster})
  for (const p of g.players) p.bot = false
  Object.assign(g,{phase:'live',time:60,tick:5440})
  tickField(g,dt)
  const site = g.field.find(e=>e.kind==='site' && e.type==='camp' && e.tier===tier)
  const p = tier==='small' ? g.players.findLast(q=>q.team===0) : g.players.findLast(q=>q.team===1)
  const other = g.players.find(q=>q.team!==p.team)
  assert.equal(g.players.length, roster==='6v6'?12:10)
  return {g,p,site,other}
}

function clearCamp({g,site,other}) {
  for (const member of [...site._pack]) g.damage(member,member.hp,other,'pistol')
  const box = g.field.find(e=>e.kind==='pickup' && e.type==='ammo')
  const dressing = g.field.find(e=>e.kind==='pickup' && e.type==='dressing')
  assert.equal(box.expires,g.time+20)
  return {box,dressing}
}

function readMap({g,p,site}, language) {
  const s = snapshot(g,p.id)
  // server/index.js adds these authenticated room properties to a participant frame.
  Object.assign(s,{mode:g.options.mode,variant:g.options.variant,roster:g.options.roster,matchId:'camp-map-test'})
  const owner = s.players.find(v=>v.id===p.id)
  return resupplyChoice(s,owner,()=>'',{route:()=>null},site.id.slice('site-'.length),{language}).text
}

function mapTerms(f, rounds, weapon, heal) {
  const names = {rifle:['Service rifle','Fusil de servicio'],smg:['Compact SMG','Subfusil compacto'],pistol:['Service pistol','Pistola de servicio']}
  for (const [i, language] of ['en','es'].entries()) {
    const text = readMap(f,language)
    assert.match(text, new RegExp(names[weapon][i],'i'))
    assert.match(text, new RegExp(names[weapon][i]+'\\s+\\+'+rounds+'\\b','i'))
    if(rounds>0) assert.match(text,new RegExp((i?'cartuchos? por uso':'rounds? per claim'),'i'))
    else assert.match(text,i?/Reserva llena/i:/Reserve full/i)
    if (heal===null) assert.doesNotMatch(text,/dressing|vendaje/i)
    else assert.match(text,new RegExp((i?'Vendaje':'Dressing')+'[^·]*\\+'+heal+'\\s+'+(i?'PS':'HP'),'i'))
  }
}

function at(p,point) {
  Object.assign(p,{x:point.x,z:point.z,y:heightAt(point.x,point.z),vx:0,vz:0,vy:0,lift:0,grounded:true})
}

function interact(g,p,on) {
  assert.ok(setInput(g,p.id,{seq:p.input.seq+1,interact:on}))
}

for (const tier of ['small','medium']) {
  for (const [variant,roster] of [['regular','5v5'],['loadout','5v5'],['loadout','6v6']]) {
    test(tier+' camp map matches the actual capped personal claim on '+variant+' '+roster,()=>{
      const f=setup(tier,variant,roster), {g,p}=f
      Object.assign(p,{hp:93,slot:'knife',weapon:'knife',primary:gun('smg',17,101),
        sidearm:gun('pistol',9,40),utility:['armor','medpack'],toolReadyAt:900,recallUntil:700})
      const before = ['en','es'].map(lang=>readMap(f,lang))
      mapTerms(f,11,'smg',variant==='loadout'?7:null)
      const {box,dressing}=clearCamp(f)
      assert.equal(box.charge,tier==='small'?1:2)
      assert.equal(Boolean(dressing),variant==='loadout')
      assert.deepEqual(['en','es'].map(lang=>readMap(f,lang)),before,'a remote clear must not become a stock report')
      assert.equal(p.hp,93)
      assert.equal(p.primary.reserve,101)

      at(p,box)
      interact(g,p,true)
      steps(g,48)
      assert.equal(p.primary.reserve,101)
      steps(g,1)
      assert.equal(p.primary.reserve,112)
      assert.equal(p.primary.mag,17)
      assert.equal(p.sidearm.reserve,40)
      assert.equal(box.charge,tier==='small'?0:1)
      steps(g,50)
      assert.equal(p.sidearm.reserve,40,'a held key cannot consume a second charge')
      mapTerms(f,tier==='small' && variant==='regular'?20:15,'pistol',dressing?7:null)

      if (dressing) {
        at(p,dressing)
        steps(g,50)
        assert.equal(p.hp,93,'a new interaction is required for the dressing')
        interact(g,p,false); steps(g,1)
        interact(g,p,true); steps(g,49)
        assert.equal(p.hp,100)
        assert.deepEqual(p.utility,['armor','medpack'])
        assert.equal(p.toolReadyAt,900)
        assert.equal(p.recallUntil,700)
        assert.equal(box.charge,tier==='small'?0:1)
        const own=snapshot(g,p.id).players.find(v=>v.id===p.id)
        const rival=snapshot(g,f.other.id).players.find(v=>v.id===p.id)
        assert.equal(own.campDressing.amount,7)
        assert.equal(rival.campDressing,undefined)
        mapTerms(f,15,'pistol',0)
      }
      if (tier==='medium') {
        at(p,box)
        interact(g,p,false); steps(g,1)
        interact(g,p,true); steps(g,49)
        assert.equal(p.sidearm.reserve,55)
        assert.equal(p.primary.reserve,112)
        assert.equal(box.charge,0)
        mapTerms(f,5,'pistol',dressing?0:null)
      }
    })
  }
}

test('map gives the capped one-use amount and does not spend a charge on a full owner',()=>{
  const f=setup('medium','loadout'), {g,p}=f
  Object.assign(p, {primary:gun('rifle',0,72),sidearm:gun('pistol',8,60),slot:'sidearm',weapon:'pistol',hp:51})
  mapTerms(f,24,'rifle',20)
  const {box,dressing}=clearCamp(f)
  at(p,box);interact(g,p,true);steps(g,49)
  assert.equal(p.primary.reserve,96)
  assert.equal(p.primary.mag,0)
  assert.equal(box.charge,1)
  at(p,dressing);interact(g,p,false);steps(g,1)
  interact(g,p,true);steps(g,49)
  assert.equal(p.hp,71)
  assert.ok(dressing.taken)
  mapTerms(f,0,'rifle',20)
  at(p,box);interact(g,p,false);steps(g,1)
  interact(g,p,true);steps(g,64)
  assert.equal(box.charge,1)
  assert.equal(p.primary.reserve,96)
  assert.equal(p.sidearm.reserve,60)
})


test('a regular small case has one two-magazine claim, with the same capped terms at home and at the crate',()=>{
  const f=setup('small','regular'),{g,p}=f;
  p.primary=null;p.sidearm=gun('pistol',0,0);
  mapTerms(f,30,'pistol',null);
  const {box}=clearCamp(f);
  const ally=g.players.find(q=>q!==p&&q.team===p.team);
  for(const claimant of [p,ally]) {
    at(claimant,box);claimant.primary=null;claimant.sidearm=gun('pistol',0,0);
    const local=snapshot(g,claimant.id).field.find(q=>q.id===box.id);
    assert.equal(local.magazinesPerClaim,2);
    assert.equal(ammoPickupTerms({id:box.id,action:'take',site:local,duration:.75},claimant).rounds,30);
    interact(g,claimant,true);
  }
  steps(g,49);
  assert.deepEqual([p.sidearm.reserve,ally.sidearm.reserve].sort((a,b)=>a-b),[0,30]);
  assert.equal(p.sidearm.mag+ally.sidearm.mag,0);
  assert.equal(box.charge,0);
  assert.equal(g.events.filter(e=>e.type==='ammo_claimed').length,1);
});


test('a half-empty Compact can take 56 rounds from the small camp or 28 from its allied satchel',()=>{
  const f=setup('small','regular'), {g,p}=f;
  p.primary=gun('smg',3,56);p.sidearm=gun('pistol',15,60);
  mapTerms(f,56,'smg',null);
  assert.equal(satchelInteraction({team:p.team,id:'satchel'},p,WEAPONS).amount,28);
  const {box}=clearCamp(f);
  at(p,box);interact(g,p,true);steps(g,49);
  assert.equal(p.primary.mag,3);
  assert.equal(p.primary.reserve,112);
  assert.equal(p.sidearm.reserve,60);
  assert.equal(box.charge,0);
  assert.equal(satchelInteraction({team:p.team,id:'satchel'},p,WEAPONS).status,'full');
});
