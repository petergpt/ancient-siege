import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {mkdtemp,writeFile,mkdir,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {serveGameFile} from '../server/static.js';
import {visualVersionFor} from '../server/web-release.js';
import {verifyBundle} from '../distribution/verify.mjs';

test('web origin keeps a previous revision addressable while the new index pins its own graph',async()=>{
  const temp=await mkdtemp(path.join(tmpdir(),'ancient-web-release-'));
  const archive=process.env.SIEGE_WEB_ARCHIVE,pin=process.env.SIEGE_WEB_VERSION;
  delete process.env.SIEGE_WEB_VERSION;
  process.env.SIEGE_WEB_ARCHIVE=path.join(temp,'published');
  let server;
  try{
    const roots=[path.join(temp,'v1'),path.join(temp,'v2')];
    for(const [i,root] of roots.entries()){
      await mkdir(path.join(root,'client'),{recursive:true});
      await mkdir(path.join(root,'assets','materials'),{recursive:true});
      await writeFile(path.join(root,'assets','materials','bark.webp'),'dynamic texture revision '+i);
      await writeFile(path.join(root,'index.html'),'<script type="module" src="/client/main.js"></script>');
      await writeFile(path.join(root,'client','main.js'),'import "/game/release.js"; new URL("../assets/materials/bark.webp",import.meta.url); export const revision='+i+';');
      await writeFile(path.join(root,'client','observer.html'),'<script type="module" src="/client/main.js"></script>');
    }
    let active=roots[0];
    server=createServer((req,res)=>serveGameFile(req,res,active,new URL(req.url,'http://local').pathname));
    server.listen(0,'127.0.0.1');await once(server,'listening');
    const origin='http://127.0.0.1:'+server.address().port;
    const old=await(await fetch(origin+'/asset-manifest.json')).json();
    active=roots[1];
    const next=await(await fetch(origin+'/asset-manifest.json')).json();
    assert.notEqual(old.version,next.version);
    assert.equal(await visualVersionFor(roots[1],old.build,old.version),old.version);
    const index=await(await fetch(origin)).text();
    assert.ok(index.includes('/v/'+next.version+'/client/main.js'));
    for(const [i,m] of [old,next].entries()){
      assert.ok(m.assets.every(a=>!a.url.includes('materials/bark')));
      const texture=m.optionalAssets.find(a=>a.url.endsWith('/assets/materials/bark.webp'));
      assert.ok(texture);
      const cold=await fetch(origin+texture.url);
      assert.equal(cold.status,200);assert.equal(await cold.text(),'dynamic texture revision '+i);
      assert.equal((await fetch(origin+texture.url,{headers:{'if-none-match':cold.headers.get('etag')}})).status,304);
      const entry=m.assets.find(a=>a.url.endsWith('/client/main.js'));
      const res=await fetch(origin+entry.url),body=await res.text();
      assert.ok(body.includes('revision='+i));assert.ok(body.includes('/v/'+m.version+'/game/release.js'));
      assert.equal(createHash('sha256').update(body).digest('hex'),entry.sha256);
      assert.match(res.headers.get('cache-control'),/immutable/);
      assert.equal((await fetch(origin+entry.url,{headers:{'If-None-Match':res.headers.get('etag')}})).status,304);
    }
    active=path.join(temp,'retired');
    process.env.SIEGE_WEB_VERSION=old.version;
    assert.equal((await(await fetch(origin+'/asset-manifest.json')).json()).version,old.version);
    assert.ok((await(await fetch(origin+'/client/main.js')).text()).includes('revision=0'));
    assert.ok((await(await fetch(origin)).text()).includes('/v/'+old.version+'/client/main.js'));
    process.env.SIEGE_WEB_VERSION='invalid';active=path.join(temp,'mismatch');
    assert.equal((await fetch(origin)).status,500);
  }finally{
    if(pin===undefined)delete process.env.SIEGE_WEB_VERSION;else process.env.SIEGE_WEB_VERSION=pin;
    if(server){server.closeAllConnections();await new Promise(r=>server.close(r));}
    if(archive===undefined)delete process.env.SIEGE_WEB_ARCHIVE;else process.env.SIEGE_WEB_ARCHIVE=archive;
    await rm(temp,{recursive:true,force:true});
  }
});
test('trusted publisher signature and per-file checks detect changed or unexpected release content',async()=>{
  const temp=await mkdtemp(path.join(tmpdir(),'ancient-signed-host-'));
  try{
    const root=path.join(temp,'host'),pub=path.join(temp,'publisher.pem');
    await mkdir(root);const body='export const ready=true;';
    const manifest=JSON.stringify({format:1,version:'test',build:'test',files:{'game.js':createHash('sha256').update(body).digest('hex')}});
    const {publicKey,privateKey}=generateKeyPairSync('ed25519');
    await writeFile(pub,publicKey.export({type:'spki',format:'pem'}));
    await writeFile(path.join(root,'game.js'),body);
    await writeFile(path.join(root,'release-manifest.json'),manifest);
    await writeFile(path.join(root,'release-manifest.sig'),sign(null,Buffer.from(manifest),privateKey));
    assert.equal((await verifyBundle(root,pub)).signed,true);
    await writeFile(path.join(root,'extra.js'),'');
    await assert.rejects(verifyBundle(root,pub),/file list/);
    await rm(path.join(root,'extra.js'));
    await writeFile(path.join(root,'game.js'),body+' ');
    await assert.rejects(verifyBundle(root,pub),/Checksum/);
    await writeFile(path.join(root,'release-manifest.json'),manifest+' ');
    await assert.rejects(verifyBundle(root,pub),/signature/);
  }finally{await rm(temp,{recursive:true,force:true});}
});
