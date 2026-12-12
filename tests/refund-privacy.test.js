import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,setInput,stepGame,snapshot,snapshotFrame} from '../game/core.js';
import {applyStateDelta,createWireEncoder,encodeState} from '../game/wire.js';
import {seatPlayer} from '../server/protocol.js';

for(const [items,cost,credited] of [[['smoke','flare'],500,300],[['flare'],200,0]]){
  test('refund at wallet cap restores '+credited+' credits and survives resync only on its owner row',()=>{
    const game=createGame({mode:'private',seed:4297});
    const [owner,ally]=game.players,enemy=game.players[5];
    // Start at the cap, just before an ordinary income pulse, and keep both bodies in sight.
    Object.assign(game,{time:29.875,phase:'live'});owner.credits=6000;
    for(const p of game.players)p.bot=false;
    Object.assign(enemy,{x:owner.x,y:owner.y,z:owner.z});
    const peers=[owner,ally,enemy].map(player=>({id:player.id,cache:createWireEncoder(),last:null}));
    const capture=(reset=false)=>{
      const frame=snapshotFrame(game);
      for(const peer of peers){
        const packet=JSON.parse(JSON.stringify(encodeState(peer.cache,snapshot(game,peer.id,frame),reset)));
        if(peer.id===enemy.id){
          if(packet.type==='delta')assert.ok(!JSON.stringify(packet).includes('armoryReceipt'));
          assert.ok(!Object.hasOwn(snapshot(game,peer.id,frame).players.find(p=>p.id===owner.id),'armoryReceipt'));
        }
        peer.last=packet.type==='state'?packet.state:applyStateDelta(peer.last,packet.delta);
      }
    };
    const input=(seq,fields)=>{assert.ok(setInput(game,owner.id,{seq,...fields}));stepGame(game);};
    capture();input(1,{buy:items});
    while(game.time<30)stepGame(game);
    input(2,{refund:true});capture();
    const receipt={revision:2,type:'refund',items,cost,delta:credited,balance:6000};
    const ownerRow=peer=>peer.last.players.find(p=>p.id===owner.id);
    assert.deepEqual(ownerRow(peers[0]).armoryReceipt,receipt);
    assert.deepEqual(ownerRow(peers[0]).utility,[]);
    assert.equal(ownerRow(peers[0]).credits,6000);
    assert.ok(Number.isFinite(ownerRow(peers[2]).x),'Privacy must hold even when the enemy can see this body');
    for(const p of peers.slice(1))assert.ok(!Object.hasOwn(ownerRow(p),'armoryReceipt'));
    const tx=game.events.find(e=>e.actor===owner.id&&e.type==='refund');
    assert.ok(tx);assert.equal(tx.delta,credited);
    assert.equal(game.events.filter(e=>e.actor===owner.id&&e.type==='credits'&&e.reason==='refund').length,credited?1:0);
    assert.ok(peers[0].last.events.some(e=>e.id===tx.id));
    assert.ok(!peers[2].last.events.some(e=>e.actor===owner.id&&['purchase','refund','credits','notice'].includes(e.type)));
    ally.hp=0;ally.spectating=owner.id;
    capture();
    assert.equal(peers[1].last.observerId,owner.id);
    assert.ok(!Object.hasOwn(ownerRow(peers[1]),'armoryReceipt'));
    seatPlayer(game,{playerId:owner.id,ack:2},false);
    while(game.time<=tx.t+5.1)stepGame(game);
    capture();
    assert.ok(!peers[0].last.events.some(e=>e.id===tx.id));
    assert.deepEqual(ownerRow(peers[0]).armoryReceipt,receipt);
    seatPlayer(game,{playerId:owner.id,ack:2},true);
    peers[0].cache=createWireEncoder();peers[0].last=null;
    capture(true);
    assert.deepEqual(ownerRow(peers[0]).armoryReceipt,receipt);
    for(const p of peers.slice(1))assert.ok(!Object.hasOwn(ownerRow(p),'armoryReceipt'));
    assert.ok(peers.every(p=>!p.last.events.some(e=>e.id===tx.id)));
    input(3,{refund:true});capture();
    assert.deepEqual(ownerRow(peers[0]).armoryReceipt,{revision:3,type:'notice',action:'armory',message:'Purchase already refunded'});
    assert.equal(ownerRow(peers[0]).credits,6000);
    assert.ok(!peers[2].last.events.some(e=>e.actor===owner.id&&e.message==='Purchase already refunded'));
  });
}
