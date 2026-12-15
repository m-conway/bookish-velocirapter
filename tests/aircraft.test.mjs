import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Box3, OrthographicCamera, Vector3 } from 'three';
import { aircraft, dimensions, wingSections } from '../src/scripts/attitude/aircraft.ts';
import { projection, sphereRadius } from '../src/scripts/attitude/sphere.ts';
import { attitudeFrame } from '../src/scripts/attitude/mathematics.ts';

const near = (actual, expected, tolerance=1e-6) => assert.ok(Math.abs(actual-expected)<tolerance, actual+' != '+expected);
const drawing=aircraft();
const parts=drawing.model.children.filter(mesh=>mesh.name);
const sized=name=>new Box3().setFromObject(parts.find(mesh=>mesh.name===name)).getSize(new Vector3());

test('PC-21 dimensions, projected area and five equally spaced blades',()=>{
  const bounds=new Box3().setFromObject(drawing.model).getSize(new Vector3());
  near(bounds.z,11.23);
  near(bounds.x,9.11);
  near(sized('Tailplane').x*2,4);
  near(sized('Fuselage').x,1);
  const blades=parts.filter(m=>m.name==='Blade');
  assert.equal(blades.length,5);
  const first = new Vector3().fromBufferAttribute(blades[0].geometry.attributes.position,0);
  blades.forEach((blade,i)=>{
    const positions=blade.geometry.attributes.position;
    const v=new Vector3().fromBufferAttribute(positions,0);
    near(v.applyAxisAngle(new Vector3(0,0,1), i * 2*Math.PI/5).distanceTo(first),0);
    let radius=0;
    for(let k=0;k<positions.count;k++) radius=Math.max(radius, Math.hypot(positions.getX(k),positions.getY(k)));
    near(2*radius,2.39);
  });
  let area=0;
  for(let i=1;i<wingSections.length;i++){
    const [x,,front,back]=wingSections[i];
    const [start,,leading,trailing]=wingSections[i-1];
    area += (x-start)*(back-front+trailing-leading);
  }
  near(area,dimensions.wingArea,.005);
});

test('the sphere encloses each closed, consistently wound skin in any attitude',()=>{
  for(const {geometry,name} of parts){
    const {index,attributes}=geometry;
    const edges=new Map();
    for(let i=0;i<attributes.position.count;i++){
      const v=new Vector3().fromBufferAttribute(attributes.position,i);
      assert.ok(v.length()<sphereRadius,name);
    }
    for(let i=0;i<index.count;i+=3) {
      const points=[];
      for(let j=0;j<3;j++){
        const a=index.getX(i+j), b=index.getX(i+(j+1)%3);
        points.push(new Vector3().fromBufferAttribute(attributes.position,a));
        const key=a+'-'+b;
        assert.ok(!edges.has(key),name+' duplicate edge');
        edges.set(key,b+'-'+a);
      }
      const [a,b,c]=points;
      assert.ok(b.sub(a).cross(c.sub(a)).length()>1e-12,name+' collapsed triangle');
    }
    for(const reverse of edges.values()) assert.ok(edges.has(reverse),name+' open edge');
  }
});

test('external annotations and model use the same projection at different zoom levels',()=>{
  const frame=attitudeFrame();
  const camera=new OrthographicCamera(-10,10,8,-8,.1,60);
  for(const dir of [[0,0,1],[1,0,0],[0,0,-1],[0,1,.000001],[1,1,1],[-2,-1,.1]]){
    camera.position.fromArray(dir).setLength(25);
    camera.lookAt(0,0,0);
    camera.updateMatrixWorld();
    for(const zoom of [.72,1,2.5]){
      camera.zoom=zoom;
      camera.updateProjectionMatrix();
      const {project}=projection(camera,600,480);
      frame.update({pitch:-31.5,roll:124,heading:312});
      drawing.model.quaternion.copy(frame.rotation);
      drawing.draw(camera);
      for(const v of [frame.nose,frame.right,frame.bodyUp,frame.heading,frame.levelRight]){
        const p=project(v);
        const ndc=v.clone().multiplyScalar(sphereRadius).project(camera);
        near(p.x,ndc.x*300);
        near(p.y,-ndc.y*240);
      }
    }
  }
});
