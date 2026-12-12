export const teams=['Radiant','Dire'];
export const sideOf=seat=>Number(seat.slice(1))<5?0:1;
export const seats=Array.from({length:10},(_,i)=>'p'+i);
export function blank(facts,slot=1){
 return {schema:facts.schema==='m3-match-facts-1'?'m3-session-1':'m3-session-2',kind:'human',slot,facts,roster:seats.map(seat=>({seat,code:'',human:false,lane:'',released:false,offered:false,reply:'missing',nextMatch:''})),
  contests:teams.map(()=>({verdict:'unreviewed',tick:null,seat:'',lane:'',objective:'',footage:'',action:''})),
  accounts:[],moments:facts.variant==='ancient-assault'?[]:teams.map((_,side)=>({seat:'p'+(side*5),status:'unreviewed',cueTick:null,footage:'',recordedCue:'unknown',route:'unknown',routeMethod:'',routeEvidence:'',deadlineTick:null,neededSeconds:null,comprehension:'uncoded',intent:'unknown'}))};
}
const filled=value=>typeof value==='string'&&value.trim().length>0;
const isTick=v=>Number.isInteger(v)&&v>=0;
export function studyRulesError(f){
 if(f?.schema==='m3-match-facts-1')return 'Legacy facts lack verified rules. Re-export the original ledger and load the new facts with this worksheet open.';
 if(f?.schema!=='m3-match-facts-2')return 'Unknown match facts format.';
 if(!['private','unranked'].includes(f.mode))return 'Only private or unranked matches qualify.';
 if(f.roster!=='5v5'||!Array.isArray(f.recordedSeats)||f.recordedSeats.some(id=>!seats.includes(id)))return 'Only a 5v5 roster qualifies.';
 if(!['regular','ancient-assault'].includes(f.variant))return 'Only Classic siege and Ancient assault qualify.';
 const endings=f.variant==='regular'?['detonation','double detonation']:['Ancient destroyed','Both Ancients destroyed'];
 const {reason,winner,tick}=f.terminal??{};
 if(!isTick(tick)||f.resultEventAgrees!==true||!(reason===endings[0]?[0,1].includes(winner):
    (reason===endings[1]||reason==='time limit')&&winner===null))return 'The final result does not match the selected rules.';
 return null;
}
export function upgradeLegacy(s,f){
 if(s.facts?.schema!=='m3-match-facts-1'||f?.schema!=='m3-match-facts-2'||
    !/^[a-f0-9]{64}$/.test(f.ledgerSha256)||!['ledgerSha256','build','web','matchId'].every(k=>filled(f[k])&&f[k]===s.facts[k]))
  throw Error('To keep your answers, select a new facts export from the identical match ledger.');
 return {...s,schema:'m3-session-2',facts:f};
}
export function completeness(s){
 const f=s.facts||{},r=Array.isArray(s.roster)?s.roster:[],ids=r.map(x=>x.code);
 if(!Number.isInteger(s.slot)||s.slot<1||s.slot>12)return 'session slot must be 1–12';
 const rulesError=studyRulesError(f);if(rulesError)return rulesError;
 if(!/^[a-f0-9]{64}$/.test(f.ledgerSha256)||!filled(f.matchId)||!filled(f.build)||!filled(f.web))return 'missing ledger identity';
 if(r.length!==10||new Set(ids).size!==10||f.recordedSeats.length!==10||!seats.every(id=>f.recordedSeats.includes(id)&&r.some(x=>x.seat===id&&x.human===true&&/^[A-Z0-9-]{3,16}$/.test(x.code)&&['top','mid','bottom'].includes(x.lane))))return 'ten distinct human seats, participant codes and lanes required';
 return null;
}
export function contest(s,side){
 const v=s.contests?.[side]||{},f=s.facts;
 if(v.verdict==='absent'&&filled(v.footage))return 'absent';
 if(v.verdict!=='observed'||!isTick(v.tick)||v.tick>f.terminal.tick||!seats.includes(v.seat)||sideOf(v.seat)!==side||!['top','mid','bottom'].includes(v.lane)||![v.footage,v.action,v.objective].every(filled))return 'unreviewed';
 return 'observed';
}
export function cueReview(s,m){
 if(s.facts.variant!=='regular')return null;
 if(m.status==='no-opportunity')return {exposure:filled(m.footage)?'no-opportunity':'unverified',route:'unassessed',comprehension:'unassessed',decision:'unassessed'};
 const f=s.facts,side=seats.includes(m.seat)?sideOf(m.seat):-1;
 const anchor=f.moments.find(e=>e.tick===m.cueTick&&e.type==='structure_destroyed'&&e.tier===4&&e.defender===side);
 const alreadyPlanted=f.moments.some(e=>e.type==='plant_start'&&e.team===1-side&&e.tick<=m.cueTick);
 if(m.status!=='reviewed'||!anchor||alreadyPlanted||!filled(m.footage))return {exposure:'unverified',route:'unassessed',comprehension:'unassessed',decision:'unassessed'};
 const exposure=m.recordedCue==='visible-or-audible'?'verified':m.recordedCue==='absent'?'absent':'unclear';
 const reply=s.accounts.find(a=>a.seat===m.seat&&a.cueTick===m.cueTick&&a.matchId===f.matchId&&a.web===f.web&&a.code===s.roster.find(r=>r.seat===m.seat)?.code);
 const independent=reply?.review==='unaided'&&reply?.response==='answered'&&filled(reply.changed);
 const comprehension=independent&&exposure==='verified'&&['correct','partial','missed'].includes(m.comprehension)?m.comprehension:reply?.response==='declined'?'declined':reply?.review==='prompted'?'prompted':'unknown';
 const plant=f.moments.find(e=>e.type==='plant_start'&&e.team===1-side&&e.tick>m.cueTick);
 let route='unknown';
 if(filled(m.routeMethod)&&filled(m.routeEvidence)){
  if(m.route==='unavailable')route='unavailable';
  if(m.route==='timed'&&plant&&m.deadlineTick===plant.tick&&Number.isFinite(m.neededSeconds)&&m.neededSeconds>=0)route=m.neededSeconds<=(plant.tick-m.cueTick)*f.step?'feasible':'too-late';
 }
 let decision='unknown';
 if(independent&&filled(reply.choice)&&filled(reply.why)){
  if(m.intent==='concede'&&comprehension==='correct')decision=route==='feasible'?'deliberate-concession-with-feasible-return':'stated-concession-'+route;
  if(m.intent==='return')decision='stated-return';
  if(m.intent==='other')decision='stated-other';
 }
 return {exposure,route,comprehension,decision};
}
function tally(rows,key){return rows.reduce((a,r)=>(a[r[key]]=(a[r[key]]||0)+1,a),{});}
export function score(sessions,kind='human'){
 const cohorts=new Map(),ignored=[],invalid=[],matches=new Map();
 for(const s of sessions){
  if(!['m3-session-1','m3-session-2'].includes(s?.schema)||s.kind!==kind){ignored.push(s?.slot??null);continue;}
  const f=s.facts??{},error=studyRulesError(f);
  if(error){invalid.push({release:f.build+'/'+f.web,variant:f.variant??null,roster:f.roster??null,slot:s.slot,error});continue;}
  const key=JSON.stringify([f.build,f.web,f.variant,f.roster]);
  // Identical match IDs on the same release cannot enter two variants.
  const match=JSON.stringify([f.build,f.web,f.matchId]);
  matches.set(match,(matches.get(match)||0)+1);
  if(!cohorts.has(key))cohorts.set(key,[]);cohorts.get(key).push(s);
 }
 const reports=[];
 for(const all of cohorts.values()){
  const {build,web,variant,roster}=all[0].facts,release=build+'/'+web,classic=variant==='regular';
  const slots=new Map();
  for(const s of all)slots.set(s.slot,(slots.get(s.slot)||0)+1);
  const sessionRows=[],participants=new Map(),cueRows=[],laneCoverage=[new Set(),new Set()];
  for(const s of [...all].sort((a,b)=>a.slot-b.slot)){
   const error=slots.get(s.slot)>1||matches.get(JSON.stringify([build,web,s.facts.matchId]))>1?'duplicate slot or match':completeness(s);
   if(error){invalid.push({release,variant,roster,slot:s.slot,error});continue;}
   const perSide=teams.map((_,side)=>contest(s,side)),both=perSide.every(v=>v==='observed')?'yes':perSide.includes('absent')?'no':'unknown';
   sessionRows.push({slot:s.slot,matchId:s.facts.matchId,mode:s.facts.mode,perSide,both});
   for(const r of s.roster){
    laneCoverage[sideOf(r.seat)].add(r.lane);
    const p=participants.get(r.code)||{response:'not-offered',locked:false,earlyYes:false,joined:false};
    if(r.offered&&!r.released&&r.reply==='yes')p.earlyYes=true;
    if(!p.locked&&r.offered&&r.released){
     p.response=['yes','no','declined'].includes(r.reply)?r.reply:'missing';p.locked=true;
     p.joined=p.response==='yes'&&filled(r.nextMatch)&&r.nextMatch!==s.facts.matchId;
    }
    participants.set(r.code,p);
   }
   if(classic)for(const m of s.moments)cueRows.push({slot:s.slot,seat:m.seat,...cueReview(s,m)});
  }
  const total=sessionRows.length,wave=tally(sessionRows,'both'),people=[...participants.values()],invitations=tally(people,'response'),yes=invitations.yes||0,no=invitations.no||0;
  const cover=laneCoverage.every(set=>set.size===3);
  reports.push({release,variant,roster,completed:total,planned:12,openingLanes:laneCoverage.map(s=>[...s].sort()),sessions:sessionRows,
   wave:{both:wave.yes||0,oneOrNeither:wave.no||0,unreviewed:wave.unknown||0,unfilled:12-total,required:9,criterionMet:total===12&&cover&&(wave.yes||0)>=9},
   optIn:{participants:people.length,yes,no,declined:invitations.declined||0,missing:invitations.missing||0,notOffered:invitations['not-offered']||0,earlyYes:people.filter(p=>p.earlyYes).length,reportedNextMatchReference:people.filter(p=>p.joined).length,yesOverAll:people.length?yes/people.length:null,yesOverAnswered:yes+no?yes/(yes+no):null,upperIfAllUnknownYes:people.length?(people.length-no)/people.length:null,criterionMet:total===12&&people.length>0&&yes/people.length>=.7},
   prePlant:classic?{applicable:true,plannedReviews:cueRows.length,exposure:tally(cueRows,'exposure'),comprehension:tally(cueRows,'comprehension'),route:tally(cueRows,'route'),decision:tally(cueRows,'decision'),rows:cueRows}:{applicable:false,reason:'Ancient assault has no planting phase.'}});
 }
 return {schema:'m3-study-score-2',kind,ignoredOtherKinds:ignored.length,invalid,cohorts:reports};
}
