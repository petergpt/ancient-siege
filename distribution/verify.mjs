// Run from any directory with a trusted Node executable. For signature verification use
// an independently obtained copy of this script and the distributor's public key.
import {createHash,createPublicKey,verify as verifySignature} from 'node:crypto';
import {readdir,readFile} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

export async function hashFile(file){
  const hash=createHash('sha256');
  for await(const chunk of createReadStream(file))hash.update(chunk);
  return hash.digest('hex');
}
export async function contents(root,prefix=''){
  const files=[];
  for(const e of await readdir(join(root,prefix),{withFileTypes:true})){
    const path=prefix?prefix+'/'+e.name:e.name;
    if(!prefix && ['var','release-manifest.json','release-manifest.sig'].includes(e.name))continue;
    if(e.isDirectory())files.push(...await contents(root,path));
    else if(e.isFile())files.push(path);
    else throw Error('Unexpected file type at '+path);
  }
  return files.sort();
}
export async function verifyBundle(root,publicKey){
  const data=await readFile(join(root,'release-manifest.json'));
  if(publicKey){
    const key=createPublicKey(await readFile(publicKey));
    if(key.asymmetricKeyType!=='ed25519')throw Error('Expected an Ed25519 public key');
    const signature=await readFile(join(root,'release-manifest.sig'));
    if(!verifySignature(null,data,key,signature))throw Error('Publisher signature mismatch');
  }
  const manifest=JSON.parse(data);
  if(manifest.format!==1 || !manifest.files || typeof manifest.files!=='object')throw Error('Unsupported manifest');
  const actual=await contents(root),expected=Object.keys(manifest.files).sort();
  if(actual.length!==expected.length || actual.some((k,i)=>k!==expected[i]))throw Error('Bundle file list differs from release manifest');
  for(const key of actual)if(await hashFile(join(root,key))!==manifest.files[key])throw Error('Checksum mismatch at '+key);
  return {files:actual.length,version:manifest.version,build:manifest.build,signed:!!publicKey};
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const here=dirname(fileURLToPath(import.meta.url));
  const root=resolve(process.argv[2]||join(here,'..'));
  const verified=await verifyBundle(root,process.argv[3]||process.env.SIEGE_TRUSTED_KEY);
  console.log('Verified '+verified.files+' files for '+verified.build+
    (verified.signed?' with the supplied trusted publisher key.':'. Local checksums verified. Publisher authentication requires a trusted public key.'));
}
