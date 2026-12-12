import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {once} from 'node:events';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {WebSocket,WebSocketServer} from 'ws';
import {createGateway} from '../server/gateway.js';

async function listen(server,port=0){
  server.listen(port,'127.0.0.1');await once(server,'listening');
  return 'http://127.0.0.1:'+server.address().port;
}
async function host(prefix,build=prefix.repeat(16)){
  const version=prefix.repeat(20),matchId=prefix.repeat(24),room=prefix.repeat(6).toUpperCase();
  const token='test-seat-'+prefix, rooms=new Set(), fault={};
  const server=http.createServer(async(req,res)=>{
    const url=req.url;
    if(url==='/health' && fault.checkIdentity)await fault.checkIdentity();
    if(url==='/health')return res.writeHead(fault.health?503:200).end(JSON.stringify({protocol:2,build,draining:false}));
    if(url.endsWith('/asset-manifest.json'))return res.end(JSON.stringify({version,build}));
    if(url.startsWith('/v/'+version+'/'))return res.end('page '+version);
    if(url.startsWith('/api/')){
      if(req.headers.authorization!=='Bearer '+token)return res.writeHead(401).end();
      let body='';for await(const chunk of req)body+=chunk;
      return res.end(JSON.stringify({matchId,body}));
    }
    res.writeHead(404).end();
  });
  const sockets=new WebSocketServer({server,path:'/ws'});
  sockets.on('connection',ws=>ws.on('message',async(frame,binary)=>{
    assert.equal(binary,false);const msg=JSON.parse(frame);
    fault.frames?.push(msg.type);
    if(msg.type==='join'){
      if(fault.checkSeat)await fault.checkSeat();
      if(fault.hangup)return ws.terminate();
      if(fault.refusal)return ws.send(JSON.stringify({type:'error',...fault.refusal}));
      if(msg.token && msg.token!==token)return ws.send(JSON.stringify({type:'error',message:'The reserved seat could not be recovered.'}));
      if(msg.room && !rooms.has(msg.room))return ws.send(JSON.stringify({type:'error'}));
      rooms.add(room);ws.send(JSON.stringify({type:'welcome',room,token,matchId,build}));
    }else ws.send(JSON.stringify({type:'echo',value:msg.value,build}));
  }));
  const origin=await listen(server);
  return {origin,room,token,matchId,build,version,fault,entry:{origin,build,version},close:async()=>{for(const ws of sockets.clients)ws.terminate();sockets.close();await new Promise(r=>{server.close(r);server.closeAllConnections();});}};
}
function next(ws){return once(ws,'message',{signal:AbortSignal.timeout(3500)}).then(([data])=>JSON.parse(data));}
async function join(origin,build,options={}){
  const ws=new WebSocket(origin.replace('http','ws')+'/ws',{origin});
  await once(ws,'open');const first=next(ws);
  ws.send(JSON.stringify({type:'join',mode:'private',protocol:2,build,...options}));
  return {ws,first:await first};
}
async function echo(ws,value){
  const out=next(ws);ws.send(JSON.stringify({type:'echo',value}));return out;
}
test('rollout, pinned reload, invite, reconnect, APIs, drain, rollback and offline affinity',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'siege-gateway-'));
  const a=await host('a'),b=await host('b');
  const before=http.createServer();const origin=await listen(before);await new Promise(resolve=>before.close(resolve));
  const port=Number(new URL(origin).port);
  const config={current:'alpha',origins:[origin],releases:{alpha:a.entry,beta:b.entry}};
  const cfg=current=>({...config,current});let gateway=await createGateway(config,{directory:dir});
  await listen(gateway.server,port);
  t.after(async()=>{await gateway.close();await a.close();await b.close();await rm(dir,{recursive:true,force:true});});
  assert.equal(await (await fetch(origin)).text(),'page '+a.version);
  const original=await join(origin,a.build);
  assert.equal(original.first.room,a.room);
  assert.equal((await echo(original.ws,1)).build,a.build);

  await gateway.configure(cfg('beta'));
  assert.equal((await (await fetch(origin+'/asset-manifest.json')).json()).version,b.version);
  assert.equal(await (await fetch(origin)).text(),'page '+b.version);
  assert.equal(await (await fetch(origin+'/v/'+a.version+'/index.html')).text(),'page '+a.version);
  assert.equal((await (await fetch(origin+'/health',{headers:{referer:origin+'/v/'+a.version+'/index.html'}})).json()).build,a.build);
  assert.equal(await (await fetch(origin+'/?room='+a.room)).text(),'page '+a.version);
  const documentHeaders={'sec-fetch-mode':'navigate','sec-fetch-dest':'document'};
  const retained=await new Promise((resolve,reject)=>{
    http.get(origin+'/?room='+a.room,{headers:documentHeaders},async response=>{
      const parts=[];for await(const part of response)parts.push(part);
      resolve({status:response.statusCode,headers:response.headers,text:Buffer.concat(parts).toString()});
    }).on('error',reject);
  });
  assert.equal(retained.status,200);assert.equal(retained.headers['cache-control'],'no-store');
  assert.match(retained.text,new RegExp('/v/'+a.version+'/index.html\\?room='+a.room));
  const explicit=await fetch(origin+'/v/'+a.version+'/index.html?room='+a.room,{headers:documentHeaders});
  assert.equal(await explicit.text(),'page '+a.version);
  const observerEntry=await fetch(origin+'/client/observer.html?room='+a.room,{headers:documentHeaders,redirect:'manual'});
  assert.equal(observerEntry.status,302);assert.equal(observerEntry.headers.get('location'),'/v/'+a.version+'/client/observer.html?room='+a.room);
  assert.equal(new URL((await fetch(origin+'/v/'+b.version+'/client/observer.html?room='+a.room)).url).pathname,'/v/'+a.version+'/client/observer.html');
  assert.equal(new URL((await fetch(origin+'/client/observer.html?room='+a.room)).url).pathname,'/v/'+a.version+'/client/observer.html');
  const guest=await join(origin,a.build,{room:a.room});assert.equal(guest.first.matchId,a.matchId);
  const fresh=await join(origin,b.build);assert.equal(fresh.first.room,b.room);
  assert.equal((await echo(original.ws,2)).build,a.build);
  const wrongRoomVersion=(await join(origin,b.build,{room:a.room})).first;
  assert.equal(wrongRoomVersion.code,'BUILD_MISMATCH');
  assert.equal(wrongRoomVersion.reloadPath,'/v/'+a.version+'/index.html?room='+a.room);
  const assaultInvite=(await join(origin,b.build,{mode:'private',room:a.room,entryRoom:a.room,variant:'ancient-assault'})).first;
  assert.equal(assaultInvite.code,'BUILD_MISMATCH');
  assert.equal(assaultInvite.reloadPath,'/v/'+a.version+'/index.html?room='+a.room+'&mode=ancient-assault');
  const wrongObserver=(await join(origin,b.build,{mode:'observe',room:a.room})).first;
  assert.equal(wrongObserver.reloadPath,'/v/'+a.version+'/client/observer.html?room='+a.room);
  const staleNew=(await join(origin,a.build)).first;
  assert.equal(staleNew.code,'BUILD_MISMATCH');assert.equal(staleNew.reloadPath,'/v/'+b.version+'/index.html');
  const oldInviteInBotMatch={mode:'practice',room:a.room};
  const staleGuest=(await join(origin,a.build,oldInviteInBotMatch)).first;
  assert.equal(staleGuest.reloadPath,'/v/'+b.version+'/index.html');
  const newSolo=(await join(origin,b.build,oldInviteInBotMatch)).first;
  assert.equal(newSolo.matchId,b.matchId);
  const originalSolo=(await join(origin,a.build,{...oldInviteInBotMatch,token:a.token})).first;
  assert.equal(originalSolo.matchId,a.matchId);
  const missing=(await join(origin,a.build,{room:'ABC321'})).first;
  assert.equal(missing.code,'ROOM_UNAVAILABLE');assert.equal(missing.reloadPath,undefined);
  assert.equal((await fetch(origin+'/v/'+'f'.repeat(20)+'/index.html')).status,404);
  const expiredInvite=await fetch(origin+'/?room=FAFAFA');
  assert.equal(expiredInvite.status,404);
  assert.match(await expiredInvite.text(),/<a href="\/">Return to operations<\/a>/);
  assert.equal((await fetch(origin,{headers:{origin:'http://example.org'}})).status,403);
  assert.equal((await fetch(origin+'/api/replays/'+'d'.repeat(24))).status,404);
  const headers={authorization:'Bearer '+a.token};
  assert.equal((await fetch(origin+'/api/replays/'+a.matchId)).status,401);
  assert.equal((await (await fetch(origin+'/api/replays/'+a.matchId+'/poses/1',{headers})).json()).matchId,a.matchId);
  assert.equal((await (await fetch(origin+'/api/support/'+a.matchId,{headers,method:'POST',body:'private text'})).json()).body,'private text');

  gateway.setDraining(true);
  assert.equal((await fetch(origin+'/ready')).status,503);
  assert.equal((await join(origin,b.build)).first.type,'error');
  assert.equal((await join(origin,a.build,{room:a.room,token:a.token})).first.room,a.room);
  assert.equal((await echo(fresh.ws,3)).build,b.build);
  await gateway.configure(cfg('alpha'));assert.equal((await fetch(origin+'/ready')).status,200);
  assert.equal((await (await fetch(origin+'/asset-manifest.json')).json()).version,a.version);
  assert.equal((await echo(fresh.ws,4)).build,b.build);
  assert.equal((await join(origin,b.build,{room:b.room,token:b.token})).first.room,b.room);
  await assert.rejects(gateway.configure({...config,releases:{alpha:{...a.entry,origin:'http://example.org:80'}}}),/loopback/);
  assert.equal((await echo(original.ws,5)).build,a.build);

  await gateway.close();
  gateway=await createGateway(cfg('alpha'),{directory:dir});await listen(gateway.server,port);
  assert.equal(await (await fetch(origin+'/?room='+b.room)).text(),'page '+b.version);
  assert.equal((await join(origin,b.build,{room:b.room,token:b.token})).first.room,b.room);
  const db=new DatabaseSync(path.join(dir,'affinity.sqlite'),{readOnly:true});
  assert.deepEqual(db.prepare('PRAGMA table_info(affinity)').all().map(c=>c.name),['release','room','match']);
  assert.equal(db.prepare('SELECT count(*) n FROM affinity').get().n,2);db.close();
  await b.close();
  assert.equal((await fetch(origin+'/v/'+b.version+'/index.html')).status,503);
  assert.equal((await join(origin,b.build,{room:b.room})).first.message,'Original match host unavailable');
  assert.equal((await join(origin,a.build)).first.room,a.room);
});

