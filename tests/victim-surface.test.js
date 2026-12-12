import test from 'node:test';
import assert from 'node:assert/strict';
import {createVictimView} from '../client/victim-view.js';

function fixture(){
  let reads=0,width=1280;
  const style={removeProperty(){},setProperty(){}};
  const canvas={width:1280,height:720,dataset:{},style,after(){},
    get clientWidth(){reads++;return width;},get clientHeight(){reads++;return 720;},
    ownerDocument:{hidden:false,createElement:()=>({dataset:{},style,setAttribute(){},remove(){}})}};
  const view=createVictimView(canvas);
  const player={id:'p0',hp:100,deaths:0};
  const state={phase:'live',time:50,observerId:'p0',matchId:'a',players:[player]};
  const scope={matchId:'a',ownerId:'p0',povId:'p0',epoch:1,deaths:0,receivedAt:20};
  return {view,player,state,scope,reads:()=>reads,resize:n=>{width=n;}};
}
test('retaining an already measured live camera requires no forced DOM size read',()=>{
  const {view,state,player,scope,reads}=fixture();
  view.submitted(state,player,scope,25,1280,720);
  assert.equal(reads(),0);
  assert.equal(view.capture('p0',scope,30),true);
  assert.ok(reads()>0);
});
test('a resize before capture or while holding invalidates the retained frame',()=>{
  const {view,state,player,scope,resize}=fixture();
  view.submitted(state,player,scope,25,1280,720);
  resize(960);assert.equal(view.capture('p0',scope,30),false);
  resize(1280);view.submitted(state,player,scope,35,1280,720);
  assert.equal(view.capture('p0',scope,40),true);
  player.hp=0;player.deaths=1;
  const cue={...scope,elapsedSeconds:.02};
  assert.equal(view.present(state,cue,50),'victim');
  resize(960);assert.equal(view.present(state,cue,60),'neutral');
});
