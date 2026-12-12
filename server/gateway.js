// Optional same-origin front door. Match and seat authorization belongs to each host.
import http from 'node:http';
import {parseRoomQuery,roomInvitePath,selectedInvitePath} from '../client/room-invite.js';
import {mkdirSync, readFileSync} from 'node:fs';
import {readdir,open} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {WebSocket,WebSocketServer} from 'ws';

const versionPattern=/^[a-f0-9]{20}$/, buildPattern=/^[a-f0-9]{16}$/;
const roomPattern=/^[A-F0-9]{6}$/, matchPattern=/^[a-f0-9]{24}$/;
// This browser entry runs before the selected historical client's first module. The
// gateway sees only the chosen room code. Seat capabilities stay in this tab.
async function navigateInvitation(){
  const root=document.querySelector('#invite-entry');
  const {room,version,retired}=root.dataset;
  const original='/v/'+version+'/index.html';
  const originalInvite=original+root.dataset.inviteQuery;
  const choice=document.querySelector('#seat-invite-choice');
  const status=document.querySelector('#entry-status');
  let raw,seat;
  try{raw=sessionStorage.getItem('siege.seat');seat=JSON.parse(raw);}catch{}
  const saved=typeof seat?.room==='string'?seat.room.toUpperCase():'';
  const hasSeat=typeof seat?.token==='string' && Boolean(seat.token) && seat.opts && /^[A-F0-9]{6}$/.test(saved);
  function shelveSeatAndOpen(url){
    try{
      if(sessionStorage.getItem('siege.seat')!==raw){location.reload();return;}
      sessionStorage.setItem('siege.previousSeat',raw);
      sessionStorage.removeItem('siege.seat');
    }catch{
      status.textContent='This tab could not back up your previous seat.';
      const link=document.createElement('a');link.href=url;link.target='_blank';link.rel='noopener';
      link.dataset.inviteNewTab='';
      link.textContent=room?'Open invitation in a new tab':'Open current battlefield in a new tab';
      status.append(' ',link);status.hidden=false;link.focus();return;
    }
    location.replace(url);
  }
  if(!room){
    if(!hasSeat){location.replace(original+location.search);return;}
    // Follow the public room route without presenting any credential. This also
    // distinguishes a retired/unavailable host before loading its frozen code.
    try{
      const response=await fetch('/?room='+saved,{method:'HEAD',cache:'no-store',signal:AbortSignal.timeout(6000)});
      const target=new URL(response.url);
      if(response.ok && target.origin===location.origin && /^\/v\/[a-f0-9]{20}\/index\.html$/.test(target.pathname) && target.searchParams.get('room')===saved){
        // This navigation recovered a seat; keep the original non-invitation URL.
        const query=new URLSearchParams(location.search);query.delete('room');
        location.replace(target.pathname+(query.size?'?'+query:''));return;
      }
    }catch{}
    status.textContent='Previous match '+saved+' is unavailable. Your seat is still saved in this tab.';
    document.querySelector('#seat-unavailable').hidden=false;
    document.querySelector('[data-seat-choice="retry"]').onclick=()=>location.reload();
    document.querySelector('[data-seat-choice="lobby"]').onclick=()=>shelveSeatAndOpen(original);
    return;
  }
  if(hasSeat && saved!==room){
    const invite=choice.querySelector('[data-seat-choice="invite"]');
    const resume=choice.querySelector('[data-seat-choice="resume"]');
    invite.textContent='Join private room '+room;
    resume.textContent='Resume previous match '+saved;
    choice.hidden=false;status.hidden=true;
    invite.onclick=()=>shelveSeatAndOpen(originalInvite);
    resume.onclick=()=>location.replace('/?room='+saved);
    return;
  }
  const unpinned=!location.pathname.startsWith('/v/');
  if(unpinned && retired==='true' && !seat && performance.getEntriesByType('navigation')[0]?.type==='reload'){
    document.querySelector('#retained-invite').hidden=false;status.hidden=true;return;
  }
  if(location.pathname!==original){location.replace(originalInvite);return;}
  // A resource fetch receives the original, immutable HTML. Replacing this
  // document keeps the canonical pinned URL, original tab and normal reloads.
  try{
    const response=await fetch(original,{redirect:'error'});
    if(!response.ok)throw Error();
    const html=await response.text();
    document.open();document.write(html);document.close();
  }catch{status.textContent='The battlefield could not load. Reload this page to try again.';}
}
const inviteNavigation='('+navigateInvitation.toString()+')();';
function invitationDocument(res,version,room,retired,query){
  // The query is canonical ASCII from selectedInvitePath. Escape it for HTML attributes.
  const escapedQuery=query.replaceAll('&','&amp;');
  const original='/v/'+version+'/index.html'+escapedQuery;
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
    'Vary':'Sec-Fetch-Mode, Sec-Fetch-Dest, Accept','X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"object-src 'none'; base-uri 'self'; form-action 'self'"});
  res.end(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Ancient Siege · Deployment</title>
    <style>html{color-scheme:dark;background:#142019;color:#eee9d9;font:18px/1.5 system-ui}main{max-width:36em;margin:14vh auto;padding:1.4em}h1{font:600 2.4em Georgia,serif}a,button{color:#f0d28b;background:#1c3025;font:inherit;display:inline-block;padding:.6em .9em;border:1px solid #798778;border-radius:.25em;margin:.3em .4em .3em 0;cursor:pointer}</style>
    <main id="invite-entry" data-room="${room}" data-version="${version}" data-invite-query="${escapedQuery}" data-retired="${retired}"><p id="entry-status">Opening battlefield…</p>
    <section id="seat-unavailable" hidden><button type="button" data-seat-choice="retry">Retry previous match</button><button type="button" data-seat-choice="lobby">Return to operations</button></section>
    <section id="seat-invite-choice" hidden><h1>Choose your match</h1><p>This tab has a reserved seat in another match. Choose which room to open.</p><button type="button" data-seat-choice="invite"></button><button type="button" data-seat-choice="resume"></button></section>
    <section id="retained-invite" hidden><h1>Choose your battlefield</h1><p>Room ${room} belongs to an earlier release. New matches open on the current battlefield.</p><a href="/" id="current-battlefield">Open current battlefield</a><a href="${original}" id="original-room">Reopen private room</a></section>
    <noscript>Enable JavaScript to enter the battlefield.</noscript></main><script>${inviteNavigation}</script></html>`);
}
function documentNavigation(req){
  if(req.method!=='GET')return false;
  const mode=req.headers['sec-fetch-mode'],dest=req.headers['sec-fetch-dest'];
  if(mode)return mode==='navigate' && (!dest || dest==='document'||dest==='iframe');
  return /\btext\/html\b/i.test(req.headers.accept||'');
}
function upstreamOrigin(value){
  const url=new URL(value);
  if(url.protocol!=='http:' || !['127.0.0.1','[::1]'].includes(url.hostname) || !url.port || value!==url.origin)throw Error('Upstreams must be explicit loopback HTTP origins with ports');
  return url.origin;
}
function publicOrigin(value){
  const url=new URL(value);
  if(!['http:','https:'].includes(url.protocol) || value!==url.origin)throw Error('Expected a public HTTP(S) origin');
  return url.origin;
}
async function upstreamJson(origin,pathname){
  const res=await fetch(origin+pathname,{signal:AbortSignal.timeout(2500),redirect:'error'});
  if(!res.ok)throw Error('Unable to verify host identity');
  return res.json();
}
async function identity(release){
  const [health,manifest]=await Promise.all([upstreamJson(release.origin,'/health'),upstreamJson(release.origin,'/asset-manifest.json')]);
  if(health.build!==release.build || manifest.build!==release.build || manifest.version!==release.version || !Number.isSafeInteger(health.protocol))throw Error('Configured build or web version differs from live host');
  return health;
}
const roomCode=value=>typeof value==='string'?value.toUpperCase():'';
function fail(res,status,message){
  if(res.headersSent){res.destroy();return;}
  res.writeHead(status,{'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8'}).end(message);
}
function forward(req,res,release){
  // Forward only headers used by our HTTP protocol. Credentials pass solely on the match API.
  const headers={};
  for(const h of ['accept','accept-encoding','if-none-match','if-modified-since','range','content-type','content-length'])if(req.headers[h])headers[h]=req.headers[h];
  if(req.url.startsWith('/api/') && req.headers.authorization)headers.authorization=req.headers.authorization;
  const outgoing=http.request(release.origin+req.url,{method:req.method,headers},incoming=>{
    if(res.destroyed){incoming.destroy();return;}
    // Once headers arrive the body is ordinary network traffic.
    outgoing.setTimeout(15000);
    const headers={...incoming.headers};
    for(const h of ['connection','keep-alive','transfer-encoding','proxy-authenticate','set-cookie','upgrade','trailer'])delete headers[h];
    res.writeHead(incoming.statusCode,headers);
    incoming.on('error',()=>res.destroy());
    incoming.pipe(res);
  });
  // A cold, participant-authorized pose request can reconstruct an entire
  // finished match before writing headers. The upstream verifies membership
  // and caps concurrent reconstruction jobs. Keep a finite first-byte budget.
  const pendingReplay=req.method==='GET'&&Boolean(headers.authorization)&&
    /^\/api\/replays\/[a-f0-9]{24}\/poses\/(?:manifest|geometry|\d{1,7})(?:\?|$)/.test(req.url);
  outgoing.setTimeout(pendingReplay?300000:15000,()=>outgoing.destroy());
  outgoing.on('error',()=>fail(res,503,'Match host unavailable'));
  res.on('close',()=>{if(!res.writableFinished)outgoing.destroy();});
  req.pipe(outgoing);
}
function sendFailure(ws,message,code='ROUTE_UNAVAILABLE',reloadPath){
  if(ws.readyState!==WebSocket.OPEN)return;
  ws.send(JSON.stringify({type:'error',code,message,reloadPath}),()=>ws.close(1008,'Match route unavailable'));
}
async function adoptDirectory(dir,release,remember){
  // Read the first NDJSON header only. Seat receipts/private request logs never enter this index.
  for(const name of await readdir(dir)){
    if(!/^[a-f0-9]{24}\.ndjson$/.test(name))continue;
    const file=await open(path.join(dir,name),'r');
    try{
      const bytes=Buffer.alloc(4096);
      const {bytesRead}=await file.read(bytes,0,bytes.length,0),end=bytes.subarray(0,bytesRead).indexOf(10);
      if(end<0)continue;
      const {type,data}=JSON.parse(bytes.subarray(0,end).toString());
      if(type==='header' && data?.matchId+'.ndjson'===name && data.build===release.build && roomPattern.test(data.room))remember(release.id,data.room,data.matchId);
    }finally{await file.close();}
  }
}
export async function createGateway(config,{directory='var/gateway'}={}){
  mkdirSync(directory,{recursive:true,mode:0o700});
  const db=new DatabaseSync(path.join(directory,'affinity.sqlite'));
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS affinity (release TEXT NOT NULL, room TEXT NOT NULL, match TEXT NOT NULL, PRIMARY KEY(release,room,match)); CREATE INDEX IF NOT EXISTS room_routes ON affinity(room); CREATE INDEX IF NOT EXISTS match_routes ON affinity(match); CREATE TABLE IF NOT EXISTS identities (release TEXT PRIMARY KEY, build TEXT NOT NULL, version TEXT NOT NULL)');
  const insert=db.prepare('INSERT OR IGNORE INTO affinity(release,room,match) VALUES(?,?,?)');
  const byRoom=db.prepare('SELECT DISTINCT release FROM affinity WHERE room=? LIMIT 2');
  const byMatch=db.prepare('SELECT DISTINCT release FROM affinity WHERE match=? LIMIT 2');
  const remember=(id,room,match)=>insert.run(id,room,match);
  let active,draining=false;
  async function configure(cfg) {
    if(!cfg?.releases || !Array.isArray(cfg.origins) || !cfg.origins.length)throw Error('Define releases, current and explicit public origins');
    const releases=new Map(), versions=new Map(), upstreams=new Set();
    for(const [id,entry] of Object.entries(cfg.releases)){
      if(!/^[a-zA-Z0-9_-]{1,64}$/.test(id) || !buildPattern.test(entry.build) || !versionPattern.test(entry.version) || versions.has(entry.version))throw Error('Invalid or duplicated release identity');
      const release={...entry,id,origin:upstreamOrigin(entry.origin)};
      if(upstreams.has(release.origin))throw Error('Use one known origin per authority');
      upstreams.add(release.origin);
      const saved=db.prepare('SELECT build,version FROM identities WHERE release=?').get(id);
      if(saved && (saved.build!==release.build || saved.version!==release.version))throw Error('Release IDs must retain their original build and web version');
      releases.set(id,release);versions.set(entry.version,release);
    }
    const current=releases.get(cfg.current);
    if(!current)throw Error('Unknown current release');
    const origins=new Set(cfg.origins.map(publicOrigin));
    // An offline historic host stays unavailable without blocking a new healthy release.
    await identity(current);
    for(const release of releases.values()){
      if(release.adoptDirectory)await adoptDirectory(release.adoptDirectory,release,remember);
      db.prepare('INSERT OR IGNORE INTO identities VALUES(?,?,?)').run(release.id,release.build,release.version);
    }
    active={releases,versions,current,origins,hosts:new Set([...origins].map(v=>new URL(v).host))};
    draining=cfg.draining===true;
  }
  try{await configure(config);}catch(e){db.close();throw e;}
  function lookup(statement,key){
    const rows=statement.all(key);
    return rows.length===1 ? active.releases.get(rows[0].release) : undefined;
  }
  function validOrigin(req){
    if(!active.hosts.has(req.headers.host))return false;
    if(!req.headers.origin)return true;
    return active.origins.has(req.headers.origin) && new URL(req.headers.origin).host===req.headers.host;
  }
  function referrerRelease(req){
    if(!req.headers.referer)return;
    try{
      const url=new URL(req.headers.referer);
      if(active.origins.has(url.origin) && url.host===req.headers.host)return active.versions.get(/^\/v\/([a-f0-9]{20})\//.exec(url.pathname)?.[1]);
    }catch{}
  }
  const server=http.createServer((req,res)=>{
    if(!validOrigin(req))return fail(res,403,'Unknown origin');
    if(!req.url?.startsWith('/') || req.url.startsWith('//') || req.url.includes('\\'))return fail(res,400,'Invalid route');
    let url;
    try{url=new URL(req.url,'http://local');}catch{return fail(res,400,'Invalid route');}
    const pathname=url.pathname;
    if(req.method!=='GET' && req.method!=='HEAD' && !(req.method==='POST' && /^\/api\/support\/[a-f0-9]{24}$/.test(pathname)))return fail(res,405,'Method unavailable');
    if(pathname==='/ready'){
      if(draining)return fail(res,503,'New allocations paused');
      const release=active.current;
      identity(release).then(health=>{
        const ready=active.current===release && !draining && !health.draining;
        res.writeHead(ready?200:503,{'Cache-Control':'no-store','Content-Type':'application/json'}).end(JSON.stringify({ready,build:release.build}));
      },()=>fail(res,503,'Current release unavailable'));
      return;
    }
    let release=active.current;
    const entry=/^\/(?:v\/([a-f0-9]{20})\/)?(index\.html|client\/observer\.html)$/.exec(pathname);
    if(pathname==='/' || entry){
      const pinned=entry?.[1],page=entry?.[2]||'index.html';
      if(pinned && !active.versions.has(pinned))return fail(res,404,'Unknown game release');
      const selection=parseRoomQuery(url.search);
      if(!selection)return fail(res,400,'Invalid room or game mode in this link.');
      const code=selection.room;
      const query=code?selectedInvitePath(code,url.search).slice(1):url.search;
      release=code?lookup(byRoom,code):(pinned?active.versions.get(pinned):active.current);
      if(!release){
        // Keep the missing-room status and give players a way back to the live lobby.
        res.writeHead(404,{'Cache-Control':'no-store','Content-Type':'text/html; charset=utf-8'});
        return res.end('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Room unavailable · Ancient Siege</title><main><h1>Room unavailable</h1><p>Check the private invite with your host or return to the lobby to start a match.</p><a href="/">Return to operations</a></main></html>');
      }
      if((code || !pinned) && page==='index.html' && documentNavigation(req))return invitationDocument(res,release.version,code,release!==active.current,code?query:'');
      if(pinned===release.version)return forward(req,res,release);
      return res.writeHead(302,{'Location':'/v/'+release.version+'/'+page+query,'Cache-Control':'no-store'}).end();
    }
    if(pathname.startsWith('/v/'))release=active.versions.get(/^\/v\/([a-f0-9]{20})\//.exec(pathname)?.[1]);
    else if(pathname.startsWith('/api/')){
      const id=/^\/api\/(?:support|replays)\/([a-f0-9]{24})(?:\/poses\/(?:manifest|geometry|\d{1,7}))?$/.exec(pathname)?.[1];
      release=id && lookup(byMatch,id);
    }else release=referrerRelease(req)??release;
    if(!release)return fail(res,404,'Match route unavailable');
    if(pathname.startsWith('/api/')){
      // Participant credentials may only be forwarded after verifying the original authority.
      identity(release).then(()=>forward(req,res,release),()=>fail(res,503,'Original match host unavailable'));
    }else forward(req,res,release);
  });
  const sockets=new WebSocketServer({noServer:true,maxPayload:8192,perMessageDeflate:{threshold:1024,zlibDeflateOptions:{level:1},concurrencyLimit:8,serverMaxWindowBits:12}});
  server.on('upgrade',(req,socket,head)=>{
    if(req.url!=='/ws'||!validOrigin(req)){socket.destroy();return;}
    sockets.handleUpgrade(req,socket,head,client=>connect(client));
  });
  const peers=new Set();
  function connect(client){
    let upstream,selecting=false,welcomed=false,recovery=null,entryEnded=false;
    function unavailable(){
      if(entryEnded || client.readyState!==WebSocket.OPEN)return;
      entryEnded=true;
      const message='Original match host unavailable';
      if(!recovery || welcomed)return sendFailure(client,message);
      const close=()=>client.close(1013,message);
      // Earlier clients discard their saved seat on a pre-welcome error frame.
      // Their normal transport close handler already retries the original seat.
      if(recovery==='legacy')return close();
      client.send(JSON.stringify({type:'error',code:'ROUTE_UNAVAILABLE',message}),close);
    }
    function rejectEntry(message,code,reloadPath){
      if(entryEnded)return;
      entryEnded=true;clearTimeout(timer);sendFailure(client,message,code,reloadPath);
    }
    const timer=setTimeout(()=>recovery?unavailable():rejectEntry('Join timed out'),6500);
    timer.unref();
    const pair={client,close:()=>{client.terminate();upstream?.terminate();}};
    peers.add(pair);
    client.on('close',()=>{clearTimeout(timer);peers.delete(pair);if(upstream?.readyState===WebSocket.OPEN)upstream.close();else if(upstream?.readyState===WebSocket.CONNECTING)upstream.terminate();});
    client.on('error',()=>client.terminate());
    client.on('message',async(data,binary)=>{
      if(entryEnded || client.readyState!==WebSocket.OPEN)return;
      if(welcomed){
        if(upstream?.readyState!==WebSocket.OPEN)return;
        if(upstream.bufferedAmount>262144)return pair.close();
        upstream.send(data,{binary});return;
      }
      if(binary)return rejectEntry('JSON text required','JOIN_REFUSED');
      let join;try{join=JSON.parse(data);}catch{return rejectEntry('Invalid request','JOIN_REFUSED');}
      if(!join || typeof join.type!=='string' || !join.type)return rejectEntry('Invalid request','JOIN_REFUSED');
      if(selecting){
        // Input and acknowledgments can resume while the original join is still
        // awaiting its host. Nothing from this interval is replayed on admission.
        if(join.type==='join')return rejectEntry('A join is already in progress','JOIN_REFUSED');
        return;
      }
      if(join.type!=='join')return rejectEntry('A join must be the first request','JOIN_REFUSED');
      selecting=true;
      // New bootstraps declare the explicit invitation after the tab resolves its
      // choice. Refuse an unsolicited seat capability before opening any upstream.
      const entryRoom=join.entryRoom===undefined?null:roomCode(join.entryRoom);
      if(entryRoom!==null && (!roomPattern.test(entryRoom) || entryRoom!==roomCode(join.room) || (!join.token && join.mode!=='private')))
        return rejectEntry('Choose the invited room or your saved match before joining.','INVITE_CONFLICT');
      // Earlier clients copied the last private invite into unrelated new deployments.
      // A reconnect always keeps its room, regardless of the original match mode.
      if(!join.token && join.room && ['practice','unranked','training','range','tour','duel'].includes(join.mode)){
        delete join.room;
        data=JSON.stringify(join);
      }
      const hasRoom=join.room!==undefined && join.room!==null && join.room!=='';
      const room=roomCode(join.room);
      const release=hasRoom && roomPattern.test(room)?lookup(byRoom,room):hasRoom?null:active.current;
      if(!release || (join.token && !hasRoom))return rejectEntry('This room could not be located. Check the original invite.','ROOM_UNAVAILABLE');
      const page=join.mode==='observe'?'client/observer.html':'index.html';
      let query=hasRoom?'?room='+room:'';
      if(hasRoom && page==='index.html' && !join.token && join.variant!==undefined){
        try{query=roomInvitePath({room,variant:join.variant,roster:join.roster}).slice(1);}
        catch{return rejectEntry('Invalid room rules.','JOIN_REFUSED');}
      }
      const reloadPath='/v/'+release.version+'/'+page+query;
      const mismatch=()=>rejectEntry(hasRoom?'Open this room’s original battlefield to join or recover your seat.':'A newer battlefield is serving new matches. Refresh this page, then select Deploy.','BUILD_MISMATCH',reloadPath);
      if(join.build!==release.build)return mismatch();
      // A previously loaded lobby might share the current rules with an older
      // visual revision. Existing invites, observers and seat recovery keep room affinity.
      if((!hasRoom || entryRoom!==null) && join.webVersion!==undefined && join.webVersion!==release.version)return mismatch();
      if(join.token && hasRoom)recovery=join.seatRecovery===1?'informed':'legacy';
      try{
        const health=await identity(release);
        if(join.protocol!==health.protocol)return mismatch();
        if(!hasRoom && (draining || health.draining || release!==active.current))return rejectEntry('New match allocations are paused');
      }catch{return unavailable();}
      if(entryEnded || client.readyState!==WebSocket.OPEN)return;
      upstream=new WebSocket(release.origin.replace('http:','ws:')+'/ws',{origin:release.origin,handshakeTimeout:2500,maxPayload:2*1024*1024,perMessageDeflate:false});
      upstream.on('open',()=>{if(!entryEnded && client.readyState===WebSocket.OPEN)upstream.send(data,{binary:false});else upstream.close();});
      upstream.on('error',unavailable);
      upstream.on('close',(code,reason)=>{
        if(entryEnded)return;
        if(!welcomed && [1001,1006,1011,1012,1013].includes(code))return unavailable();
        if(client.readyState===WebSocket.OPEN)client.close(code>=1000&&code<=4999&&![1004,1005,1006,1015].includes(code)?code:1011,reason.toString().slice(0,80));
      });
      upstream.on('message',(frame,binary)=>{
        if(entryEnded || client.readyState!==WebSocket.OPEN)return;
        if(!welcomed || (!binary && frame.subarray(0,17).toString()==='{"type":"welcome"')){
          let welcome;try{welcome=JSON.parse(frame);}catch{return pair.close();}
          if(welcome.type==='error'){
            const message=String(welcome.message || 'Match entry refused');
            const code=welcome.code || (message==='The reserved seat could not be recovered.'?'SEAT_UNAVAILABLE':'JOIN_REFUSED');
            return rejectEntry(message,code);
          }
          if(welcome.type!=='welcome' || welcome.build!==release.build || !roomPattern.test(welcome.room) || !matchPattern.test(welcome.matchId))return pair.close();
          try{remember(release.id,welcome.room,welcome.matchId);}catch{return pair.close();}
          if(lookup(byRoom,welcome.room)?.id!==release.id)return rejectEntry('Ambiguous room code');
          clearTimeout(timer);welcomed=true;
        }
        if(client.bufferedAmount>2*1024*1024)return pair.close();
        client.send(frame,{binary});
      });
    });
  }
  return {server,configure,setDraining(value){draining=Boolean(value);},close:async()=>{
    for(const peer of peers)peer.close();
    await new Promise(resolve=>{server.close(resolve);server.closeAllConnections();});
    sockets.close();db.close();
  }};
}
if(process.argv[1] && import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const filename=process.env.SIEGE_GATEWAY_CONFIG;
  if(!filename)throw Error('Set SIEGE_GATEWAY_CONFIG to the release routing JSON file');
  const config=()=>JSON.parse(readFileSync(filename,'utf8'));
  const gateway=await createGateway(config(),{directory:process.env.SIEGE_GATEWAY_DATA||'var/gateway'});
  gateway.server.listen(Number(process.env.PORT||4173),process.env.HOST||'127.0.0.1',()=>console.log('Ancient Siege gateway listening on '+gateway.server.address().port));
  let reload=Promise.resolve();
  process.on('SIGHUP',()=>{reload=reload.then(()=>gateway.configure(config())).then(()=>console.log('Gateway release configuration reloaded'),error=>console.error('Gateway retained its last configuration:',error.message));});
  process.on('SIGUSR2',()=>gateway.setDraining(true));
  for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>gateway.close());
}
