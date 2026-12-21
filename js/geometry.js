
function intrinsics(w,h,dfovDeg=74){return intrinsicsDiag(w,h,dfovDeg)}
function normPt(p,K,facing){const u=p.x*K.w;return[(u-K.cx)/K.fx,(p.y*K.h-K.cy)/K.fy]}
function KFor(w,h,dfovDeg=74){return KForFov(w,h,dfovDeg)}
function matT(A){return numeric.transpose(A)}
function matMul(A,B){return numeric.dot(A,B)}
function col(M,j){return M.map(r=>r[j])}
function outer(a,b){return a.map(x=>b.map(y=>x*y))}
function det3(M){return M[0][0]*(M[1][1]*M[2][2]-M[1][2]*M[2][1])-M[0][1]*(M[1][0]*M[2][2]-M[1][2]*M[2][0])+M[0][2]*(M[1][0]*M[2][1]-M[1][1]*M[2][0])}
function scaleM(A,s){return A.map(r=>r.map(v=>v*s))}
function addM(A,B){return A.map((r,i)=>r.map((v,j)=>v+B[i][j]))}
function eye3(){return[[1,0,0],[0,1,0],[0,0,1]]}
const SCENE_FROM_WORLD=[[1,0,0],[0,-1,0],[0,0,-1]];
function worldRotationToScene(RcameraToWorld){return matMul(SCENE_FROM_WORLD,RcameraToWorld)}

function epipolar(E,a,b){
  // Symmetric/Sampson-style epipolar distance for normalized image coordinates.
  // a and b are [x,y] after camera normalization.
  const x1=[a[0],a[1],1],x2=[b[0],b[1],1];
  const Ex1=[
    E[0][0]*x1[0]+E[0][1]*x1[1]+E[0][2],
    E[1][0]*x1[0]+E[1][1]*x1[1]+E[1][2],
    E[2][0]*x1[0]+E[2][1]*x1[1]+E[2][2]
  ];
  const Etx2=[
    E[0][0]*x2[0]+E[1][0]*x2[1]+E[2][0],
    E[0][1]*x2[0]+E[1][1]*x2[1]+E[2][1],
    E[0][2]*x2[0]+E[1][2]*x2[1]+E[2][2]
  ];
  const r=x2[0]*Ex1[0]+x2[1]*Ex1[1]+Ex1[2];
  const den=Ex1[0]*Ex1[0]+Ex1[1]*Ex1[1]+Etx2[0]*Etx2[0]+Etx2[1]*Etx2[1];
  return den>1e-15?Math.abs(r)/Math.sqrt(den):Infinity;
}

