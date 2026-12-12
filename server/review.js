import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { review } from './replay-reader.js';
export { review };
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  if(!process.argv[2])throw Error('Usage: node server/review.js path/to/match.ndjson');
  if(process.argv.includes('--poses')){
    const {preparePoses,readExactPose}=await import('./replay-poses.js');
    const file=resolve(process.argv[2]),manifest=await preparePoses(file);
    const option=name=>process.argv.includes(name)?process.argv[process.argv.indexOf(name)+1]:undefined;
    const tick=Number(option('--tick')??manifest.finalTick),seat=option('--seat');
    if(!Number.isInteger(tick)||tick<0||tick>manifest.finalTick)throw Error('Replay tick outside match');
    const state=await readExactPose(file,manifest,tick);
    const player=seat&&state.players.find(p=>p.id===seat||p.name===seat);
    if(seat&&!player)throw Error('Unknown replay seat');
    console.log(JSON.stringify({manifest,at:state.tick,time:state.time,...(player?{player}:{players:state.players})},null,2));
  }else console.log(JSON.stringify(await review(process.argv[2]),null,2));
}
