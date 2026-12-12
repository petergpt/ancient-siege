// The opener survives control neutralization when the board releases pointer lock.
export function createScoreboardHold({canPlay,boardOpen,locked,open,close,requestCapture,abandonCapture,pause,blocked}) {
  let hold=null,followingClick=null;
  function cancel() {
    const previous=hold;hold=null;return !!previous;
  }
  function restore(){
    const entry=hold;
    if(!entry?.released||entry.restoring)return;
    if(!boardOpen()){cancel();return;}
    if(!canPlay()){cancel();pause();return;}
    if(entry.mode==='drag'){cancel();close();return;}
    // A very short tap can finish before the browser delivers its exit event.
    if(locked())return;
    entry.restoring=true;
    requestCapture().then(ok=>{
      if(hold!==entry){if(ok)abandonCapture();return;}
      cancel();
      if(!boardOpen()||!canPlay()){if(ok)abandonCapture();if(boardOpen())pause();return;}
      if(ok)close();else blocked();
    });
  }
  return {
    press(code,trusted,mode){
      if(!trusted||!mode||hold||!canPlay())return false;
      hold={code,mode,released:false,restoring:false};open();return true;
    },
    release(code,trusted){
      if(!hold||hold.code!==code||hold.released)return false;
      if(code.startsWith('Mouse'))followingClick=Number(code.slice(5));
      if(!trusted){cancel();if(boardOpen())pause();return true;}
      hold.released=true;restore();return true;
    },
    pointerChanged:restore,
    cancel,
    mouseDown(){followingClick=null;},
    consumeClick(button){
      if(button!==followingClick)return false;
      followingClick=null;return true;
    },
  };
}
