import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import {BUILDINGS,heightAt} from '../game/map.js'
import {towerShutters} from '../client/tower-shutters.js'

const towers=BUILDINGS.filter(row=>row.type==='tower')
const down=b=>({id:b.id,hp:0,shieldOpen:false})

test('ruined towers share a single, bounded draw that follows public life changes and replay seeks',()=>{
  const root=new T.Group(),shutters=towerShutters(root),matrix=new T.Matrix4()
  const rubble=root.getObjectByName('Fallen tower masonry')
  assert(rubble.isInstancedMesh)
  shutters.update(3,towers.map(b=>({id:b.id,hp:800})))
  assert.equal(rubble.visible,false)
  assert.equal(rubble.count,0)
  const observed=[towers[0],towers.at(-1)]
  shutters.update(31,observed.map(down))
  assert.equal(rubble.count,2)
  assert.equal(rubble.visible,true)
  const version=rubble.instanceMatrix.version
  shutters.update(31.2,observed.map(down),true)
  assert.equal(rubble.instanceMatrix.version,version)
  shutters.update(33,towers.map(down),true)
  assert.equal(rubble.count,towers.length)
  assert.equal(rubble.instanceMatrix.version,version+1)
  assert.equal(root.children.filter(o=>o.name===rubble.name).length,1)
  const vertices=rubble.geometry.getAttribute('position')
  assert(vertices.count<=1200)
  const v=new T.Vector3()
  for(const [index,b] of towers.entries()){
    rubble.getMatrixAt(index,matrix)
    const floor=heightAt(b.x,b.z)
    for(let i=0;i<vertices.count;i++){
      v.fromBufferAttribute(vertices,i).applyMatrix4(matrix)
      assert(v.y>floor+.115&&v.y<floor+.425)
      assert(rubble.boundingSphere.containsPoint(v))
      // Each old pad has a 1.74 m circumradius and vertices at 45° intervals.
      for(let k=0;k<8;k++){
        const a=Math.PI/4*(k+.5)
        assert((v.x-b.x)*Math.cos(a)+(v.z-b.z)*Math.sin(a) < 1.74*Math.cos(Math.PI/8))
      }
    }
  }
  shutters.update(4,[{...down(towers[0]),hp:1}])
  assert.equal(rubble.visible,false)
  assert.equal(rubble.count,0)
  shutters.update(6,[down(towers[2])])
  assert.equal(rubble.count,1)
  shutters.update(0,[])
  assert.equal(rubble.visible,false)
  shutters.dispose()
  assert.equal(root.children.length,0)
})
