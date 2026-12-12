import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {createCanopyWindow} from '../client/overhead-canopy.js'
import {positionOverhead} from '../client/overhead-view.js'

test('the canopy opening follows the projected owner through pan, zoom and pixel density, then clears',()=>{
  const camera=new T.PerspectiveCamera(31,1,.18,180)
  const owner={x:-18.3976,y:0,z:-42.3012}
  const mat=new T.MeshLambertMaterial()
  mat.onBeforeCompile=s=>{s.uniforms.paint={value:1}}
  const frame=createCanopyWindow(mat,mat)
  const shader={uniforms:{},fragmentShader:'void main() { gl_FragColor=vec4(1.); }'}
  mat.onBeforeCompile(shader)
  const u=shader.uniforms.crownFocus.value
  assert.equal(shader.uniforms.paint.value,1)
  assert.equal(u.z,0)
  assert.equal(shader.fragmentShader.match(/uniform vec4 crownFocus/g).length,1)
  positionOverhead(camera,owner,16/9,{x:4,z:-2})
  frame(camera,owner,1280,720)
  const p=new T.Vector3(owner.x,owner.y+.94,owner.z).project(camera)
  assert(Math.abs(u.x-(1+p.x)*640)<.001 && Math.abs(u.y-(1+p.y)*360)<.001)
  assert(u.w>0&&u.w<(1+p.z)/2)
  const r=u.z
  assert(r>0)
  frame(camera,owner,2560,1440)
  assert.equal(u.z,r*2)
  positionOverhead(camera,owner,16/9,{x:4,z:-2},1.4)
  frame(camera,owner,1280,720)
  assert(u.z<r)
  frame(null,null)
  assert.equal(u.z,0)
  mat.dispose()
})
