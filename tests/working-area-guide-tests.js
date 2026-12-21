const assert=require('assert');
const {INSET,overlapGeometry}=require('../js/working-area-guide');
const K={w:1280,h:720,fx:850,fy:850,cx:640,cy:360};
const identity=[[1,0,0],[0,1,0],[0,0,1]];
function verify(R,t){
 const g=overlapGeometry(K,K,R,t,1,8);assert(g.vertices.length>=4);assert(g.edges.length>=6);
 for(const p of g.vertices){
  assert(p[2]>=1-1e-6&&p[2]<=8+1e-6);
  for(const q of [p,R.map((r,i)=>r.reduce((sum,x,k)=>sum+x*p[k],t[i]))]){
   assert(q[2]>0);
   const u=(K.fx*q[0]/q[2]+K.cx)/K.w,v=(K.fy*q[1]/q[2]+K.cy)/K.h;
   assert(u>=INSET-1e-6&&u<=1-INSET+1e-6,'projected x outside guide');
   assert(v>=INSET-1e-6&&v<=1-INSET+1e-6,'projected y outside guide');
  }
 }
 return g;
}
const R=identity.map(r=>r.slice()),t=[-1,0,0],before=JSON.stringify([K,R,t]);
const g=verify(R,t);assert.strictEqual(JSON.stringify([K,R,t]),before,'input camera model mutated');
assert.strictEqual(JSON.stringify(g),JSON.stringify(verify(R,t)),'same model produces different geometry');
for(const theta of [-.65,-.2,.2,.65]){const c=Math.cos(theta),s=Math.sin(theta);verify([[c,0,s],[0,1,0],[-s,0,c]],[-1,.1,0])}
const empty=overlapGeometry(K,K,identity,[-100,0,0],1,2);assert.strictEqual(empty.vertices.length,0);
console.log('PASS working-area guide: true camera-region intersection, finite display caps, non-overlap, deterministic geometry, immutable camera inputs');