test('adopt existing match headers before switching public ingress',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'siege-adopt-'));const a=await host('c');
  const record={type:'header',data:{matchId:a.matchId,build:a.build,room:a.room}};
  await writeFile(path.join(dir,a.matchId+'.ndjson'),JSON.stringify(record)+'\n'+'sensitive subsequent events');
  await writeFile(path.join(dir,a.matchId+'.access.json'),'unread private receipt');
  const reserve=http.createServer(),origin=await listen(reserve);await new Promise(r=>reserve.close(r));
  const gateway=await createGateway({origins:[origin],current:'one',releases:{one:{...a.entry,adoptDirectory:dir}}},{directory:dir});
  await listen(gateway.server,Number(new URL(origin).port));t.after(async()=>{await gateway.close();await a.close();await rm(dir,{recursive:true,force:true});});
  assert.equal(await (await fetch(origin+'/?room='+a.room)).text(),'page '+a.version);
  assert.equal((await fetch(origin+'/api/replays/'+a.matchId)).status,401);
});

test('visual-only promotion refreshes old new-allocation clients and retains original room affinity',async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),'siege-web-only-'));
  const a=await host('a'),b=await host('b',a.build);
  const reserve=http.createServer(),origin=await listen(reserve);await new Promise(r=>reserve.close(r));
  const config=current=>({current,origins:[origin],releases:{first:a.entry,second:b.entry}});
  const gateway=await createGateway(config('first'),{directory:dir});
  await listen(gateway.server,Number(new URL(origin).port));
  t.after(async()=>{await gateway.close();await Promise.all([a.close(),b.close()]);await rm(dir,{recursive:true,force:true});});
  const original=await join(origin,a.build,{webVersion:a.version});
  assert.equal(original.first.room,a.room);
  await gateway.configure(config('second'));
  const oldLobby=await join(origin,a.build,{webVersion:a.version});
  assert.equal(oldLobby.first.code,'BUILD_MISMATCH');
  assert.equal(oldLobby.first.reloadPath,'/v/'+b.version+'/index.html');
  assert.equal((await join(origin,b.build,{webVersion:b.version})).first.room,b.room);
  assert.equal((await join(origin,b.build)).first.room,b.room);
  assert.equal((await join(origin,b.build,{webVersion:b.version,room:a.room,token:a.token})).first.room,a.room);
  assert.equal((await join(origin,a.build,{webVersion:a.version,room:a.room})).first.room,a.room);
  assert.equal((await echo(original.ws,6)).build,a.build);
});

