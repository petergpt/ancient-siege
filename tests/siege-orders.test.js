import assert from 'node:assert/strict';
import test from 'node:test';
import {mapOrders} from '../client/map-orders.js';
import {siegeOffer,syncSiegeOrders} from '../client/siege-orders.js';
import {nextSiege} from '../game/siege-plan.js';
import {readInput} from '../server/protocol.js';

const plan=(time=1)=>({...nextSiege(time),orders:[null,null],launched:[null,null]});
const lanes=['top','mid','bottom'];

test('each language gives six exact, typed, public transfers with a clear opportunity cost',()=>{
  for(const es of [false,true]){
    const html=mapOrders(es);
    assert.match(html,/id="siege-orders" hidden aria-labelledby="siege-title"/);
    assert.match(html,/role="timer" aria-live="off"/);
    assert.equal((html.match(/data-siege-lane=/g)||[]).length,3);
    assert.equal((html.match(/data-siege-from=/g)||[]).length,3);
    const initial=siegeOffer(plan(),.1,0,null,es);
    assert.deepEqual(initial.options,[]);assert.match(initial.timer,/1:20/);
    assert.match(initial.hint,es?/máquina por carril/:/engine per lane/);
    for(const lane of lanes){
      const picked=siegeOffer(plan(),79.99,1,lane,es);
      assert.equal(picked.options.length,2);
      assert.match(picked.hint,es?/pública y definitiva/:/public and final/);
      assert.match(picked.timer,/0:01/);
      for(const option of picked.options){
        assert.notEqual(option.from,lane);
        assert.equal(readInput({seq:1,ping:option.ping}).ping,'Siege '+lane+' '+option.from+' 4');
        assert(option.description.startsWith(option.text),'screen reader label includes the visible action');
        assert.match(option.description,es?/sin asedio/:/no siege/);
      }
    }
  }
});

test('orders close before launch, live counterplay remains visible through the next choice, and missing old state hides the control',()=>{
  assert.equal(siegeOffer(undefined,10,0,'top',false),null);
  const p=plan();
  const late=siegeOffer(p,80,0,'mid',false);
  assert.equal(late.open,false);assert.deepEqual(late.options,[]);assert.match(late.timer,/0:10/);
  p.orders[1]={lane:'bottom',from:'top'};
  const enemy=siegeOffer(p,30,0,'mid',false);
  assert.equal(enemy.open,true);
  assert.match(enemy.rival,/Enemy · Bottom ×2 · Top ×0/);
  const owner=siegeOffer(p,30,1,'mid',true);
  assert.equal(owner.open,false);
  assert.match(owner.ours,/Tu equipo · Inferior ×2 · Superior ×0/);
  const q=plan(90);
  q.launched[1]={wave:4,at:90,lane:'bottom',from:'top',applied:true};
  q.orders[1]={lane:'mid',from:'bottom'};
  const rival=siegeOffer(q,95,0,'mid',false);
  assert.match(rival.rival,/marching · Bottom ×2 · Top ×0/);
  assert.match(rival.rival,/Enemy · Mid ×2 · Bottom ×0/);
  assert(rival.options.every(row=>row.ping.endsWith(' 8')));
  q.launched[1].applied=false;
  assert.match(siegeOffer(q,95,0,'mid',false).rival,/Lane full, transfer canceled/);
  assert.match(siegeOffer(q,95,0,'mid',true).rival,/Carril lleno/);
});

test('destination selection remains local, re-synchronizes on a team decision, and never rolls over to another wave',()=>{
  function node(){
    return {dataset:{},attrs:{},setAttribute(k,v){this.attrs[k]=v},removeAttribute(k){delete this.attrs[k];if(k==='data-ping')delete this.dataset.ping}};
  }
  const nodes={};
  const card={querySelector:q=>nodes[q]??=node(),addEventListener:(k,fn)=>{card[k]=fn}};
  const host={querySelector:q=>q==='#siege-orders'?card:null};
  const state={variant:'ancient-assault',phase:'live',time:30,siegePlan:plan(),matchId:'one'};
  const me={id:'p0',team:0,deaths:0};
  const sync=()=>syncSiegeOrders(host,state,me,false);
  const pick=lane=>card.click({stopPropagation(){},target:{closest:()=>({dataset:{siegeLane:lane}})}});
  const sources=()=>lanes.map(l=>nodes['[data-siege-from="'+l+'"]']).filter(n=>n.dataset.ping).map(n=>n.dataset.ping);
  sync();assert(!card.hidden);assert.deepEqual(sources(),[]);
  pick('mid');assert.deepEqual(sources(),['Siege mid top 4','Siege mid bottom 4']);
  pick('mid');assert.deepEqual(sources(),[]);
  pick('bottom');
  state.siegePlan={...state.siegePlan,orders:[{lane:'mid',from:'top'},null]};
  sync();assert.deepEqual(sources(),[]);
  state.time=90;state.siegePlan=plan(90);sync();
  assert.deepEqual(sources(),[]);
  pick('top');assert.deepEqual(sources(),['Siege top mid 8','Siege top bottom 8']);
  state.time=200;sync();assert.deepEqual(sources(),[]);
  state.variant='regular';sync();assert(card.hidden);
});
