

function initThree(){
  const wrap=$('threeWrap'),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(45,1,.01,5000),renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));renderer.outputColorSpace=THREE.SRGBColorSpace||renderer.outputColorSpace;wrap.prepend(renderer.domElement);
  three={...three,scene,camera,renderer,group:new THREE.Group(),target:new THREE.Vector3(0,0,0)};
  scene.add(three.group);scene.add(new THREE.AmbientLight(0xffffff,1));
  wireThreeControls(renderer.domElement);
  document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>setThreeView(b.dataset.view));
  $('resetViewBtn').onclick=()=>setThreeView('perspective');
  $('recenter3DBtn').onclick=()=>recenter3DFromCurrent();
  $('toggleRigBtn').onclick=()=>toggleCameraRig();
  $('clearTrailBtn').onclick=()=>clearTrajectory();
  $('freezeTrailBtn').onclick=()=>toggleTrailFreeze();
  $('dirClearBtn').onclick=()=>{clearTrajectory();three.directionStart=null;setDirectionStatus('Trail cleared. Perform the selected physical motion and inspect the 3D path.')};
  document.querySelectorAll('[data-dir]').forEach(b=>b.onclick=()=>setDirectionMode(b.dataset.dir));
  $('setScaleBtn').onclick=applyMetricScale;
  resizeThree();setThreeView('perspective');requestThreeRender();setTextIfChanged('renderStatus','World ready')
}
function worldToScenePoint(p){
  if(!p)return null;const c=three.worldCenter||[0,0,0],s=three.displayScale||1;
  return new THREE.Vector3((p[0]-c[0])*s,-(p[1]-c[1])*s,-(p[2]-c[2])*s)
}
function computeWorldTransformFromPoints(pts){
  const valid=pts.filter(Boolean);if(valid.length<8)return null;
  const c=[0,1,2].map(k=>valid.reduce((sum,p)=>sum+p[k],0)/valid.length);
  const radial=valid.map(p=>Math.hypot(p[0]-c[0],p[1]-c[1],p[2]-c[2])).filter(Number.isFinite);
  const r=median(radial)||1;
  return{center:c,scale:1/Math.max(r,1e-9)}
}
function ensureWorldTransform(pts){
  if(three.worldCenter&&three.displayScale)return true;
  const tf=computeWorldTransformFromPoints(pts);if(!tf)return false;
  three.worldCenter=tf.center;three.displayScale=tf.scale;
  renderWorldReference();if(calibration)renderCameraRig(calibration);
  setTextIfChanged('renderStatus','World locked');return true
}
function recenter3DFromCurrent(){
  const pts=three.lastGoodPts;if(!pts?.filter(Boolean).length){setTextIfChanged('renderStatus','No 3D face to recenter');return}
  const tf=computeWorldTransformFromPoints(pts);if(!tf){setTextIfChanged('renderStatus','Need more valid 3D points');return}
  three.worldCenter=tf.center;three.displayScale=tf.scale;three.target.set(0,0,0);
  renderWorldReference();if(calibration)renderCameraRig(calibration);redrawTrajectory();setThreeView('perspective');setTextIfChanged('renderStatus','World recentered')
}
function wireThreeControls(c){
  c.style.touchAction='none';c.addEventListener('contextmenu',e=>e.preventDefault());
  c.addEventListener('pointerdown',e=>{three.pointerMode=e.button===2?'pan':'orbit';three.lastX=e.clientX;three.lastY=e.clientY;c.setPointerCapture?.(e.pointerId)});
  c.addEventListener('pointermove',e=>{
    if(!three.pointerMode)return;const dx=e.clientX-three.lastX,dy=e.clientY-three.lastY;three.lastX=e.clientX;three.lastY=e.clientY;
    if(three.pointerMode==='orbit'){three.yaw-=dx*.007;three.pitch=clamp(three.pitch+dy*.006,-1.48,1.48)}
    else{
      const forward=new THREE.Vector3();three.camera.getWorldDirection(forward);
      const right=new THREE.Vector3().crossVectors(forward,three.camera.up).normalize(),up=three.camera.up.clone().normalize(),scale=three.distance*.0017;
      three.target.add(right.multiplyScalar(-dx*scale)).add(up.multiplyScalar(dy*scale))
    }
    requestThreeRender()
  });
  const release=e=>{three.pointerMode=null;try{c.releasePointerCapture?.(e.pointerId)}catch(_){}};
  c.addEventListener('pointerup',release);c.addEventListener('pointercancel',release);
  c.addEventListener('wheel',e=>{e.preventDefault();three.distance=clamp(three.distance*Math.exp(e.deltaY*.0012),.35,100);requestThreeRender()},{passive:false})
}
function updateOrbitCamera(){
  if(!three.camera||!three.target)return;const cp=Math.cos(three.pitch);
  three.camera.position.set(three.target.x+three.distance*cp*Math.sin(three.yaw),three.target.y+three.distance*Math.sin(three.pitch),three.target.z+three.distance*cp*Math.cos(three.yaw));
  three.camera.up.set(0,1,0);three.camera.lookAt(three.target)
}
function setThreeView(v){
  if(!three.target)return;
  if(v==='front'){three.yaw=0;three.pitch=0}
  else if(v==='side'){three.yaw=Math.PI/2;three.pitch=0}
  else if(v==='top'){three.yaw=0;three.pitch=1.48}
  else{three.yaw=-.42;three.pitch=.22}
  /* View-only framing: keep the live face large while leaving enough room for the
     face workspace and softly fading XY workplane. */
  three.distance=v==='perspective'||!v?3.65:4.05;requestThreeRender()
}
function resizeThree(){
  if(!three.renderer)return;const wrap=$('threeWrap'),w=Math.max(1,wrap.clientWidth),h=Math.max(1,wrap.clientHeight);
  three.renderer.setSize(w,h,false);three.camera.aspect=w/h;three.camera.updateProjectionMatrix();requestThreeRender()
}
/* v2.6.0 render on demand: was continuous rAF render even when idle.
   Renders on new 3D data, view/resize, and during orbit/pan interaction. */
