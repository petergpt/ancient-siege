import assert from 'node:assert/strict';
import test from 'node:test';
import {Color,Vector3} from 'three';
import {augment} from '../client/models.js';

// An edge-on flat standard disappeared at 21 m in the 384 × 216 renderer.
// At that distance each folded cloth must still present a full pixel of area.
const metresPerPixel=2*21*Math.tan(78*Math.PI/360)/216;
for(const [team,tint] of ['#328d78','#bd6632'].entries()){
  test('Horn cloth has a visible face at every horizontal bearing for team '+team,()=>{
    const mesh=augment({team}).children[0],{index,attributes}=mesh.geometry;
    const normals=[],colour=new Color(tint);
    for(let i=0;i<index.count;i+=3){
      const first=index.getX(i);
      if(Math.abs(attributes.color.getY(first)-colour.g)>.0001)continue;
      const [a,b,c]=[0,1,2].map(j=>new Vector3().fromBufferAttribute(attributes.position,index.getX(i+j)));
      normals.push(b.sub(a).cross(c.sub(a)).multiplyScalar(.5));
    }
    for(let degrees=0;degrees<360;degrees+=5){
      const bearing=degrees*Math.PI/180;
      const area=Math.max(...normals.map(n=>Math.abs(n.x*Math.cos(bearing)+n.z*Math.sin(bearing))));
      assert.ok(area>=metresPerPixel**2,'Cloth has insufficient area at '+degrees+' degrees');
    }
  });
}
