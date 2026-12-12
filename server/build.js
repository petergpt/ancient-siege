import {createHash} from 'node:crypto';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {readFileSync,readdirSync,mkdirSync,mkdtempSync,existsSync,writeFileSync,renameSync,rmSync} from 'node:fs';

const project=dirname(dirname(fileURLToPath(import.meta.url)));
function sources(directory){
  const names=readdirSync(join(directory,'game')).filter(f=>/^[a-z0-9_-]+\.js$/.test(f)).map(f=>'game/'+f);
  names.push('server/protocol.js');
  return names.sort().map(name=>[name,readFileSync(join(directory,name))]);
}
function digest(files){
  const hash=createHash('sha256');
  for(const [name,bytes] of files)hash.update(name).update('\0').update(bytes).update('\0');
  return hash.digest('hex').slice(0,16);
}
export function buildIdForDirectory(directory){return digest(sources(directory));}
const loaded=sources(project);
export const BUILD=digest(loaded);

// Immutable executable rules for local replay review. Only server-authored sources enter the archive.
export function archiveBuild(directory){
  const base=join(directory,'builds'),dest=join(base,BUILD);
  if(existsSync(dest))return;
  mkdirSync(base,{recursive:true,mode:0o700});
  const stage=mkdtempSync(join(base,'.pending-'));
  try{
    for(const [name,bytes] of loaded){
      const file=join(stage,name);mkdirSync(dirname(file),{recursive:true,mode:0o700});
      writeFileSync(file,bytes,{mode:0o600});
    }
    writeFileSync(join(stage,'package.json'),'{"type":"module"}\n',{mode:0o600});
    try{renameSync(stage,dest);}catch(e){if(!['EEXIST','ENOTEMPTY'].includes(e.code))throw e;}
  }finally{if(existsSync(stage))rmSync(stage,{recursive:true,force:true});}
}
export async function replayRuntime(id,recording){
  if(!/^[a-f0-9]{16}$/.test(id))throw Error('Invalid pinned build ID');
  const archive=resolve(dirname(recording),'builds',id);
  const base=existsSync(archive)?archive:id===BUILD?project:null;
  if(!base||digest(sources(base))!==id)throw Error('Verified archive required for build '+id);
  const core=await import(pathToFileURL(join(base,'game/core.js')).href);
  const protocol=await import(pathToFileURL(join(base,'server/protocol.js')).href);
  const map=await import(pathToFileURL(join(base,'game/map.js')).href);
  return {...core,...protocol,map};
}
