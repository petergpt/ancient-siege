import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,snapshot,snapshotFrame} from '../game/core.js'
import {aegisHolderText,aegisVoiceKey} from '../client/aegis-holder.js'

test('the public bearer ID survives loss of sight and clears exactly at the two-minute deadline',()=>{
  const game=createGame({mode:'private',seed:432});
  const holder=game.players[0],opponent=game.players[5];
  assert.equal(snapshot(game,opponent.id).aegisBearerId,null);
  game.phase='live'; game.time=42; holder.aegisUntil=162;
  for(const time of [42,100,162-1/64,162,190]){
    game.time=time;
    const frame=snapshotFrame(game);
    for(const listener of [holder,opponent]){
      const scoped=snapshot(game,listener.id,frame);
      assert.equal(scoped.aegisBearerId,time<162?holder.id:null);
      const bearer=scoped.players.find(p=>p.id===holder.id);
      assert.equal(bearer.callsign,holder.callsign);
      if(listener===opponent)for(const key of ['x','y','z','hp','aegisUntil'])assert.equal(bearer[key],undefined,key);
    }
  }
});
test('public identity uses team and callsign even when a player supplied their own display name',()=>{
  const operator={name:'Guest',callsign:'Stitch',team:0};
  assert.equal(aegisVoiceKey(operator),'Radiant Stitch holds the Aegis');
  assert.equal(aegisHolderText(operator,'es'),'Stitch de Radiant lleva la Égida.');
  assert.equal(aegisHolderText(null),'');
});
