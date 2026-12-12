import test from 'node:test'
import assert from 'node:assert/strict'
import { buybackRecap, eliminationFeedRow, updateEliminationFeed } from '../client/ui.js'

const names = {p1:'Lock',p2:'moss & <stone>'}
const render = event => eliminationFeedRow(event, id => names[id])
const plain = row => row.replace(/<[^>]+>/g,'')

test('the recorded DB63B7 tower finish presents an uninterrupted readable sentence', () => {
  const row = render({source:'tower-1-top-1',target:'p1',cause:'tower'})
  assert.equal(plain(row),'Tower eliminated Lock')
  assert.match(row, /<svg aria-hidden="true"/)
  assert.doesNotMatch(row,/tower-1-top-1/)
})

test('the feed preserves credited player names and safely escapes visible markup', () => {
  for (const cause of ['tower','pistol']) {
    const row = render({actor:'p2',target:'p1',cause})
    assert.equal(plain(row),'moss &amp; &lt;stone&gt; eliminated Lock')
    assert.doesNotMatch(row,/<stone>/)
  }
  assert.equal(plain(render({target:'p2',cause:'roshan'})), 'Roshan eliminated moss &amp; &lt;stone&gt;')
  assert.equal(plain(render({target:'p1'})), 'Battlefield eliminated Lock')
})

test('a tower finisher and the operator awarded the kill stay distinct', () => {
  assert.equal(plain(render({actor:'p2',source:'tower-1-top-1',target:'p1',cause:'tower'})),
    'Tower eliminated Lock · Kill credit: moss &amp; &lt;stone&gt;')
})

test('Spanish distinguishes a public cause from credit and preserves escaped operator names', () => {
  const roster = {p0:'Finch',p1:'torre',p7:'moss & <stone>'}
  const row = e => plain(eliminationFeedRow(e, id => roster[id], 'es'))
  assert.equal(row({source:'p1',actor:'p1',target:'p0',cause:'torre'}), 'torre eliminó a Finch')
  assert.equal(row({source:'tower-1-top-1',target:'p0',cause:'tower'}), 'La torre eliminó a Finch')
  assert.equal(row({source:'tower-1-top-1',actor:'p7',target:'p0',cause:'tower'}),
    'La torre eliminó a Finch · Crédito: moss &amp; &lt;stone&gt;')
  assert.equal(row({actor:'p7',target:'p0',cause:'tower'}), 'moss &amp; &lt;stone&gt; eliminó a Finch')
  assert.equal(row({target:'p7',cause:'roshan'}),'Roshan eliminó a moss &amp; &lt;stone&gt;')
  assert.equal(row({target:'p0',cause:'ranged'}),'Un súbdito a distancia eliminó a Finch')
  assert.equal(row({target:'p9'}),'El campo de batalla eliminó a un operador')
})

test('a river point stays on its round card without a second running list of eliminations',()=>{
  const event={id:5,t:20,type:'elimination',source:'p1',actor:'p1',target:'p2',cause:'rifle'}
  const state={time:21,events:[event]}
  const name=id=>names[id]
  for(const language of ['en','es']){
    const node={}
    const previous=updateEliminationFeed(node,state,name,language,'')
    assert(node.innerHTML.includes('Lock'))
    const next=updateEliminationFeed(node,{...state,duel:{round:2}},name,language,previous)
    assert.equal(next,'')
    assert.equal(node.innerHTML,'')
  }
})

test('retained public rows change language once and expire on the original game clock', () => {
  let markup='', writes=0
  const node={set innerHTML(value){markup=value;writes++}}
  const name=id=>names[id]
  const event={id:5,t:20,type:'elimination',source:'tower-1-top-1',target:'p1',cause:'tower'}
  const state={time:21,events:[event,{...event,id:6,type:'hit'}]}
  let sign=updateEliminationFeed(node,state,name,'en','')
  assert.equal(plain(markup),'Operators downTower eliminated Lock')
  sign=updateEliminationFeed(node,state,name,'es',sign)
  assert.equal(plain(markup),'Operadores caídosLa torre eliminó a Lock')
  assert.equal(node.lang,'es')
  sign=updateEliminationFeed(node,{...state,time:24.99},name,'es',sign)
  assert.equal(writes,2)
  sign=updateEliminationFeed(node,state,name,'en',sign)
  assert.equal(plain(markup),'Operators downTower eliminated Lock')
  assert.equal(node.lang,'en')
  sign=updateEliminationFeed(node,{...state,time:25},name,'es',sign)
  assert.equal(markup,'')
  assert.equal(updateEliminationFeed(node,{...state,time:26},name,'en',sign),sign)
  assert.equal(writes,4)
})

test('a public Buyback is distinct from a death, escapes names and leaves after five seconds',()=>{
  const event={id:52,t:120,type:'buyback',actor:'p2'}
  const node={},name=id=>names[id],state={events:[event],time:124.99}
  let sign=updateEliminationFeed(node,state,name,'en','')
  assert.equal(plain(node.innerHTML),'In playmoss &amp; &lt;stone&gt; · Buyback')
  sign=updateEliminationFeed(node,state,name,'es',sign)
  assert.equal(plain(node.innerHTML),'En juegomoss &amp; &lt;stone&gt; · Recompra')
  updateEliminationFeed(node,{...state,time:125},name,'es',sign)
  assert.equal(node.innerHTML,'')
})
test('only the Assault result lists purchases in game time order and from the viewer’s side',()=>{
  const state={variant:'ancient-assault',phase:'live',players:[
    {team:0,callsign:names.p2,buyback:{at:243}},{team:1,id:'p5',buyback:{at:70}},{team:0,id:'p0'}]}
  assert.equal(buybackRecap(state,{team:0},false),'')
  state.phase='ended'
  assert.match(plain(buybackRecap(state,{team:0},false)),/1:10 · Rivals · p5.*4:03 · Allies · moss &amp; &lt;stone&gt;/)
  assert.match(plain(buybackRecap(state,{team:1},true)),/Recompras.*Aliados · p5.*Rivales/)
  assert.equal(buybackRecap({...state,variant:'regular'},{team:1},false),'')
})