let threeDirty=true,threeRaf=0;
function requestThreeRender(){threeDirty=true;if(!threeRaf)threeRaf=requestAnimationFrame(animateThree)}
function animateThree(){threeRaf=0;if(!three.renderer)return;if(threeDirty||three.pointerMode){threeDirty=false;updateOrbitCamera();three.renderer.render(three.scene,three.camera)}if(three.pointerMode)requestThreeRender()}
function disposeObject(o){if(!o)return;o.geometry?.dispose?.();if(Array.isArray(o.material))o.material.forEach(m=>m?.dispose?.());else o.material?.dispose?.()}
function disposeGroup(g){if(!g)return;g.traverse?.(disposeObject);g.parent?.remove(g)}
function resetWorldTransform(){
  window.PoseIQFaceCAD?.reset();
  three.worldCenter=null;three.displayScale=null;three.lastGoodPts=null;clearTrajectory();disposeGroup(three.rig);three.rig=null;disposeGroup(three.worldRef);three.worldRef=null;
  if(three.group)while(three.group.children.length)disposeObject(three.group.children.pop());
  setTextIfChanged('renderStatus','World reset');requestThreeRender()
}
function clear3D(){
  window.PoseIQFaceCAD?.reset();
  if(three.group)while(three.group.children.length)disposeObject(three.group.children.pop());
  three.worldCenter=null;three.displayScale=null;three.lastGoodPts=null;clearTrajectory();disposeGroup(three.rig);three.rig=null;disposeGroup(three.worldRef);three.worldRef=null;
  setTextIfChanged('renderStatus','World cleared');requestThreeRender()
}
function clear3DKeepCenter(){if(!three.group)return;while(three.group.children.length)disposeObject(three.group.children.pop())}
function draw3D(pts,force=false){
  if(!three.group)return;const valid=pts.filter(Boolean);if(valid.length<10)return;
  three.lastGoodPts=pts.map(p=>p?p.slice():null);
  window.PoseIQFaceCAD?.update(pts,metricScaleMm);
  if(!ensureWorldTransform(pts))return;
  clear3DKeepCenter();
  const arr=[];for(const p of pts){if(!p)continue;const q=worldToScenePoint(p);arr.push(q.x,q.y,q.z)}
  const geom=new THREE.BufferGeometry();geom.setAttribute('position',new THREE.Float32BufferAttribute(arr,3));
  three.group.add(new THREE.Points(geom,new THREE.PointsMaterial({color:0x59f3c6,size:.024,sizeAttenuation:true,transparent:true,opacity:.95,depthWrite:false})));
  const meshLinks=POSEIQ_FACE_LINKS;
  const linePos=[];for(const [a,b] of meshLinks){if(!pts[a]||!pts[b])continue;const A=worldToScenePoint(pts[a]),B=worldToScenePoint(pts[b]);linePos.push(A.x,A.y,A.z,B.x,B.y,B.z)}
  const lg=new THREE.BufferGeometry();lg.setAttribute('position',new THREE.Float32BufferAttribute(linePos,3));
  three.group.add(new THREE.LineSegments(lg,new THREE.LineBasicMaterial({color:0xbda8ff,transparent:true,opacity:.42,depthWrite:false})));
  /* Face Mesh points + contours are display-only; stereo coordinates are unchanged. */
  const ma=Number($('lengthPointA')?.value),mb=Number($('lengthPointB')?.value);
  if(metricScaleMm!=null&&pts[ma]&&pts[mb]&&ma!==mb){
    const A=worldToScenePoint(pts[ma]),B=worldToScenePoint(pts[mb]),mm=dist3(pts[ma],pts[mb])*metricScaleMm;
    const mg=new THREE.BufferGeometry().setFromPoints([A,B]);
    three.group.add(new THREE.Line(mg,new THREE.LineBasicMaterial({color:0xffcf57,transparent:true,opacity:.98})));
    const label=makeTextSprite(`${mm.toFixed(1)} mm`,'#ffd166',.42,.15,32);label.position.copy(A.clone().add(B).multiplyScalar(.5));label.position.y+=.11;three.group.add(label);
  }
  setTextIfChanged('renderStatus',`3D ${valid.length}/${LANDMARK_COUNT}${metricScaleMm!=null?' · metric':''}`)
requestThreeRender()}
function makeTextSprite(text,color='#ffffff',w=.34,h=.12,fontPx=30){
  const c=document.createElement('canvas');c.width=320;c.height=96;const x=c.getContext('2d');
  x.clearRect(0,0,c.width,c.height);x.font=`700 ${fontPx}px system-ui`;x.textAlign='center';x.textBaseline='middle';x.fillStyle=color;x.fillText(text,160,48);
  const tex=new THREE.CanvasTexture(c),mat=new THREE.SpriteMaterial({map:tex,transparent:true,depthTest:false,depthWrite:false}),s=new THREE.Sprite(mat);s.scale.set(w,h,1);return s
}
function setRenderOpacity(obj,opacity){
  const mats=Array.isArray(obj?.material)?obj.material:[obj?.material];for(const m of mats){if(!m)continue;m.transparent=true;m.opacity=opacity;m.depthWrite=false}
}
function renderWorldReference(){
  disposeGroup(three.worldRef);if(!three.scene||!three.worldCenter)return;
  const g=new THREE.Group();g.name='worldReference';
  /* Display-only XY workplane behind the face. A large carrier with a procedural
     grid has no visible perimeter; alpha fades gently before its distant edges.
     This does not participate in reconstruction, picking, or measurement. */
  const planeZ=-1.10;
  const plane=new THREE.Mesh(new THREE.PlaneGeometry(2000,2000),new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.DoubleSide,
    extensions:{derivatives:true},
    vertexShader:`varying vec2 workXY;
      void main(){workXY=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader:`varying vec2 workXY;
      float gridLine(vec2 p,float spacing){
        vec2 q=p/spacing;
        vec2 width=max(fwidth(q),vec2(0.0001));
        vec2 line=abs(fract(q-0.5)-0.5)/width;
        return 1.0-smoothstep(0.0,1.0,min(line.x,line.y));
      }
      void main(){
        float fade=1.0-smoothstep(5.0,30.0,length(workXY));
        float minor=gridLine(workXY,0.225);
        float major=gridLine(workXY,1.125);
        float alpha=(0.012+minor*0.075+major*0.065)*fade;
        gl_FragColor=vec4(vec3(0.24,0.36,0.39),alpha);
      }`
  }));
  plane.position.set(0,0,planeZ);g.add(plane);
  const axes=new THREE.AxesHelper(.30);axes.position.set(0,0,planeZ+.016);setRenderOpacity(axes,.20);g.add(axes);
  const centerGeo=new THREE.RingGeometry(.04,.061,28),centerMat=new THREE.MeshBasicMaterial({color:0x43efba,transparent:true,opacity:.28,side:THREE.DoubleSide,depthWrite:false});
  const center=new THREE.Mesh(centerGeo,centerMat);center.position.set(0,0,planeZ+.018);g.add(center);
  three.scene.add(g);three.worldRef=g
}
function applySceneRotation(g,Rscene){
  const m=new THREE.Matrix4();m.set(Rscene[0][0],Rscene[0][1],Rscene[0][2],0,Rscene[1][0],Rscene[1][1],Rscene[1][2],0,Rscene[2][0],Rscene[2][1],Rscene[2][2],0,0,0,0,1);g.setRotationFromMatrix(m)
}
function renderCameraRig(cal){
  if(!three.scene||!cal||!three.worldCenter)return;disposeGroup(three.rig);
  const rig=new THREE.Group();rig.name='cameraRig';rig.visible=three.rigVisible;
  const C1=[0,0,0],C2=camera2Center(cal.R,cal.t);

  /* VISUAL-ONLY rig compression.
     The calibrated camera centres/orientations remain untouched everywhere else. Here we
     compress only their displayed offsets from the face-centred origin when a rig would
     otherwise render far outside the useful workspace. This is the same idea as CAD
     gizmos: preserve direction/relationship, improve readability. */
  const rawA=worldToScenePoint(C1),rawB=worldToScenePoint(C2);
  const maxRigRadius=Math.max(rawA.length(),rawB.length(),1e-6);
  const targetRigRadius=2.45;
  const rigDisplayScale=Math.min(1,targetRigRadius/maxRigRadius);
  const displayPoint=C=>worldToScenePoint(C).multiplyScalar(rigDisplayScale);

  /* Retain existing camera glyph geometry and displayed poses; soften materials
     so the face remains the primary visual subject. */
  const frustumSize=.31;
  const addCam=(C,RcameraToWorld,label)=>{
    const g=new THREE.Group(),col=label==='A'?0x43efba:0xffc857,mat=new THREE.LineBasicMaterial({color:col,transparent:true,opacity:.30,depthWrite:false});
    const z=frustumSize*1.55,x=frustumSize,y=frustumSize*.68,pts=[[0,0,0],[-x,-y,z],[x,-y,z],[x,y,z],[-x,y,z]],edges=[[0,1],[0,2],[0,3],[0,4],[1,2],[2,3],[3,4],[4,1]],arr=[];
    for(const [a,b] of edges)arr.push(...pts[a],...pts[b]);
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(arr,3));g.add(new THREE.LineSegments(geo,mat));
    const body=new THREE.Mesh(new THREE.BoxGeometry(frustumSize*.72,frustumSize*.48,frustumSize*.34),new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:.07,depthWrite:false}));
    body.position.z=-frustumSize*.15;g.add(body);
    const lens=new THREE.Mesh(new THREE.RingGeometry(frustumSize*.11,frustumSize*.20,28),new THREE.MeshBasicMaterial({color:col,transparent:true,opacity:.38,side:THREE.DoubleSide,depthWrite:false}));
    lens.position.z=frustumSize*.055;g.add(lens);
    const axisGeo=new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0,0,0),new THREE.Vector3(0,0,z*1.35)]);
    g.add(new THREE.Line(axisGeo,new THREE.LineBasicMaterial({color:col,transparent:true,opacity:.12,depthWrite:false})));
    g.position.copy(displayPoint(C));applySceneRotation(g,worldRotationToScene(RcameraToWorld));
    const labelSprite=makeTextSprite(`Camera ${label}`,label==='A'?'#78f5d0':'#ffdc7a',.36,.09,24);setRenderOpacity(labelSprite,.55);labelSprite.position.set(0,frustumSize*1.24,0);g.add(labelSprite);rig.add(g)
  };
  addCam(C1,eye3(),'A');addCam(C2,matT(cal.R),'B');

  const a=displayPoint(C1),b=displayPoint(C2),origin=new THREE.Vector3(0,0,0);
  const bg=new THREE.BufferGeometry().setFromPoints([a,b]);
  rig.add(new THREE.Line(bg,new THREE.LineBasicMaterial({color:0x7a8799,transparent:true,opacity:.10,depthWrite:false})));
  /* Quiet sight lines tie the decorative rig back to the live face/workspace. */
  const sightA=new THREE.BufferGeometry().setFromPoints([a,origin]),sightB=new THREE.BufferGeometry().setFromPoints([b,origin]);
  rig.add(new THREE.Line(sightA,new THREE.LineBasicMaterial({color:0x43efba,transparent:true,opacity:.035,depthWrite:false})));
  rig.add(new THREE.Line(sightB,new THREE.LineBasicMaterial({color:0xffc857,transparent:true,opacity:.035,depthWrite:false})));
  three.scene.add(rig);three.rig=rig
}
function toggleCameraRig(){
  three.rigVisible=!three.rigVisible;if(three.rig)three.rig.visible=three.rigVisible;
  $('toggleRigBtn').textContent=three.rigVisible?'Hide cameras':'Show cameras'
}
function setDirectionStatus(text){setTextIfChanged('directionStatus',text)}
function setDirectionMode(mode){
  three.directionMode=mode;three.directionStart=null;clearTrajectory();
  document.querySelectorAll('[data-dir]').forEach(b=>b.classList.toggle('active',b.dataset.dir===mode));
  const label=mode==='lr'?'LEFT / RIGHT':mode==='ud'?'UP / DOWN':'TOWARD / AWAY';
  setDirectionStatus(`${label}: trail cleared. Move only in that direction pair, then inspect dX/dY/dZ coupling.`)
}
function toggleTrailFreeze(){
  three.trailEnabled=!three.trailEnabled;three.trailFrozen=!three.trailEnabled;
  $('freezeTrailBtn').textContent=three.trailEnabled?'Hide trail':'Show trail';
  if(!three.trailEnabled){disposeGroup(three.trail);three.trail=null;setDirectionStatus('Trail hidden. 3D face remains live.');}
  else{redrawTrajectory();setDirectionStatus('Trail enabled. Movement path will now be added to the 3D view.');}
}
function updateDirectionalTrailStatus(c){
  if(!three.directionMode)return;
  if(!three.directionStart)three.directionStart=c.slice();
  const d=c.map((v,i)=>v-three.directionStart[i]),label=three.directionMode==='lr'?'LEFT/RIGHT':three.directionMode==='ud'?'UP/DOWN':'TOWARD/AWAY';
  setDirectionStatus(`${label} world delta: dX ${d[0].toFixed(3)}  dY ${d[1].toFixed(3)}  dZ ${d[2].toFixed(3)}. Inspect visually; this is not an automatic accuracy claim.`)
}
function appendTrajectory(pts,t){
  if(!three.trailEnabled||three.trailFrozen||!three.scene||!three.worldCenter||t-three.lastTrailAt<80)return;const valid=pts.filter(Boolean);if(valid.length<8)return;three.lastTrailAt=t;
  const c=[0,1,2].map(k=>valid.reduce((s,p)=>s+p[k],0)/valid.length);three.trailWorld.push(c);if(three.trailWorld.length>180)three.trailWorld.shift();updateDirectionalTrailStatus(c);redrawTrajectory()
}
function redrawTrajectory(){
  disposeGroup(three.trail);three.trail=null;if(!three.trailEnabled||!three.scene||three.trailWorld.length<2||!three.worldCenter)return;
  const arr=[];for(const p of three.trailWorld){const q=worldToScenePoint(p);arr.push(q.x,q.y,q.z)}
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(arr,3));
  const line=new THREE.Line(geo,new THREE.LineBasicMaterial({color:0xff8195,transparent:true,opacity:.82,depthWrite:false}));three.scene.add(line);three.trail=line
}
function clearTrajectory(){three.trailWorld=[];three.directionStart=null;disposeGroup(three.trail);three.trail=null}


/* ---------------- Camera B role ---------------- */
