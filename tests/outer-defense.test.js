import assert from 'node:assert/strict';
import test from 'node:test';
import {createOuterDefense,towerStandings,regularTeamProgress} from '../client/outer-defense.js';

const me={id:'p7',team:1,hp:100,deaths:0,x:0,z:0};
const tower=(id,lane,team,x,tier=1)=>({id,type:'tower',tier,team,lane,x,z:0,hp:1200,shieldOpen:true});
const init=()=>({matchId:'one',phase:'live',mode:'practice',tick:1,time:1,observerId:me.id,
  structures:[tower('a','mid',1,40),tower('b','bottom',1,35),tower('c','top',0,10),tower('d','mid',1,39,2)]});
function update(s,tracker,p=me,language='en'){
  ++s.tick;s.time+=1/64;
  return tracker.update(s,p,language);
}
test('own living local outer HP loss selects the nearer affected lane; its current shield determines the instruction',()=>{
  const s=init(),tracker=createOuterDefense();
  assert.equal(update(s,tracker),null);
  s.structures[2].hp-=8;s.structures[3].hp-=20;
  assert.equal(update(s,tracker),null);
  s.structures[0].hp-=8;
  assert.deepEqual(update(s,tracker),{tower:'a',title:'Our Mid T1 was hit',shield:'Shield open',action:'Intercept the wave'});
  s.structures[0].shieldOpen=false;
  assert.match(update(s,tracker).action,/next wave/);
  s.structures[1].hp-=8;
  assert.deepEqual(update(s,tracker,me,'es'),{tower:'b',title:'Nuestra T1 inferior recibió daño',shield:'Escudo abierto',action:'Intercepta la oleada'});
  s.structures[1].hp=0;
  assert.equal(update(s,tracker).tower,'a');
  for(let i=0;i<256;i++)update(s,tracker);
  assert.equal(update(s,tracker),null);
});
test('baseline, discontinuity, changed match/owner/life, follow, death, distant lane and concealment never invent a fresh hit',()=>{
  for(const mode of ['baseline','late','match','owner','team','life','dead','spectating','flash','far','disconnected','paused','end','reset','clock rewind','tick rewind','drill']){
    const s=init(),tracker=createOuterDefense(),p={...me};
    if(mode!=='baseline')update(s,tracker,p);
    s.structures[0].hp-=8;
    switch(mode){
      case 'late': s.time+=.7;break;
      case 'match':s.matchId='other';break;
      case 'owner':p.id='p8';s.observerId=p.id;break;
      case 'team':p.team=0;break;
      case 'life':p.deaths++;break;
      case 'dead':p.hp=0;break;
      case 'spectating':s.observerId='p5';break;
      case 'flash':p.flashUntil=s.time+1;break;
      case 'far':p.x=100;break;
      case 'disconnected':p.connected=false;break;
      case 'paused':s.paused=true;break;
      case 'end':s.result={winner:0};break;
      case 'reset':tracker.reset();break;
      case 'clock rewind':s.time-=2;break;
      case 'tick rewind':s.tick-=2;break;
      case 'drill':s.mode='training';break;
    }
    assert.equal(update(s,tracker,p),null,mode);
  }
});
test('normal lane standings reflect living towers from both teams, including inner towers, excluding barracks and Ancient',()=>{
  const structures=[tower('1','top',0,1),tower('2','inner',0,1,4),tower('3','bottom',1,1),{...tower('4','mid',1,1),hp:0},
    {...tower('5','mid',1,1),type:'barracks'},{...tower('6','mid',1,1),type:'core'}];
  assert.deepEqual(towerStandings(structures),[{total:2,standing:2},{total:2,standing:1}]);
});

test('a still-open damaged outer tower outranks a closer closed one in either structure order',()=>{
  for(const reverse of [false,true]){
    const s=init(),tracker=createOuterDefense();
    const [far,near]=s.structures;
    if(reverse)s.structures.reverse();
    assert.equal(update(s,tracker),null);
    far.hp-=8;near.hp-=8;
    assert.equal(update(s,tracker).tower,near.id,'nearest of two open towers');
    near.shieldOpen=false;
    assert.equal(update(s,tracker).tower,near.id,'shield closure alone is not a newer hit');
    assert.equal(tracker.update(s,me).tower,near.id,'another draw cannot invent damage');
    far.hp-=8;
    assert.equal(update(s,tracker).tower,far.id,'new damage still getting through farther shield');
    far.shieldOpen=false;
    assert.equal(update(s,tracker).tower,near.id,'nearest of two sealed towers');
    far.shieldOpen=true;far.x=48;
    assert.equal(update(s,tracker).tower,near.id,'reopening alone is not new damage');
    far.hp-=8;
    assert.equal(update(s,tracker).tower,far.id,'eligible open at exact radius');
    far.x=48.01;
    assert.equal(update(s,tracker).tower,near.id,'local closed advice survives distant open');
    far.x=40;far.hp=0;
    assert.equal(update(s,tracker).tower,near.id,'destroyed tower is ineligible');
  }
});

test('open alone cannot prompt and a stale open never displaces a newly damaged closed tower',()=>{
  const s=init(),tracker=createOuterDefense();
  const [far,near]=s.structures;
  update(s,tracker);
  near.hp-=8;near.shieldOpen=false;
  assert.equal(update(s,tracker).tower,near.id);
  far.hp-=8;
  assert.equal(update(s,tracker).tower,far.id);
  for(let i=0;i<255;i++){if(i===254)near.hp-=8;update(s,tracker);}
  assert.equal(update(s,tracker).tower,near.id,'open hit expires at four seconds');
});

test('regular progress uses the public team tower tally and credited operator kills on every snapshot', () => {
  const state=init()
  state.players=[{id:'p0',team:0,kills:1,assists:5},{id:'p5',team:1,kills:2},{id:'p6',team:1,bot:true,kills:3}]
  const totals=()=>regularTeamProgress(state)?.map(t=>t.points)
  assert.deepEqual(totals(),[1,5])
  state.structures[0].hp=1
  state.structures.push({type:'barracks',team:1,hp:0})
  state.players[0].deaths=4
  state.events=[{id:92,type:'elimination',actor:'p6',target:'p0'}]
  assert.deepEqual(totals(),[1,5])
  state.structures[0].hp=0
  state.players[2].kills++
  assert.deepEqual(regularTeamProgress(state),[{points:6,taken:1,kills:1},{points:6,taken:0,kills:6}])
  state.events=[];state.players[2].connected=false
  assert.deepEqual(totals(),[6,6])
  delete state.players[2].kills
  assert.equal(regularTeamProgress(state),null)
})

test('regular points require regular mode and known public towers and rosters for both sides', () => {
  const s=init();s.players=[{team:0,kills:0},{team:1,kills:0}]
  for(const mode of ['private','practice','unranked']){
    assert.deepEqual(regularTeamProgress({...s,mode}).map(t=>t.points),[0,0])
    assert.deepEqual(regularTeamProgress({...s,mode,variant:'regular'}).map(t=>t.points),[0,0])
    for(const variant of ['ancient-assault','tower-race','lane-camp','loadout'])
      assert.equal(regularTeamProgress({...s,mode,variant}),null)
  }
  for(const changes of [{lesson:true},{range:true},{mode:'tower-race'},{mode:'training'},{structures:[]},{players:[]}])
    assert.equal(regularTeamProgress({...s,...changes}),null)
})
