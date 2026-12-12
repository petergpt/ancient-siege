import {LIMIT} from '../game/map.js'

// Preview the exact public post the server would choose for this button.
// Never extrapolate a route through terrain or infer an unseen player's position.
const posts=new WeakMap(), previews=new WeakMap()
const write=(node,text)=>{if(node.textContent!==text)node.textContent=text}

export function previewPoint(post) {
  if(!Number.isFinite(post?.x)||!Number.isFinite(post?.z))return null
  const axis=value=>(.5+.93*value/(2*LIMIT))*100+'%'
  return {left:axis(post.x),top:axis(post.z)}
}

export function markPost(button,post,description){
  posts.set(button,{point:previewPoint(post),description})
}

export function bindPreview(canvas,controls){
  const board=canvas.closest?.('.tactical-board')
  const ring=board?.querySelector('#map-post-preview'),caption=board?.querySelector('#map-command-preview')
  if(!ring||!caption)return ()=>{}
  const state={ring,caption,hover:null,summary:''}
  previews.set(controls,state)
  function choose(button){
    state.hover=button
    syncPreview(controls,state.summary)
  }
  controls.addEventListener('pointerover',e=>choose(e.target.closest('button')))
  controls.addEventListener('pointerleave',()=>choose(null))
  controls.addEventListener('focusin',()=>choose(null))
  controls.addEventListener('focusout',e=>{
    if(!controls.contains(e.relatedTarget))show(state,state.hover)
  })
  return choose
}

function show(state,button){
  const {ring,caption,summary}=state
  const preview=button && !button.closest('[hidden],details:not([open])') && posts.get(button)
  const point=preview?.point
  const marked=point?button:null
  if(state.marked!==marked){
    state.marked?.removeAttribute('data-preview')
    marked?.setAttribute('data-preview','')
    state.marked=marked
  }
  ring.hidden=!point
  if(point){
    if(ring.style.left!==point.left)ring.style.left=point.left
    if(ring.style.top!==point.top)ring.style.top=point.top
  }
  write(caption,preview?.description || summary)
  caption.toggleAttribute('data-located',!!point)
}

export function syncPreview(controls,summary){
  const state=previews.get(controls)
  if(!state)return
  state.summary=summary
  show(state,controls.hidden?null:state.hover||controls.ownerDocument.activeElement)
}
