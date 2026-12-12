import test from 'node:test';
import assert from 'node:assert/strict';
import {structureReport,createStructureReceipts} from '../client/structure-report.js';
const radi={type:'structure_destroyed',id:352627,team:1,defender:0,tier:2,building:'tower',lane:'bottom'};
const dire={...radi,id:355687,team:0,defender:1,lane:'mid'};
const snap={matchId:'6060F1',players:[{id:'p7',team:1},{id:'p2',team:0}],sockets:[{team:1,exposed:false},{team:0,exposed:true}]};

test('the same two actual public losses have complementary meanings for each owner in EN and ES',()=>{
  for(const [language,opposing,friendly] of [
    ['en','Enemy tower down · Radiant bottom T2','Allied tower lost · Dire mid T2'],
    ['es','Torre enemiga destruida · Radiant · carril inferior T2','Torre aliada perdida · Dire · carril central T2']]){
    assert.equal(structureReport(radi,1,false,language).text,opposing);
    assert.equal(structureReport(dire,1,false,language).text,friendly);
    assert.equal(structureReport(radi,0,true,language).kind,'friendlyTower');
    assert.equal(structureReport(dire,0,true,language).kind,'opposingTower');
  }
});

test('public barracks variant, side and lane survive both assignments; T4 never inherits the Mid lane label',()=>{
  for(const team of [0,1])for(const language of ['en','es']){
    for(const barracks of ['melee','ranged']){
      const r=structureReport({...dire,building:'barracks',barracks,tier:0},team,false,language);
      assert.equal(r.kind,(team===1?'friendly':'opposing')+'Barracks');
      assert.match(r.text,/Dire/);assert.match(r.text,language==='en'?/mid/:/central/);
      assert.match(r.text,language==='en'?new RegExp(barracks):barracks==='melee'?/cuerpo a cuerpo/:/a distancia/);
    }
    const r=structureReport({...dire,tier:4},team,false,language);
    assert.doesNotMatch(r.text??r.home,/mid|central/i);
    if(team===1){assert.equal(r.home,'Dire has one inner tower left');assert.equal(structureReport({...dire,tier:4},team,true,language).home,'Dire Ancient exposed');}
  }
});
test('impact, shield, actor location or absent public classification cannot create a loss',()=>{
  for(const row of [{...radi,type:'impact'},{...radi,type:'shield_hit'},{...radi,defender:undefined},{...radi,team:0},{...radi,lane:'jungle'},{...radi,building:'outpost'},{...radi,tier:7},{...radi,building:'barracks',barracks:undefined}]){
    assert.equal(structureReport({...row,x:10,z:9,entity:'tower-0-mid-3'},1,false,'en'),null);
  }
  assert.equal(structureReport(radi,undefined,true,'en'),null);
});
test('retained join, rejoin, resync, eye change, other owner and real match boundaries',()=>{
  const receipts=createStructureReceipts(),view=(id='p7',more={})=>receipts.batch([radi,dire],{...snap,...more},id,'en');
  receipts.baseline({...snap,events:[radi]},'p7');
  assert.deepEqual(view().map(r=>r.kind),['friendlyTower']);assert.deepEqual(view('p7',{observerId:'p5'}),[]);
  receipts.baseline({...snap,events:[radi]},'p7');assert.deepEqual(view(),[]);
  receipts.baseline({...snap,events:[radi,dire]},'p2');assert.deepEqual(view('p2'),[]);
  receipts.baseline({...snap,matchId:'new',events:[]},'p2');
  assert.deepEqual(view('p2',{matchId:'new'}).map(r=>r.kind),['friendlyTower','opposingTower']);
  assert.deepEqual(view('missing'),[]);
});