test('explicit invite arbitration precedes frozen boot on current, retained and versioned pages; each tab owns its seat',async t=>{
  const {runInNewContext}=await import('node:vm');
  const {createHash}=await import('node:crypto');
  const h=await host('a'),v=await host('b',h.build);const dir=await mkdtemp(path.join(tmpdir(),'gateway-tab-'));
  const reserve=http.createServer(),origin=await listen(reserve);await new Promise(r=>reserve.close(r));
  const cfg=current=>({origins:[origin],current,releases:{old:h.entry,active:v.entry}});
  const gateway=await createGateway(cfg('old'),{directory:dir});await listen(gateway.server,Number(new URL(origin).port));
  t.after(async()=>{await gateway.close();await Promise.all([h.close(),v.close()]);await rm(dir,{recursive:true,force:true});});
  const old=await join(origin,h.build,{mode:'practice'});assert.equal(old.first.room,h.room);
  await gateway.configure(cfg('active'));const target=await join(origin,v.build,{mode:'private'});assert.equal(target.first.room,v.room);
  // The two builds deliberately have equal rules hashes and different release graphs.
  const activeTab=JSON.stringify({room:h.room,token:old.first.token,opts:{mode:'practice'},matchId:old.first.matchId});
  const headers={'sec-fetch-mode':'navigate','sec-fetch-dest':'document','accept':'text/html'};
  async function navigate(url){return new Promise((resolve,reject)=>http.get(origin+url,{headers},async res=>{
    const parts=[];for await(const p of res)parts.push(p);resolve({status:res.statusCode,html:Buffer.concat(parts).toString(),headers:res.headers});
  }).on('error',reject));}
  function tab(raw){const keys=new Map(raw?[['siege.seat',raw]]:[]);return {keys,getItem:k=>keys.get(k)??null,setItem:(k,v)=>keys.set(k,v),removeItem:k=>keys.delete(k)};}
  async function execute(response,storage,requested,pathname,headResult,search=''){
    const nodes=new Map(),calls=[],redirects=[];let written='';
    function el(id){if(!nodes.has(id))nodes.set(id,{hidden:true,textContent:'',querySelector:el});return nodes.get(id);}
    el('#invite-entry').dataset={room:requested?.room??'',version:requested?.version??v.version,inviteQuery:response.html.match(/data-invite-query="([^"]*)"/)[1].replaceAll('&amp;','&'),retired:String(requested===h)};
    const document={querySelector:el,open(){},close(){},write(s){written=s;}};
    const location={origin,pathname,search,replace:url=>redirects.push(url),reload:()=>redirects.push('reload')};
    const navigation={URL,URLSearchParams,AbortSignal,document,location,sessionStorage:storage,performance:{getEntriesByType:()=>[{type:'navigate'}]},fetch:async(url,options)=>{
      calls.push(url);if(options?.method==='HEAD'){assert.equal(options.cache,'no-store');return headResult;}return {ok:true,text:async()=>'verified historical HTML'};}};
    const script=response.html.match(/<script>([\s\S]+?)<\/script>/)[1];
    await runInNewContext(script,navigation);return {el,calls,redirects,html:written};
  }
  for(const r of [h,v]){
    const saved=r===h?JSON.stringify({room:v.room,token:v.token,opts:{mode:'practice'}}):activeTab;
    for(const p of ['/', '/index.html','/v/'+r.version+'/index.html','/v/'+(r===h?v:h).version+'/index.html']){
      const response=await navigate(p+'?room='+r.room);assert.equal(response.status,200);assert.equal(response.headers['cache-control'],'no-store');
      assert(response.html.includes('data-room="'+r.room+'"'));assert(response.html.includes('data-version="'+r.version+'"'));
      const a=tab(saved),b=tab(saved),ua=await execute(response,a,r,p),ub=await execute(response,b,r,p);
      assert.equal(ua.el('#seat-invite-choice').hidden,false);assert.deepEqual(ua.calls,[]);assert.deepEqual(ua.redirects,[]);
      assert.equal(ua.el('[data-seat-choice="invite"]').textContent,'Join private room '+r.room);
      assert.equal(ub.el('[data-seat-choice="resume"]').textContent,'Resume previous match '+JSON.parse(saved).room);
      ua.el('[data-seat-choice="invite"]').onclick();assert.equal(a.getItem('siege.seat'),null);assert.equal(a.getItem('siege.previousSeat'),saved);
      assert.deepEqual(ua.redirects,['/v/'+r.version+'/index.html?room='+r.room]);
      ub.el('[data-seat-choice="resume"]').onclick();assert.equal(b.getItem('siege.seat'),saved);assert.equal(b.getItem('siege.previousSeat'),null);
      assert.deepEqual(ub.redirects,['/?room='+JSON.parse(saved).room]);
    }
  }
  const rules='&mode=loadout&roster=6v6', invite='/?room='+v.room+rules;
  const pinned='/v/'+v.version+'/index.html?room='+v.room+rules;
  const selected=await navigate(invite),savedTab=tab(activeTab);
  const choice=await execute(selected,savedTab,v,'/');
  choice.el('[data-seat-choice="invite"]').onclick();
  assert.deepEqual(choice.redirects,[pinned]);assert.equal(savedTab.getItem('siege.previousSeat'),activeTab);
  assert.deepEqual((await execute(selected,tab(null),v,'/')).redirects,[pinned]);
  const resolved=await fetch(origin+invite,{method:'HEAD',redirect:'manual'});
  assert.equal(resolved.headers.get('location'),pinned);
  const mismatch=await join(origin,v.build,{room:v.room,entryRoom:v.room,webVersion:h.version,variant:'loadout',roster:'6v6'});
  assert.equal(mismatch.first.reloadPath,pinned);
  for(const search of ['?room=', '?room=oops','?room='+v.room+'&room='+h.room,
    '?room='+v.room+'&mode=regular&mode=tower-race','?room='+v.room+'&mode=private',
    '?room='+v.room+'&roster=6v6','?room='+v.room+'&mode=loadout&roster=5v5&roster=6v6']){
    assert.equal((await navigate('/'+search)).status,400,search);
  }
  const bare=await navigate('/');assert.equal(bare.status,200);assert.match(bare.html,/data-room=""/);
  const oldTarget='/v/'+h.version+'/index.html?room='+h.room;
  const fromRoot=await execute(bare,tab(activeTab),null,'/',{ok:true,url:origin+oldTarget});
  assert.deepEqual(fromRoot.calls,['/?room='+h.room]);assert.deepEqual(fromRoot.redirects,[oldTarget.split('?')[0]]);assert(fromRoot.el('#seat-invite-choice').hidden);
  const flags=await execute(bare,tab(activeTab),null,'/',{ok:true,url:origin+oldTarget},'?quality=low&room=&panel=map');
  assert.deepEqual(flags.redirects,['/v/'+h.version+'/index.html?quality=low&panel=map']);
  const emptyRoot=await execute(bare,tab(null),null,'/');assert.deepEqual(emptyRoot.calls,[]);assert.deepEqual(emptyRoot.redirects,['/v/'+v.version+'/index.html']);
  const malformed=tab(JSON.stringify({room:'../elsewhere',token:h.token,opts:{}}));assert.deepEqual((await execute(bare,malformed,null,'/')).calls,[]);
  for(const head of [{ok:false,url:origin+oldTarget},{ok:true,url:'https://example.org'+oldTarget}]){
    const saved=tab(activeTab),waiting=await execute(bare,saved,null,'/',head);
    assert.deepEqual(waiting.redirects,[]);assert.equal(saved.getItem('siege.seat'),activeTab);assert.equal(waiting.el('#seat-unavailable').hidden,false);
    waiting.el('[data-seat-choice="retry"]').onclick();assert.deepEqual(waiting.redirects,['reload']);assert.equal(saved.getItem('siege.seat'),activeTab);
    waiting.el('[data-seat-choice="lobby"]').onclick();assert.equal(saved.getItem('siege.previousSeat'),activeTab);assert.equal(saved.getItem('siege.seat'),null);
    assert.equal(waiting.redirects.at(-1),'/v/'+v.version+'/index.html');
  }
  const p='/v/'+h.version+'/index.html',same=tab(activeTab),sameDoc=await navigate(p+'?room='+h.room);
  const restored=await execute(sameDoc,same,h,p);assert.deepEqual(restored.calls,[p]);assert.equal(restored.html,'verified historical HTML');assert.equal(same.getItem('siege.seat'),activeTab);
  const noQuery=await navigate(p);assert.equal(noQuery.html,'page '+h.version);
  assert.equal(createHash('sha256').update(await(await fetch(origin+p+'?room='+h.room)).text()).digest('hex'),createHash('sha256').update(noQuery.html).digest('hex'));
  const wrong=await join(origin,h.build,{room:h.room,token:h.token,mode:'practice',entryRoom:v.room});assert.equal(wrong.first.code,'INVITE_CONFLICT');
  const bad=await join(origin,h.build,{room:h.room,token:h.token,entryRoom:'bad'});assert.equal(bad.first.code,'INVITE_CONFLICT');
  const wrongVisual=await join(origin,h.build,{mode:'private',room:h.room,entryRoom:h.room,webVersion:v.version});assert.equal(wrongVisual.first.code,'BUILD_MISMATCH');assert.equal(wrongVisual.first.reloadPath,p+'?room='+h.room);
  const recovered=await join(origin,h.build,{room:h.room,entryRoom:h.room,token:h.token,mode:'practice',webVersion:h.version});assert.equal(recovered.first.matchId,h.matchId);
  const invited=await join(origin,v.build,{mode:'private',room:v.room,entryRoom:v.room,webVersion:v.version});assert.equal(invited.first.room,v.room);
  assert.equal((await echo(old.ws,7)).build,h.build);
});

