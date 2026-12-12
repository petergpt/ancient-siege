// A complete page and its imports share one immutable asset prefix. Retain each public
// revision beside the replay directory so a pre-update tab can fetch a late import.
import {createHash} from 'node:crypto';
import {readFile,readdir,mkdir,mkdtemp,rename,rm,writeFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {BUILD} from './build.js';
export const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const vendor=new Map([
  ['vendor/three.module.js','node_modules/three/build/three.module.min.js'],
  ['vendor/three.core.js','node_modules/three/build/three.core.min.js'],
  ['vendor/three.core.min.js','node_modules/three/build/three.core.min.js']
]);
export function publicFile(name){
  if(vendor.has(name))return vendor.get(name);
  if(['index.html','style.css','favicon.ico'].includes(name))return name;
  const safe=/^(?:client|game|assets)\/[a-zA-Z0-9_\-./]+$/.test(name);
  return safe && name.split('/').every(p=>p && !p.startsWith('.'))?name:null;
}
function references(url,text){
  const refs=[];
  if(url.endsWith('.html')){
    for(const m of text.matchAll(/(?:src|href)=["'](\/[^"']+)["']/g))refs.push(m[1]);
  }else if(url.endsWith('.css')){
    for(const m of text.matchAll(/url\(["']?([^)"']+)["']?\)/g))refs.push(m[1]);
  }else if(url.endsWith('.js')){
    for(const m of text.matchAll(/(?:from\s*|import\s*\(?\s*)["']([^"']+)["']/g)){
      if(m[1]==='three')refs.push('/vendor/three.module.js');
      else if(m[1].startsWith('.') || m[1].startsWith('/'))refs.push(m[1]);
    }
    for(const m of text.matchAll(/new\s+URL\(\s*["'](\.\.?\/[^'"\s]+)["']\s*,\s*import\.meta\.url\s*\)/g))refs.push(m[1]);
  }
  return refs.map(p=>new URL(p,'http://local'+url).pathname);
}
const archiveFor=root=>process.env.SIEGE_WEB_ARCHIVE || path.join(
  path.dirname(process.env.SIEGE_DATA_DIR||path.join(root,'var','replays')),'web-builds');
export function archivedFile(root,version,name){
  return path.join(archiveFor(root),version,name);
}
const cache=new Map();
export function webManifest(root){
  if(!cache.has(root)){
    const version=process.env.SIEGE_WEB_VERSION;
    const load=async()=>{
      if(!version)return freeze(root);
      if(!/^[a-f0-9]{20}$/.test(version))throw Error('Invalid pinned web version');
      const manifest=JSON.parse(await readFile(archivedFile(root,version,'asset-manifest.json'),'utf8'));
      if(manifest.version!==version || manifest.build!==BUILD)throw Error('Archived client differs from the authoritative rules');
      return manifest;
    };
    cache.set(root,load().catch(err=>{cache.delete(root);throw err;}));
  }
  return cache.get(root);
}
async function freeze(root){
  const raw=new Map(),mandatory=new Set();
  const onDemand=new Set(['/assets/siege-radio.mp3','/assets/siege-radio-es.mp3','/client/debrief.js','/client/support.js','/client/replay-player.js','/client/replay-scene.js']);
  async function collect(url,required){
    required=required && !url.startsWith('/assets/materials/') && !url.startsWith('/assets/rampart/') && !onDemand.has(url);
    const upgrade=required&&!mandatory.has(url);
    if(required)mandatory.add(url);
    if(raw.has(url)){
      // A module first reached from an optional entry may also be critical to play.
      if(upgrade && /\.(?:html|js|css)$/.test(url))
        for(const dep of references(url,raw.get(url).toString()))await collect(dep,true);
      return;
    }
    const name=publicFile(url.slice(1));
    if(!name)throw Error('Unknown web asset '+url);
    const body=url==='/game/release.js'?Buffer.from('export const BUILD='+JSON.stringify(BUILD)+';\n'):await readFile(path.join(root,name));
    raw.set(url,body);
    if(/\.(?:html|js|css)$/.test(url))for(const dep of references(url,body.toString()))await collect(dep,required);
  }
  await collect('/index.html',true);
  // Entry can be loaded on demand by the capability / retry shell.
  await collect('/client/main.js',true);
  await collect('/game/release.js',true);
  await collect('/client/observer.html',false);
  // TextureLoader, Web Audio and model loaders may construct URLs at runtime.
  // Archive public media irrespective of how its URL is spelled in the source.
  async function collectMedia(dir){
    let entries;
    try{entries=await readdir(path.join(root,dir),{withFileTypes:true});}
    catch(error){if(error.code==='ENOENT' && dir==='assets')return;throw error;}
    for(const entry of entries){
      if(entry.name.startsWith('.'))continue;
      const file=dir+'/'+entry.name;
      if(entry.isDirectory())await collectMedia(file);
      else if(entry.isFile() && /\.(?:svg|png|jpg|webp|ico|woff2|ttf|mp3|ogg|wav|glb)$/i.test(file))await collect('/'+file,false);
    }
  }
  await collectMedia('assets');
  const urls=[...raw.keys()].sort();
  const version=digest(JSON.stringify({format:2,files:urls.map(url=>[url,digest(raw.get(url)),mandatory.has(url)])})).slice(0,20);
  const prefix='/v/'+version,assets=[],optionalAssets=[];
  const base=archiveFor(root);await mkdir(base,{recursive:true});
  const dir=path.join(base,version);
  try{await stat(dir);return JSON.parse(await readFile(path.join(dir,'asset-manifest.json')));}
  catch(err){if(err.code!=='ENOENT')throw err;}
  const stage=await mkdtemp(path.join(base,'.pending-'));
  try {
    for(const url of urls){
      let data=raw.get(url);
      if(/\.(?:html|js|css)$/.test(url)){
        const txt=data.toString().replace(/(["`'(])\/(assets|client|game|vendor)\//g,(_,left,folder)=>left+prefix+'/'+folder+'/')
          .replace(/(["'])\/asset-manifest\.json\1/g,(_,q)=>q+prefix+'/asset-manifest.json'+q);
        data=Buffer.from(txt);
      }
      const dest=path.join(stage,url.slice(1));await mkdir(path.dirname(dest),{recursive:true});await writeFile(dest,data);
      const entry={url:prefix+url,bytes:data.length,sha256:digest(data)};
      (mandatory.has(url)?assets:optionalAssets).push(entry);
    }
    const manifest={version,build:BUILD,assets,optionalAssets};
    await writeFile(path.join(stage,'asset-manifest.json'),JSON.stringify(manifest));
    try{await rename(stage,dir);}catch(error){if(!['EEXIST','ENOTEMPTY'].includes(error.code))throw error;}
    return manifest;
  }finally{await rm(stage,{recursive:true,force:true});}
}

// Old pose tracks select the presentation archived with their authority build.
export async function visualVersionFor(root,build,preferred){
  const archive=archiveFor(root);
  if(typeof preferred==='string'&&/^[a-f0-9]{20}$/.test(preferred)){
    try{
      const original=JSON.parse(await readFile(path.join(archive,preferred,'asset-manifest.json'),'utf8'));
      if(original.version===preferred&&original.build===build)return preferred;
    }catch(e){if(e.code!=='ENOENT')throw e;}
  }
  const current=await webManifest(root);
  if(current.build===build)return current.version;
  for(const version of (await readdir(archive)).sort().reverse()){
    if(!/^[a-f0-9]{20}$/.test(version))continue;
    try{
      const m=JSON.parse(await readFile(path.join(archive,version,'asset-manifest.json'),'utf8'));
      if(m.version===version&&m.build===build)return version;
    }catch(e){if(e.code!=='ENOENT')throw e;}
  }
  return null;
}
