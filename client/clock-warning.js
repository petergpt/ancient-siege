// These are the three public clock_warning events, in seconds since the opening horn.
const stages=[
  {start:1920,title:'Siege surge',detail:'Siege creeps have priority on every wave.',voice:'Siege surge. Siege creeps have priority on every wave.'},
  {start:2280,title:'Closing siege',detail:'Regular creeps deal 50% more structure damage.',voice:'Closing siege. Regular creeps deal fifty percent more structure damage.'},
  {start:2340,title:'Final minute',detail:'Begin the last plant by 39:21. Match ends at 40:00.',voice:'Final minute. Start the last plant by thirty-nine twenty-one.'}
];
const locked={start:2361,title:'Plant window closed',detail:'Armed charges can still detonate. Both Ancients standing at 40:00 means a draw.'};
const assaultEnd={start:2340,title:'Final minute',detail:'Destroy the enemy Ancient before 40:00 or draw.',voice:'Final minute.'};
const assaultEndEs={...assaultEnd,title:'Último minuto',detail:'Destruye el Ancestro rival antes del 40:00 para evitar el empate.'};
export function matchClockRule(state,language='en'){
  if(state.phase!=='live'||['training','range','tour'].includes(state.mode))return null;
  if(state.variant==='ancient-assault' && state.time>=assaultEnd.start)return language==='es'?assaultEndEs:assaultEnd;
  if(state.time>locked.start)return locked;
  return stages.findLast(stage=>state.time>=stage.start)??null;
}
// The first state after every welcome sets a fresh baseline. Old history and retried
// snapshots describe the current rules without replaying any warning across a reconnect.
export function createClockSignals(play){
  let previous=-Infinity;
  return (state,initial)=>{
    if(initial||state.time<previous||!matchClockRule(state)){
      previous=state.time;return;
    }
    const event=state.events?.findLast(e=>e.type==='clock_warning'&&e.seconds>previous&&e.seconds<=state.time);
    previous=state.time;
    const stage=event&&stages.find(stage=>stage.start===event.seconds);
    if(stage)play(state.variant==='ancient-assault' && stage.start===assaultEnd.start ? assaultEnd : stage);
  };
}
