import test from 'node:test';
import assert from 'node:assert/strict';
import {createAudio} from '../client/audio.js';

test('one heard Horn onset survives a new renderer, with fresh attempts, matches and seats kept independent',()=>{
  const previousWindow=globalThis.window,stored=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage');
  const table=new Map(),heard=[];
  globalThis.window=new EventTarget();window.addEventListener('siege:caption',e=>heard.push(e.detail));
  Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:k=>table.get(k)??null,setItem:(k,v)=>table.set(k,v)}});
  try{
    const replay=(match,id,seat='p8')=>{
      const audio=createAudio();audio.set({volume:0,captions:true});const me={id:seat};
      audio.event({type:'horn_windup',id,occluded:true,covered:true,x:7,y:0,z:-7},me,undefined,match);
      audio.dispose();
    };
    replay('match-a',33);replay('match-a',33);assert.equal(heard.length,1);
    replay('match-a',38);replay('match-b',38);replay('match-b',38,'p5');assert.equal(heard.length,4);
    assert(heard.every(c=>c.direction==='right'&&c.intensity>0&&c.intensity<.5));
  }finally{
    if(previousWindow===undefined)delete globalThis.window;else globalThis.window=previousWindow;
    if(stored)Object.defineProperty(globalThis,'sessionStorage',stored);else delete globalThis.sessionStorage;
  }
});
