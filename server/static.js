import {createReadStream} from 'node:fs';
import {stat,readFile} from 'node:fs/promises';
import {publicFile,webManifest,archivedFile,digest} from './web-release.js';
import {brotliCompress,gzip,constants} from 'node:zlib';
import {promisify} from 'node:util';
import path from 'node:path';


const types={
  '.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json',
  '.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.ico':'image/x-icon','.woff2':'font/woff2','.ttf':'font/ttf',
  '.mp3':'audio/mpeg','.ogg':'audio/ogg','.wav':'audio/wav','.glb':'model/gltf-binary'
};
const compressBrotli=promisify(brotliCompress),compressGzip=promisify(gzip);
const cache=new Map();
const MAX_ASSET_BYTES=2*1024*1024, MAX_CACHE_BYTES=16*1024*1024;
let cachedBytes=0;
async function smallAsset(target,st) {
  const previous=cache.get(target);
  const stamp=[st.ino,st.size,st.mtimeMs,st.ctimeMs].join(':');
  if(previous?.stamp===stamp)return previous.pending;
  if(previous){cache.delete(target);cachedBytes-=previous.bytes;}
  while(cachedBytes+st.size*2>MAX_CACHE_BYTES && cache.size){
    const [key,value]=cache.entries().next().value;
    cache.delete(key);cachedBytes-=value.bytes;
  }
  const pending=readFile(target).then(body=>({body,hash:digest(body),versions:{}}));
  cache.set(target,{stamp,pending,bytes:st.size*2});cachedBytes+=st.size*2;
  return pending;
}
function acceptedEncoding(value){
  const entries=String(value||'').toLowerCase().split(',').map(s=>s.trim().split(';'));
  for(const name of ['br','gzip']){
    const item=entries.find(([k])=>k===name)||entries.find(([k])=>k==='*');
    if(item && !item.slice(1).some(q=>/^\s*q\s*=\s*0(?:\.0*)?\s*$/.test(q)))return name;
  }
  return null;
}
async function representation(asset,encoding){
  if(!encoding)return asset.body;
  asset.versions[encoding]??=encoding==='br'?
    compressBrotli(asset.body,{params:{[constants.BROTLI_PARAM_QUALITY]:4}}):compressGzip(asset.body);
  return asset.versions[encoding];
}
export async function serveGameFile(req,res,root,pathname){
  if(!['GET','HEAD'].includes(req.method))return res.writeHead(405).end();
  let name;
  try{name=decodeURIComponent(pathname).replace(/^\/+/, '')||'index.html';}catch{return res.writeHead(400).end();}
  try{
    let asset,st,ext,target;
    const pinned=/^v\/([a-f0-9]{20})\/(.+)$/.exec(name);
    if(pinned)name=pinned[2];
    if(!pinned && name==='asset-manifest.json'){
      const m=await webManifest(root);
      const body=Buffer.from(JSON.stringify(m));asset={body,hash:digest(body),versions:{}};
      st={size:body.length};ext='.json';
    }else{
      const local=name==='asset-manifest.json'?name:publicFile(name);
      if(!local || !types[ext=path.extname(local)])return res.writeHead(404).end();
      if(pinned)target=archivedFile(root,pinned[1],name);
      else if(process.env.SIEGE_WEB_VERSION){
        const {version}=await webManifest(root);target=archivedFile(root,version,name);
      }else if(['index.html','client/observer.html'].includes(name)){
        try{
          const {version}=await webManifest(root);target=archivedFile(root,version,name);
        }catch{
          // The boot shell can still display asset failure details and a retry action.
          target=path.join(root,local);
        }
      }else target=path.join(root,local);
      st=await stat(target);
      if(!st.isFile())return res.writeHead(404).end();
      if(st.size<=MAX_ASSET_BYTES)asset=await smallAsset(target,st);
    }
    const headers={'Content-Type':types[ext],'X-Content-Type-Options':'nosniff','Cache-Control':'no-cache','Vary':'Accept-Encoding'};
    if(asset){
      const revision=new URL(req.url,'http://local').searchParams.get('v');
      if(pinned || revision && revision===asset.hash)headers['Cache-Control']='public, max-age=31536000, immutable';
      const tag='W/"'+asset.hash+'"';headers.ETag=tag;
      if(req.headers['if-none-match']?.split(',').map(v=>v.trim()).some(v=>v===tag||v==='*'))return res.writeHead(304,headers).end();
      const encoding=st.size>=512 && ['.html','.css','.js','.json','.svg','.ttf'].includes(ext)?acceptedEncoding(req.headers['accept-encoding']):null;
      const data=await representation(asset,encoding);
      if(encoding)headers['Content-Encoding']=encoding;
      headers['Content-Length']=data.length;
      return res.writeHead(200,headers).end(req.method==='HEAD'?undefined:data);
    }
    if(pinned){
      headers['Cache-Control']='public, max-age=31536000, immutable';
      const tag='W/"'+digest(pinned[1]+'/'+name)+'"';
      headers.ETag=tag;
      if(req.headers['if-none-match']?.split(',').map(v=>v.trim()).some(v=>v===tag||v==='*'))return res.writeHead(304,headers).end();
    }
    headers['Content-Length']=st.size;res.writeHead(200,headers);
    if(req.method==='HEAD')res.end();
    else createReadStream(target).on('error',()=>res.destroy()).pipe(res);
  }catch(error){res.writeHead(error.code==='ENOENT' || error.code==='ENOTDIR'?404:500).end();}
}
