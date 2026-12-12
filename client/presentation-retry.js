// An established credential that cannot be read back would be lost by navigation.
export function needsInPageRetry(seat,readStored){
  if(!seat?.token||!seat.room)return false;
  if(seat.savedInTab===false)return true;
  const saved=readStored();
  return saved?.token!==seat.token||saved?.room!==seat.room;
}

// Invalidate an unfinished draw if the transport drops, a new fault arrives, or the seat leaves.
export function createPresentationRetry(){
  let issue=null,attempt=null;
  return {
    get issue(){return issue;},
    get pending(){return attempt!==null;},
    failed(stage,reason){issue={stage,reason};attempt=null;},
    interrupt(){attempt=null;},
    clear(){attempt=null;issue=null;},
    async run(prepare,paint){
      if(!issue||attempt)return false;
      const id=attempt={};
      try{
        await prepare();
        if(attempt!==id)return false;
        if(!paint())throw Error('The renderer did not present a new battlefield frame.');
        if(attempt!==id)return false;
        issue=null;return true;
      }catch(error){
        if(attempt!==id)return false;
        throw error;
      }finally{if(attempt===id)attempt=null;}
    },
  };
}