function solveEightPoint(rows){
  // Legacy row-based solver retained for compatibility with older dormant paths.
  const sv=numeric.svd(rows),V=sv.V,e=col(V,V[0].length-1),E0=[[e[0],e[1],e[2]],[e[3],e[4],e[5]],[e[6],e[7],e[8]]];
  const se=numeric.svd(E0);let U=se.U,Vv=se.V;if(det3(U)<0)U=scaleM(U,-1);if(det3(Vv)<0)Vv=scaleM(Vv,-1);
  const ss=(se.S[0]+se.S[1])/2;return matMul(matMul(U,[[ss,0,0],[0,ss,0],[0,0,0]]),matT(Vv))
}
function hartleyNormalize2D(pts){
  const n=pts.length;if(n<2)throw new Error('Too few points for Hartley normalization.');
  const mx=pts.reduce((s,p)=>s+p[0],0)/n,my=pts.reduce((s,p)=>s+p[1],0)/n;
  const md=pts.reduce((s,p)=>s+Math.hypot(p[0]-mx,p[1]-my),0)/n;
  if(!Number.isFinite(md)||md<1e-10)throw new Error('Degenerate point spread.');
  const sc=Math.SQRT2/md,T=[[sc,0,-sc*mx],[0,sc,-sc*my],[0,0,1]];
  return{pts:pts.map(p=>[sc*(p[0]-mx),sc*(p[1]-my)]),T}
}
function solveEightPointHartley(rawSubset){
  return solveEightPointHartleyDetailed(rawSubset).Eessential
}
function solveEightPointHartleyDetailed(rawSubset){
  if(rawSubset.length<8)throw new Error('Eight correspondences required.');
  const n1=hartleyNormalize2D(rawSubset.map(q=>q.a)),n2=hartleyNormalize2D(rawSubset.map(q=>q.b));
  const rows=rawSubset.map((q,i)=>{const a=n1.pts[i],b=n2.pts[i];return[b[0]*a[0],b[0]*a[1],b[0],b[1]*a[0],b[1]*a[1],b[1],a[0],a[1],1]});
  const sv=numeric.svd(rows),V=sv.V,e=col(V,V[0].length-1),E0=[[e[0],e[1],e[2]],[e[3],e[4],e[5]],[e[6],e[7],e[8]]];
  // First impose rank-2 in normalized Hartley coordinates.
  const s0=numeric.svd(E0);let Er2=matMul(matMul(s0.U,[[s0.S[0],0,0],[0,s0.S[1],0],[0,0,0]]),matT(s0.V));
  // Denormalize back into K-normalized camera coordinates.
  let Efit=matMul(matMul(matT(n2.T),Er2),n1.T);
  const fitNorm=Math.sqrt(Efit.flat().reduce((s,x)=>s+x*x,0))||1;Efit=scaleM(Efit,1/fitNorm);
  // Then project onto Essential-manifold singular values (s,s,0).
  const se=numeric.svd(Efit);let U=se.U,Vv=se.V;if(det3(U)<0)U=scaleM(U,-1);if(det3(Vv)<0)Vv=scaleM(Vv,-1);
  const ss=(se.S[0]+se.S[1])/2;let Eessential=matMul(matMul(U,[[ss,0,0],[0,ss,0],[0,0,0]]),matT(Vv));
  const norm=Math.sqrt(Eessential.flat().reduce((s,x)=>s+x*x,0))||1;Eessential=scaleM(Eessential,1/norm);
  return{Efit,Eessential,singularValuesBefore:se.S.slice(),projectionMedianShift:median(rawSubset.map(q=>epipolar(Eessential,q.a,q.b)))-median(rawSubset.map(q=>epipolar(Efit,q.a,q.b)))}
}
function seededRandom(seed){let x=seed>>>0;return()=>((x=(1664525*x+1013904223)>>>0)/4294967296)}
function sampleUnique(n,k,rng){const out=new Set();while(out.size<k)out.add(Math.floor(rng()*n));return[...out]}
function selectCalibrationPairs(pairs,maxPairs=90){
  if(pairs.length<=maxPairs)return [...pairs];
  const sorted=[...pairs].sort((a,b)=>a.delta-b.delta),chosen=[],bins=new Set();
  // Keep low-delta samples spread across image position and apparent hand scale.
  for(const p of sorted){
    const c=p.ca||handCenter(p.a.landmarks),s=p.sa||palmScale2D(p.a.landmarks);
    const key=`${clamp(Math.floor(c.x*5),0,4)},${clamp(Math.floor(c.y*4),0,3)},${clamp(Math.floor(s*18),0,7)}`;
    if(!bins.has(key)){bins.add(key);chosen.push(p)}
    if(chosen.length>=maxPairs)break;
  }
  if(chosen.length<maxPairs){for(const p of sorted){if(!chosen.includes(p))chosen.push(p);if(chosen.length>=maxPairs)break}}
  return chosen.sort((a,b)=>a.a.ts-b.a.ts);
}
function frameKey(q){return `${Math.round(q.pair.a.ts)}|${Math.round(q.pair.b.ts)}`}
function sampleFrameDiverse(raw,k,rng){
  const groups=new Map();for(let i=0;i<raw.length;i++){const key=frameKey(raw[i]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(i)}
  const keys=[...groups.keys()];if(keys.length<4)return sampleUnique(raw.length,k,rng);
  const out=[],used=new Set();let guard=0;
  while(out.length<k&&guard++<300){
    const key=keys[Math.floor(rng()*keys.length)],arr=groups.get(key),idx=arr[Math.floor(rng()*arr.length)];
    // Prefer at most two landmarks from any one frame.
    const count=out.reduce((s,i)=>s+(frameKey(raw[i])===key?1:0),0);
    if(count>=2||used.has(idx))continue;used.add(idx);out.push(idx)
  }
  if(out.length<k){for(const i of sampleUnique(raw.length,k,rng)){if(!used.has(i)){out.push(i);used.add(i)}if(out.length>=k)break}}
  return out.slice(0,k)
}
function intrinsicsDiag(w,h,dfovDeg=74){const d=Math.hypot(w,h),f=.5*d/Math.tan((dfovDeg*Math.PI/180)/2);return{fx:f,fy:f,cx:w/2,cy:h/2,w,h}}
function nominalCameraProfile(w,h,dfovDeg=74){return{...intrinsicsDiag(w,h,dfovDeg),k1:0,k2:0,p1:0,p2:0,k3:0,source:'NOMINAL_FOV',dfovDeg}}
function updateLight(id,kind,text){const el=$(id);if(!el)return;el.className='v7-light '+kind;el.querySelector('span').textContent=text}
function unlockIntrinsics(){fixedIntrinsics=null;$('fovAInput').disabled=$('fovBInput').disabled=false;updateLight('lightIntrinsics','warn','READY');$('intrinsicsBanner').textContent='V7 rule: camera intrinsics are fixed before calibration. PoseIQ does not optimise focal length from the moving face.'}
function KForFov(w,h,dfov){return nominalCameraProfile(w,h,dfov)}
const GEOMETRY_PREFLIGHT_FUNCTIONS=[
  'assertGeometryRuntime','runGeometryPreflight','runSyntheticCalibrationSmokeTest','makeSyntheticCalibrationPairs',
  'traceFirstCorrespondence','fovSensitivityDiagnostics','buildCalibrationDebug','downloadCalibrationDebug',
  'readFixedIntrinsics','selectCalibrationPairs','buildV1Raw','solveCalibration','solveCalibrationAtFov','solveV1All',
  'solveEightPoint','solveEightPointHartley','solveEightPointHartleyDetailed','hartleyNormalize2D','sampleFrameDiverse','sampleUnique','seededRandom','frameKey',
  'epipolar','recoverPoseFromEssential','recoverPoseBestEffort','triangulateNorm','projectNorm','evaluateStereoModel','refinePoseLM',
  'robustRefineRaw','residualVectorForModel','modelFromParams','rodrigues','veeAngle','normalizedT','rigidTemplate','frameGroups','constrainedResidual','rms',
  'cameraRigAngle','camera2Center','triangulationAngle','residualStats','makeRansacSummary','KForFov','normPt','pixelPt','normObj','pairDebug',
  'handCenter','palmScale2D','median','percentile','clamp','matMul','matT','col','det3','scaleM','addM','eye3','dist3'
];
function geometryRuntimeMissing(){
  return GEOMETRY_PREFLIGHT_FUNCTIONS.filter(name=>{try{return eval('typeof '+name)!=='function'}catch(e){return true}});
}
function assertGeometryRuntime(){
  const missing=geometryRuntimeMissing();
  if(missing.length)throw new Error('Missing calibration runtime: '+missing.join(', '));
}
function makeSyntheticCalibrationPairs(pairCount=36){
  const old=fixedIntrinsics;fixedIntrinsics={dfovA:74,dfovB:74,source:'SYNTHETIC_SMOKE'};
  const Ka=KForFov(1280,720,74),Kb=KForFov(1280,720,74),R=rodrigues([0.04,-0.32,0.03]),t=normalizedT([0.95,0.04,0.18]);
  fixedIntrinsics=old;
  // Synthetic face-like 3D cloud used only by the runtime geometry smoke test.
  const base=Array.from({length:LANDMARK_COUNT},(_,i)=>{
    const u=(i+.5)/LANDMARK_COUNT,ang=i*2.399963229728653;
    const r=.46*Math.sqrt(u),x=.72*r*Math.cos(ang),y=.95*r*Math.sin(ang),z=.06-.18*(x*x/.12+y*y/.20);
    return[x,y,z];
  });
  const project=(K,X)=>({x:(K.fx*X[0]/X[2]+K.cx)/K.w,y:(K.fy*X[1]/X[2]+K.cy)/K.h,z:0});
  const pairs=[];
  for(let f=0;f<pairCount;f++){
    const yaw=-0.26+0.52*(f/(pairCount-1)),pitch=.16*Math.sin(f*.63),roll=.20*Math.cos(f*.37),Rh=rodrigues([pitch,yaw,roll]);
    const C=[-.32+.64*((f%12)/11),-.18+.36*(Math.floor(f/12)/Math.max(1,Math.floor(pairCount/12))),3.0+.42*Math.sin(f*.41)];
    const lmA=[],lmB=[];
    for(const p of base){
      const X=matMul(Rh,p).map((v,i)=>v+C[i]),XB=matMul(R,X).map((v,i)=>v+t[i]);
      lmA.push(project(Ka,X));lmB.push(project(Kb,XB));
    }
    const ts=100000+f*33,delta=(f%5)-2,ca=handCenter(lmA),sa=palmScale2D(lmA);
    pairs.push({a:{landmarks:lmA,width:Ka.w,height:Ka.h,ts,facing:'environment'},b:{landmarks:lmB,width:Kb.w,height:Kb.h,ts:ts+delta,facing:'environment'},rawA:lmA,rawB:lmB,delta:Math.abs(delta),ca,sa,oa:yaw,ob:pitch});
  }
  return pairs
}
function runSyntheticCalibrationSmokeTest(){
  const oldFixed=fixedIntrinsics,oldSummary=lastRansacSummary;
  try{
    fixedIntrinsics={dfovA:74,dfovB:74,source:'SYNTHETIC_SMOKE'};
    const cal=solveCalibration(makeSyntheticCalibrationPairs(42));
    const required=['E','R','t','medianError','medianReprojPx','cheirality','rigAngle'];
    const missing=required.filter(k=>cal[k]==null||(typeof cal[k]==='number'&&!Number.isFinite(cal[k])));
    if(missing.length)throw new Error('Synthetic calibration missing finite result fields: '+missing.join(', '));
    return cal
  }finally{fixedIntrinsics=oldFixed;lastRansacSummary=oldSummary}
}
function runGeometryPreflight(runSmoke=true){
  try{
    assertGeometryRuntime();
    logLine('Geometry runtime: READY');
    if(runSmoke){runSyntheticCalibrationSmokeTest();logLine('Synthetic calibration smoke test: PASS')}
    return true
  }catch(e){
    logLine('SYSTEM ERROR - '+(e.message||e));
    setCalCue('SYSTEM ERROR - '+(e.message||e));
    setPill('calBadge','System error','bad');
    const b=$('calibrateBtn');if(b)b.disabled=true;
    return false
  }
}
function readFixedIntrinsics(){const a=Number($('fovAInput').value),b=Number($('fovBInput').value);if(!Number.isFinite(a)||a<35||a>120||!Number.isFinite(b)||b<35||b>120)throw new Error('FOV must be 35-120 degrees.');fixedIntrinsics={dfovA:a,dfovB:b,source:'NOMINAL_FOV'};$('fovAInput').disabled=$('fovBInput').disabled=true;updateLight('lightIntrinsics','good','NOMINAL');$('intrinsicsBanner').textContent=`Intrinsics: NOMINAL fixed FOV. A ${a.toFixed(1)} deg / B ${b.toFixed(1)} deg diagonal FOV. Principal points at image centre. Distortion assumed zero.`;return fixedIntrinsics}
function solveCalibrationAtFov(pairs,dfovA=74,dfovB=74,allowRough=false){
  pairs=selectCalibrationPairs(pairs,90);
  const raw=[];for(const pair of pairs){const Ka=KForFov(pair.a.width,pair.a.height,dfovA),Kb=KForFov(pair.b.width,pair.b.height,dfovB);for(const i of gnmCalibrationIds(pair.a.landmarks,pair.b.landmarks)){const p1=pair.a.landmarks[i],p2=pair.b.landmarks[i];if(!p1||!p2)continue;const a=normPt(p1,Ka,pair.a.facing),b=normPt(p2,Kb,pair.b.facing);raw.push({a,b,pair,Ka,Kb})}}
  if(raw.length<120)throw new Error('Not enough diverse synchronized face correspondences yet.');
  const row=q=>[q.b[0]*q.a[0],q.b[0]*q.a[1],q.b[0],q.b[1]*q.a[0],q.b[1]*q.a[1],q.b[1],q.a[0],q.a[1],1];
  const rng=seededRandom(raw.length*7919+pairs.length+Math.round(dfovA*13+dfovB*17)),iterations=Math.min(220,100+Math.floor(raw.length/8));let bestE=null,bestIn=[],bestMed=Infinity;
  const thr=allowRough?.0070:.0048;
  for(let it=0;it<iterations;it++){let ids=sampleUnique(raw.length,9,rng),E;try{E=solveEightPoint(ids.map(i=>row(raw[i])))}catch(e){continue}const errs=raw.map(q=>epipolar(E,q.a,q.b)),inliers=[];for(let i=0;i<errs.length;i++)if(errs[i]<thr)inliers.push(i);const med=median(inliers.map(i=>errs[i]));if(inliers.length>bestIn.length||(inliers.length===bestIn.length&&med<bestMed)){bestE=E;bestIn=inliers;bestMed=med}}
  const minRatio=allowRough?.28:.38,minCount=allowRough?55:75;
  if(!bestE||bestIn.length<Math.max(minCount,raw.length*minRatio))throw new Error('No stable epipolar solution from the synchronized samples.');
  const inRaw=bestIn.map(i=>raw[i]),E=solveEightPoint(inRaw.map(row)),pose=recoverPoseFromEssential(E,inRaw,allowRough),P1=[[1,0,0,0],[0,1,0,0],[0,0,1,0]],P2=pose.R.map((r,i)=>[...r,pose.t[i]]);
  const reproj=[],angles=[];let valid3d=0;for(const q of inRaw){const X=triangulateNorm(q.a,q.b,P1,P2);if(!X)continue;const x2=matMul(pose.R,X).map((v,i)=>v+pose.t[i]);if(X[2]<=0||x2[2]<=0)continue;valid3d++;const pa=projectNorm(P1,X),pb=projectNorm(P2,X);const ea=Math.hypot(pa[0]-q.a[0],pa[1]-q.a[1])*q.Ka.fx,eb=Math.hypot(pb[0]-q.b[0],pb[1]-q.b[1])*q.Kb.fx;reproj.push((ea+eb)/2);angles.push(triangulationAngle(X,pose.R,pose.t))}
  const inlierRatio=100*bestIn.length/raw.length,medReproj=median(reproj),medAngle=median(angles),cheirality=100*valid3d/Math.max(1,inRaw.length);
  if(!Number.isFinite(medReproj)||!Number.isFinite(medAngle))throw new Error('Triangulation did not produce a physically consistent camera pose.');
  let geometry=clamp(.34*inlierRatio+.30*clamp(100-medReproj*7,0,100)+.21*clamp(medAngle/8*100,0,100)+.15*cheirality,0,100);
  const score=geometry>=80?'GOOD':geometry>=58?'FAIR':'ROUGH';
  return{E,R:pose.R,t:pose.t,P1,P2,medianError:bestMed,medianReprojPx:medReproj,inlierRatio,medianTriAngle:medAngle,cheirality,score,quality:{geometry},rawCount:raw.length,inlierCount:bestIn.length,dfovA,dfovB,provisional:allowRough};
}