test('credentialed recovery treats temporary route/connect failures separately from terminal authority responses',async t=>{
  const server=await host('e'),dir=await mkdtemp(path.join(tmpdir(),'gateway-recover-'));
  const reserve=http.createServer(),origin=await listen(reserve);await new Promise(r=>reserve.close(r));
  const gateway=await createGateway({current:'server',origins:[origin],releases:{server:server.entry}},{directory:dir});
  await listen(gateway.server,Number(new URL(origin).port));
  t.after(async()=>{await gateway.close();await server.close();await rm(dir,{recursive:true,force:true});});
  const original=await join(origin,server.build,{mode:'practice'});assert.equal(original.first.room,server.room);
  async function attempt(extra){
    const sock=new WebSocket(origin.replace('http','ws')+'/ws',{origin}),messages=[];
    sock.on('message',frame=>messages.push(JSON.parse(frame)));
    await once(sock,'open');const ended=once(sock,'close',{signal:AbortSignal.timeout(4500)});
    sock.send(JSON.stringify({type:'join',mode:'practice',protocol:2,build:server.build,room:server.room,token:server.token,...extra}));
    const [code,reason]=await ended;return {messages,code,reason:reason.toString()};
  }
  for(const fault of ['health','hangup']){
    server.fault[fault]=true;
    const old=await attempt({});assert.deepEqual(old,{messages:[],code:1013,reason:'Original match host unavailable'});
    const current=await attempt({seatRecovery:1});assert.equal(current.code,1013);assert.deepEqual(current.messages,[{type:'error',code:'ROUTE_UNAVAILABLE',message:'Original match host unavailable'}]);
    server.fault[fault]=false;
  }
  const invalid=await attempt({token:'not-this-seat'});assert.equal(invalid.messages[0].code,'SEAT_UNAVAILABLE');assert.equal(invalid.code,1008);
  server.fault.refusal={code:'SEAT_UNAVAILABLE',message:'Expired'};assert.equal((await attempt({seatRecovery:1})).messages[0].code,'SEAT_UNAVAILABLE');
  server.fault.refusal={message:'Entry denied by the authority'};assert.equal((await attempt({})).messages[0].code,'JOIN_REFUSED');
  server.fault.refusal=null;
  const restored=await join(origin,server.build,{mode:'practice',room:server.room,token:server.token,seatRecovery:1});assert.equal(restored.first.matchId,server.matchId);
});

