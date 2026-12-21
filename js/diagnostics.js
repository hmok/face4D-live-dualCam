function setBar(id,outId,v){v=clamp(v,0,100);const b=$(id),o=$(outId);b.style.width=v.toFixed(0)+'%';b.style.background=v>=85?'var(--mint)':v>=55?'var(--warn)':'var(--danger)';o.textContent=Math.round(v)+'%'}
function setCalCue(text,good=false){$('calCue').textContent=text;$('calCue').className='cue '+(good?'good':'')}
function rangeScore(values,target){if(values.length<2)return 0;return clamp((Math.max(...values)-Math.min(...values))/target*100,0,100)}
function gridCoverage(pairs){const bins=new Set();for(const p of pairs){const c=p.ca||handCenter(p.a.landmarks);const x=clamp(Math.floor(c.x*4),0,3),y=clamp(Math.floor(c.y*3),0,2);bins.add(x+','+y)}return clamp(bins.size/8*100,0,100)}
function palmOrientationCue(lm){
  const s=robustFaceStats(lm);if(!s||s.w<=0||s.h<=0)return null;
  let xx=0,yy=0,xy=0;const cx=gnmQuantile(s.pts.map(p=>p.x),.5),cy=gnmQuantile(s.pts.map(p=>p.y),.5);
  for(const p of s.pts){const x=p.x-cx,y=p.y-cy;xx+=x*x;yy+=y*y;xy+=x*y}
  // Principal-axis orientation is a distribution cue, not an anatomical head angle.
  return {angle:Math.atan2(2*xy,xx-yy),aspect:s.w/s.h,spread:Math.hypot(cx-s.x,cy-s.y)/s.w}
}
function circularRangeDeg(values){const a=values.filter(Number.isFinite).map(v=>(v%(Math.PI*2)+Math.PI*2)%(Math.PI*2)).sort((x,y)=>x-y);if(a.length<2)return 0;let gap=0;for(let i=0;i<a.length;i++){const next=i===a.length-1?a[0]+Math.PI*2:a[i+1];gap=Math.max(gap,next-a[i])}return (Math.PI*2-gap)*180/Math.PI}
function orientationDiversity(pairs){const o=pairs.map(p=>p.orientA||palmOrientationCue(p.a.landmarks)).filter(Boolean);if(o.length<2)return 0;const rot=clamp(circularRangeDeg(o.map(x=>x.angle))/55*100,0,100),aspect=rangeScore(o.map(x=>x.aspect),.20),spread=rangeScore(o.map(x=>x.spread),.35);return clamp(.46*rot+.32*aspect+.22*spread,0,100)}
function computeCoverage(){const xs=calPairs.map(p=>(p.ca||handCenter(p.a.landmarks)).x),ys=calPairs.map(p=>(p.ca||handCenter(p.a.landmarks)).y),sizes=calPairs.map(p=>p.sa||palmScale2D(p.a.landmarks)),deltas=calPairs.map(p=>p.delta);const x=rangeScore(xs,.42),y=rangeScore(ys,.34),z=rangeScore(sizes,.11),grid=gridCoverage(calPairs),sync=deltas.length?clamp(100-median(deltas)*1.7,0,100):0,orient=orientationDiversity(calPairs);return{x,y,z,grid,sync,orient}}
// Workspace-coverage gate for calibration completion. This is intentionally separate from
// the stereo solver: it decides when enough of the shared usable volume has been sampled,
// without changing Essential-matrix estimation, refinement, triangulation, or live 3D.
const CAL_COVERAGE_REQUIREMENTS=Object.freeze({x:60,y:60,z:55,grid:55,orient:55,sync:60,minPairs:16});
function calibrationCoverageGate(c=computeCoverage(),pairCount=calPairs.length){
  const r=CAL_COVERAGE_REQUIREMENTS;
  const checks={
    x:Number.isFinite(c?.x)&&c.x>=r.x,
    y:Number.isFinite(c?.y)&&c.y>=r.y,
    z:Number.isFinite(c?.z)&&c.z>=r.z,
    grid:Number.isFinite(c?.grid)&&c.grid>=r.grid,
    orient:Number.isFinite(c?.orient)&&c.orient>=r.orient,
    sync:Number.isFinite(c?.sync)&&c.sync>=r.sync,
    pairs:Number.isFinite(pairCount)&&pairCount>=r.minPairs
  };
  return{ready:Object.values(checks).every(Boolean),checks,requirements:r,coverage:c,pairCount};
}
function calibrationCoverageCue(g){
  if(!g.checks.pairs)return 'Keep moving slowly so PoseIQ can collect more synchronized views.';
  if(!g.checks.x)return 'Move the face farther LEFT and RIGHT across the shared workspace.';
  if(!g.checks.y)return 'Move the face HIGHER and LOWER across the shared workspace.';
  if(!g.checks.z)return 'Move the face CLOSER, then FARTHER away to cover more depth.';
  if(!g.checks.orient)return 'Tilt and rotate the head through different orientations while keeping it visible in both cameras.';
  if(!g.checks.grid)return 'Sweep through more of the shared camera area, including the outer parts you plan to measure in.';
  if(!g.checks.sync)return 'Move a little more slowly while PoseIQ tightens camera timing.';
  return 'Workspace coverage is ready. Hold the face visible while PoseIQ confirms geometry.';
}
function gate(kind,label,detail,rec=''){return `${label} ${kind}${detail?' - '+detail:''}${rec?`\n  Recommendation: ${rec}`:''}`}
function updateGateDiagnostics(){
  const c=calMetrics||computeCoverage(),cal=calibration,lines=[];
  if(inputMode==='video'){
    lines.push(gate(videoHandsA&&videoHandsB?'PASS':'WAIT','SOURCE',videoHandsA&&videoHandsB?'Two uploaded videos loaded':'waiting for Video A + Video B','Choose both synchronized video files.'));
    lines.push(gate((lastStereoPair?.delta??999)<=40?'PASS':lastStereoPair?'WARN':'WAIT','SYNC',lastStereoPair?`local playback pair ${Math.round(lastStereoPair.delta)} ms`:'waiting for paired video landmarks',(lastStereoPair?.delta??0)>40?'Use videos recorded from synchronized cameras and keep playback aligned.':''));
  }else{
    lines.push(gate(conn?.open?'PASS':'WAIT','CONNECTION',conn?.open?'Camera B data channel open':'Camera B not connected','Open Camera A, scan the QR/link with Camera B.'));
    lines.push(gate(clockReady?(c.sync>=60?'PASS':'WARN'):'WAIT','SYNC',clockReady?`offset ${Math.round(clockOffset)} ms, RTT ${Math.round(clockRTT)} ms, pair median ${$('pairDelta')?.textContent||'--'}`:'waiting for clock samples',clockReady&&c.sync<60?'Move more slowly or reduce device processing load.':''));
  }
  lines.push(gate(fixedIntrinsics?'PASS':'WAIT','INTRINSICS',fixedIntrinsics?`NOMINAL fixed FOV A ${fixedIntrinsics.dfovA} / B ${fixedIntrinsics.dfovB}`:'not frozen','Start calibration to freeze nominal intrinsics.'));
  lines.push(gate(c.orient>=55&&c.grid>=55&&calPairs.length>=12?'PASS':calPairs.length?'WARN':'WAIT','KEYFRAME DIVERSITY',`${calPairs.length} pairs, coverage ${Math.round(c.grid)}%, orientation ${Math.round(c.orient)}%`,c.orient<55?'Tilt and rotate the head out of plane, including toward Camera B.':''));
  lines.push(gate(cal?(cal.epipolarPass?'PASS':'WARN'):'WAIT','ESSENTIAL INLIERS',cal?`${(cal.inlierRatio||0).toFixed(0)}% inliers`:'waiting for solve',cal&&!cal.epipolarPass?'Add diverse synchronized poses and keep both cameras fixed.':''));
  lines.push(gate(cal?(cal.medianError<.0045?'PASS':'WARN'):'WAIT','EPIPOLAR ERROR',cal?cal.medianError.toFixed(4):'waiting for solve'));
  lines.push(gate(cal?(cal.cheirality>=70?'PASS':'WARN'):'WAIT','CHEIRALITY',cal?`${cal.cheirality.toFixed(0)}% positive depth`:'waiting for solve'));
  lines.push(gate(cal?(cal.medianReprojBefore<6?'PASS':'WARN'):'WAIT','REPROJECTION BEFORE REFINE',cal&&Number.isFinite(cal.medianReprojBefore)?`${cal.medianReprojBefore.toFixed(1)} px`:'not available'));
  lines.push(gate(cal?(cal.medianReprojPx<6?'PASS':'WARN'):'WAIT','REPROJECTION AFTER REFINE',cal?`${cal.medianReprojPx.toFixed(1)} px`:'waiting for solve'));
  lines.push(gate(cal?(cal.rigSanity?'PASS':'FAIL'):'WAIT','RIG ANGLE',cal&&Number.isFinite(cal.rigAngle)?`${cal.rigAngle.toFixed(1)} deg`:'waiting for solve',cal&&!cal.rigSanity?'Check camera placement and recalibrate with fixed cameras.':''));
  lines.push(gate(cal?(cal.medianTriAngle>=2.5?'PASS':'WARN'):'WAIT','TRIANGULATION ANGLE',cal&&Number.isFinite(cal.medianTriAngle)?`${cal.medianTriAngle.toFixed(1)} deg`:'waiting for solve',cal&&cal.medianTriAngle<2.5?'Increase camera baseline or move through more depth.':''));
  lines.push(gate(cal?(cal.depthPass?'PASS':'WARN'):'WAIT','DEPTH GEOMETRY',cal?`${cal.cheirality.toFixed(0)}% positive depth · ${cal.medianTriAngle.toFixed(1)}° median ray angle`:'waiting for stable 3D'));
  setTextIfChanged('gateList',lines.join('\n'))
}
function compactLm(lm){return CAL_LANDMARKS.map(i=>lm?.[i]?{i,x:lm[i].x,y:lm[i].y,z:lm[i].z}:null)}
function pixelPt(p,K){return p?{u:p.x*K.w,v:p.y*K.h}:null}
function normObj(p,K,facing){const n=p?normPt(p,K,facing):null;return n?{x:n[0],y:n[1]}:null}
function traceFirstCorrespondence(){
  if(!calPairs.length||!fixedIntrinsics)return null;
  const pair=calPairs[0],idx=gnmCalibrationIds(pair.a.landmarks,pair.b.landmarks)[0],Ka=KForFov(pair.a.width,pair.a.height,fixedIntrinsics.dfovA),Kb=KForFov(pair.b.width,pair.b.height,fixedIntrinsics.dfovB);
  const raw=buildV1Raw(selectCalibrationPairs(calPairs,105)),q=raw[0];
  let hartley=null;if(raw.length>=8){const n1=hartleyNormalize2D(raw.map(r=>r.a)),n2=hartleyNormalize2D(raw.map(r=>r.b));hartley={a:{x:n1.pts[0][0],y:n1.pts[0][1]},b:{x:n2.pts[0][0],y:n2.pts[0][1]}}}
  return{pairIndex:0,landmark:idx,cameraA:{raw:pair.rawA?.[idx]||null,calibrated:pair.a.landmarks[idx]||null,pixel:pixelPt(pair.a.landmarks[idx],Ka),normalized:normObj(pair.a.landmarks[idx],Ka,pair.a.facing)},cameraB:{raw:pair.rawB?.[idx]||null,calibrated:pair.b.landmarks[idx]||null,pixel:pixelPt(pair.b.landmarks[idx],Kb),normalized:normObj(pair.b.landmarks[idx],Kb,pair.b.facing)},hartley,epipolarResidual:calibration?.E&&q?epipolar(calibration.E,q.a,q.b):null,geometryMirroringPolicy:'PoseIQ tracking source coordinates are used directly; display/canvas mirroring is separate and not applied to stereo geometry.'}
}
function pairDebug(p,i){
  const Ka=fixedIntrinsics?KForFov(p.a.width,p.a.height,fixedIntrinsics.dfovA):null,Kb=fixedIntrinsics?KForFov(p.b.width,p.b.height,fixedIntrinsics.dfovB):null;
  return{index:i,hostTs:p.a.ts,remoteHostTs:p.b.ts,remoteDeviceTs:p.b.remoteTs||null,deltaMs:p.delta,cameraA:{width:p.a.width,height:p.a.height,facing:p.a.facing,handedness:p.a.handedness||null,raw:compactLm(p.rawA),calibrated:compactLm(p.a.landmarks),normalized:Ka?CAL_LANDMARKS.map(k=>normObj(p.a.landmarks[k],Ka,p.a.facing)):null},cameraB:{width:p.b.width,height:p.b.height,facing:p.b.facing,handedness:p.b.handedness||null,raw:compactLm(p.rawB),calibrated:compactLm(p.b.landmarks),normalized:Kb?CAL_LANDMARKS.map(k=>normObj(p.b.landmarks[k],Kb,p.b.facing)):null},centerA:p.ca,centerB:p.cb,scaleA:p.sa,scaleB:p.sb,orientationA:p.orientA,orientationB:p.orientB}
}
function fovSensitivityDiagnostics(){
  if(calPairs.length<12)return[];
  const old=fixedIntrinsics,lastSummary=lastRansacSummary,vals=[60,70,74,80,90],out=[];
  for(const a of vals)for(const b of vals){
    try{fixedIntrinsics={dfovA:a,dfovB:b,source:'FOV_DIAGNOSTIC'};const raw=buildV1Raw(selectCalibrationPairs(calPairs,105)),cal=solveV1All(raw);cal.rigAngle=cameraRigAngle(cal.R);out.push({fovA:a,fovB:b,bestInlierRatio:cal.inlierRatio,bestInlierCount:cal.inRaw?.length||0,medianEpipolarPx:cal.medianError*median(raw.map(q=>(q.Ka.fx+q.Kb.fx)/2)),rigAngle:cal.rigAngle,cheirality:cal.cheirality,reprojectionPx:cal.medianReprojPx,triangulationAngle:cal.medianTriAngle,error:null})}
    catch(e){
      const s=lastRansacSummary;out.push({fovA:a,fovB:b,bestInlierRatio:s?.bestInlierRatio||0,bestInlierCount:s?.bestInlierCount||0,medianEpipolarPx:s?.residuals?.medianPxApprox||null,thresholdPx:s?.thresholdPxApprox||null,error:String(e.message||e)})
    }
  }
  fixedIntrinsics=old;lastRansacSummary=lastSummary;return out
}
function buildCalibrationDebug(){
  const selected=selectCalibrationPairs(calPairs,105);
  return{schema:'poseiq.2camcal.debug.gnm729.v2',landmarkSchema:GNM_SCHEMA,createdAt:new Date().toISOString(),role:ROLE,room:mainRoom,appVersion:'v7.5-essential-diagnostics',cameraA:{videoWidth:$('videoA')?.videoWidth||0,videoHeight:$('videoA')?.videoHeight||0,track:streamA?.getVideoTracks?.()[0]?.getSettings?.()||null},cameraB:remoteMeta,clock:{offsetMs:clockOffset,rttMs:clockRTT,ready:clockReady},intrinsics:fixedIntrinsics,counts:{acceptedPairs:calPairs.length,rejectedPairs:calRejected,selectedPairs:selected.length,correspondences:calPairs.reduce((n,p)=>n+gnmCalibrationIds(p.a.landmarks,p.b.landmarks).length,0)},coverage:calMetrics,latestProvisionalFailure:lastProvisionalFailure,ransac:lastRansacSummary,fovSensitivity:fovSensitivityDiagnostics(),calibration:calibration?{medianError:calibration.medianError,medianReprojPx:calibration.medianReprojPx,medianReprojBefore:calibration.medianReprojBefore||null,inlierRatio:calibration.inlierRatio,rigAngle:calibration.rigAngle,medianTriAngle:calibration.medianTriAngle,cheirality:calibration.cheirality,locked:calibration.locked,highConfidence:calibration.highConfidence,E:calibration.E,Eessential:calibration.Eessential||null,R:calibration.R,t:calibration.t}:null,firstCorrespondenceTrace:traceFirstCorrespondence(),pairs:calPairs.map(pairDebug),notes:{orientation:'videoWidth/videoHeight and PoseIQ tracking normalized source coordinates are exported separately from CSS object-fit display coordinates.',mirroring:'No geometry flip is currently applied for facingMode. If this export shows mirrored physical correspondence, fix source-coordinate conversion once rather than canvas display.'}}
}
function downloadCalibrationDebug(){
  try{const data=buildCalibrationDebug(),blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`poseiq-2camcal-debug-${Date.now()}.json`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);logLine('Calibration debug JSON exported.')}
  catch(e){logLine('Debug export failed: '+e.message)}
}
