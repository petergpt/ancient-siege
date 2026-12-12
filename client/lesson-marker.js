// Private exercises expose a waypoint. Project that point with the actual
// rendered camera. Never infer a target from an enemy's live position.
import {heightAt,TOUR_ROUTES} from '../game/map.js'

const gap=(p,q)=>Math.hypot(q.x-p.x,q.z-p.z)
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n))

export function tourLeg(state,me){
  const lesson=state.lesson
  if(state.mode!=='tour'||!lesson?.goal)return []
  const route=TOUR_ROUTES?.[me.team]?.[lesson.step-1]
  const index=route?.findIndex(p=>gap(p,lesson.goal)<.05)??-1
  // A recovery turn can be inserted by the simulation. Only advertise the
  // known approach until the player rejoins the surveyed route.
  return index<0?[lesson.goal]:route.slice(index)
}

export function lessonPoint(state,me){
  const lesson=state.lesson,goal=lesson?.goal
  if(!goal||state.phase!=='live'||state.result||me.hp<=0)return
  if(state.mode==='tour')return goal
  if(state.mode!=='training')return
  if(lesson.title==='Clear the mid wave')return friendlyTower(state,me)
  if(lesson.title==='Finish Roshan')return goal
  if(lesson.step===1||lesson.step===2||lesson.title==='Call the rotation')return goal
  if(lesson.step===3&&gap(me,goal)>2.2)return goal
  if((lesson.step===4||lesson.step===5)&&gap(me,goal)>1.5)return goal
}

const friendlyTower=(state,me)=>state.structures.find(b=>b.team===me.team&&b.lane==='mid'&&b.tier===1)

export function placeMarker(projected,turn,width,height,overhead,aim,secondary,touch=false){
  // The two outer strips belong to the stick and the firing thumb.
  const margin=touch?Math.min(width*.24,clamp(height*.38,140,196)):Math.min(48,width*.09)
  let x=(1+projected.x)*width*.5,y=(1-projected.y)*height*.5,edge=''
  if(!overhead&&(projected.z>1||projected.z< -1||Math.cos(turn)<0)){
    x=Math.sin(turn)<0?0:width
  }
  if(x<margin||x>width-margin){
    edge=x<margin?'left':'right'
    x=edge==='left'?margin:width-margin
    y=height*.5+(secondary?31:-12)
  }else{
    // Keep the mark away from the reticle and the target's health bar.
    y=clamp(y-(aim?38:16),height*.30,height*.72)
    if(Math.abs(x-width/2)<34&&Math.abs(y-height/2)<37)y=height/2+(aim?-39:39)
    if(overhead&&(projected.y>1||projected.y< -1))edge=projected.y>1?'up':'down'
  }
  return {x:Math.round(x),y:Math.round(y),edge}
}

export function createLessonMarkers(){
  let primary,secondary
  function hide(){
    if(primary&&!primary.hidden)primary.hidden=true
    if(secondary&&!secondary.hidden)secondary.hidden=true
  }
  function show(el,point,pose,camera,vec,width,height,overhead,aim,blue){
    const turn=Math.atan2(point.x-pose.x,pose.z-point.z)-pose.yaw
    vec.set(point.x,heightAt(point.x,point.z)+(aim?2.18:.24),point.z).project(camera)
    const touch=document.documentElement.hasAttribute('data-touch-play')
    const {x,y,edge}=placeMarker(vec,turn,width,height,overhead,aim,blue,touch)
    const shift='translate3d('+x+'px,'+y+'px,0)'
    if(el.style.transform!==shift)el.style.transform=shift
    if(el.dataset.edge!==edge)el.dataset.edge=edge
    if(el.hidden)el.hidden=false
  }
  function update(state,me,pose,camera,vec,width,height,overhead){
    const goal=lessonPoint(state,me)
    if(!goal||pose.recordedPlayback||pose.seatId!==me.id){hide();return}
    if(!primary?.isConnected){
      primary=document.getElementById('lesson-point')
      secondary=document.getElementById('lesson-defence')
    }
    if(!primary||!secondary)return
    const defence=state.lesson.title==='Clear the mid wave'
    const aim=state.mode==='training'&&(state.lesson.step===2||defence||state.lesson.title==='Finish Roshan')
    if(defence){
      if(!primary.hidden)primary.hidden=true
      show(secondary,goal,pose,camera,vec,width,height,overhead,true,true)
      return
    }
    show(primary,goal,pose,camera,vec,width,height,overhead,aim,false)
    const choosing=state.lesson.title==='Call the rotation'
    const tower=choosing&&friendlyTower(state,me)
    if(tower)show(secondary,tower,pose,camera,vec,width,height,overhead,false,true)
    else if(!secondary.hidden)secondary.hidden=true
    return !aim&&!choosing?goal:null
  }
  return {update,hide}
}