test('a legacy resume ignores early input during identity and seat checks; duplicate joins end a pending entry once',async t=>{
  const h=await host('d'),dir=await mkdtemp(path.join(tmpdir(),'gateway-inflight-'));
  const reserve=http.createServer(),origin=await listen(reserve);await new Promise(r=>reserve.close(r));
  const gateway=await createGateway({current:'home',origins:[origin],releases:{home:h.entry}},{directory:dir});
  await listen(gateway.server,Number(new URL(origin).port));
  t.after(async()=>{await gateway.close();await h.close();await rm(dir,{recursive:true,force:true});});
  const original=await join(origin,h.build,{mode:'practice'});assert.equal(original.first.room,h.room);
  const resume={type:'join',mode:'practice',room:h.room,token:h.token,build:h.build,protocol:2};
  async function connection(){const ws=new WebSocket(origin.replace('http','ws')+'/ws',{origin});await once(ws,'open');return ws;}
  function pauseAt(key){
    const arrived=Promise.withResolvers(),release=Promise.withResolvers();
    h.fault[key]=()=>{arrived.resolve();return release.promise;};
    return {arrived:arrived.promise,resume:release.resolve};
  }
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function delivered(ws){
    // Pong follows the preceding messages on this same TCP stream, even while
    // the authority gates are held or the test runner is CPU-contended.
    const reply=once(ws,'pong',{signal:AbortSignal.timeout(4000)});
    ws.ping();await reply;
  }
  const client=await connection(),replies=[];client.on('message',buf=>replies.push(JSON.parse(buf).type));
  h.fault.frames=[];const health=pauseAt('checkIdentity'),seat=pauseAt('checkSeat');
  const welcome=next(client);client.send(JSON.stringify(resume));await health.arrived;
  for(const type of ['input','resync','receipt'])client.send(JSON.stringify({type,seq:3}));
  await delivered(client);assert.deepEqual(replies,[]);assert.deepEqual(h.fault.frames,[]);health.resume();
  await seat.arrived;for(const type of ['input','echo'])client.send(JSON.stringify({type,seq:4}));
  await delivered(client);assert.deepEqual(replies,[]);assert.deepEqual(h.fault.frames,['join']);seat.resume();
  const recovered=await welcome;assert.equal(recovered.type,'welcome');assert.equal(recovered.matchId,original.first.matchId);
  assert.equal((await echo(client,9)).value,9);assert.deepEqual(h.fault.frames,['join','echo']);assert.deepEqual(replies,['welcome','echo']);
  for(const bad of [JSON.stringify(resume),'{}','not-json']){
    const gate=pauseAt('checkIdentity'),offender=await connection(),received=[];h.fault.frames=[];
    offender.on('message',data=>received.push(JSON.parse(data)));
    const closed=once(offender,'close',{signal:AbortSignal.timeout(4000)});
    offender.send(JSON.stringify(resume));await gate.arrived;
    offender.send(bad);offender.send(JSON.stringify({type:'input'}));offender.send(JSON.stringify(resume));
    assert.equal((await closed)[0],1008);gate.resume();await delay(45);
    assert.equal(received.length,1);assert.equal(received[0].code,'JOIN_REFUSED');assert.deepEqual(h.fault.frames,[]);
  }
});
