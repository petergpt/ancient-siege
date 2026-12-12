import {parseArgs} from 'node:util';
import {setTimeout as wait} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {inspectOperations,thresholds} from '../server/operations-review.js';

const {values}=parseArgs({options:{data:{type:'string',multiple:true},limit:{type:'string',multiple:true},baseline:{type:'string',multiple:true},follow:{type:'boolean'},once:{type:'boolean'},interval:{type:'string'},help:{type:'boolean'}}});
if(values.help){
  console.log('Usage: npm run monitor -- [--data DIR ...] [--once | --follow] [--interval SECONDS] [--limit NAME=VALUE ...] [--baseline REGION=DROPS_PER_100_SEAT_MINUTES ...]');
  console.log('Default limits',JSON.stringify(thresholds,null,2));process.exit(0);
}
function assignments(items=[]){
  return Object.fromEntries(items.map(item=>{
    const split=item.lastIndexOf('=');const value=item.slice(split+1).trim();
    if(split<=0 || !value || !Number.isFinite(Number(value)))throw Error('Expected NAME=NUMBER');
    return [item.slice(0,split),Number(value)];
  }));
}
try{
  if(values.once && values.follow)throw Error('Choose --once or --follow.');
  const interval=Number(values.interval??15);if(!Number.isFinite(interval)||interval<1||interval>300)throw Error('Polling interval must be 1–300 seconds.');
  const dirs=values.data||[process.env.SIEGE_DATA_DIR||fileURLToPath(new URL('../var/replays',import.meta.url))];
  const options={limits:assignments(values.limit),baselines:assignments(values.baseline)};
  let first=true;
  do{
    const report=await inspectOperations(dirs,options);
    if(first || !values.follow || report.changes.length)console.log(JSON.stringify(report));
    first=false;
    if(!values.follow){process.exitCode=report.alerts.length?2:0;break;}
    await wait(interval*1000);
  }while(true);
}catch(error){console.error('Operations monitor:',error.message);process.exitCode=1;}
