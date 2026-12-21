function poseiqDefaultExperimentConfig(){
  return{name:'baseline-v754',intrinsics:{dfovA:74,dfovB:74},pairing:{maxDeltaMs:40},ransac:{threshold:0.009},filtering:{pre2D:true,post3D:'one-euro'}}
}
function poseiqMergeConfig(base,override){
  const out=JSON.parse(JSON.stringify(base||{}));
  for(const [k,v] of Object.entries(override||{})){
    if(v&&typeof v==='object'&&!Array.isArray(v))out[k]=poseiqMergeConfig(out[k]||{},v);
    else out[k]=v
  }
  return out
}
function replayConfigForSession(session,config={}){
  const merged=poseiqMergeConfig(poseiqDefaultExperimentConfig(),config);
  merged.intrinsics=merged.intrinsics||{};
  merged.intrinsics.dfovA=Number(merged.intrinsics.dfovA??session?.assumptions?.dfovA??74);
  merged.intrinsics.dfovB=Number(merged.intrinsics.dfovB??session?.assumptions?.dfovB??74);
  return merged
}
function replaySetIntrinsics(session,config){
  const c=replayConfigForSession(session,config);
  fixedIntrinsics={dfovA:c.intrinsics.dfovA,dfovB:c.intrinsics.dfovB,source:'REPLAY_CONFIG'};
  return c
}
function createPoseiqReplaySource(session,options={}){
  const mode=(options.mode||'FAST').toUpperCase(),pairs=poseiqPairsFromSession(session);
  let stopped=false;
  const emit=options.onPair||function(){};
  return{
    mode,
    pairs,
    stop(){stopped=true},
    async start(){
      const t0=pairs[0]?.a?.ts||0,wall0=now();
      for(const pair of pairs){
        if(stopped)break;
        if(mode==='REALTIME'){
          const wait=Math.max(0,(pair.a.ts-t0)-(now()-wall0));
          if(wait)await new Promise(resolve=>setTimeout(resolve,wait))
        }
        emit(pair)
      }
      return{emitted:stopped?0:pairs.length,stopped}
    }
  }
}
function reconstructReplayFrame(pair,cal){
  const Ka=KForFov(pair.a.width,pair.a.height,cal.dfovA||fixedIntrinsics.dfovA),Kb=KForFov(pair.b.width,pair.b.height,cal.dfovB||fixedIntrinsics.dfovB);
  const P1=cal.P1,P2=cal.P2,out=Array(LANDMARK_COUNT).fill(null),residuals=Array(LANDMARK_COUNT).fill(null);
  for(let i=0;i<LANDMARK_COUNT;i++){
    const la=pair.a.landmarks[i],lb=pair.b.landmarks[i];if(!gnmUsable(la)||!gnmUsable(lb))continue;
    const a=normPt(la,Ka,pair.a.facing),b=normPt(lb,Kb,pair.b.facing),X=triangulateNorm(a,b,P1,P2);if(!X||!X.every(Number.isFinite)||X[2]<=0||matMul(P2,[...X,1])[2]<=0||triangulationAngle(X,cal.R,cal.t)<1)continue;
    const pa=projectNorm(P1,X),pb=projectNorm(P2,X),ea=Math.hypot(pa[0]-a[0],pa[1]-a[1])*Ka.fx,eb=Math.hypot(pb[0]-b[0],pb[1]-b[1])*Kb.fx;
    const err=(ea+eb)/2;if(!Number.isFinite(err)||err>Math.max(12,cal.medianReprojPx*2.2))continue;out[i]=X;residuals[i]=err
  }
  return{points:out,residuals}
}
function meanStd(values){
  const v=values.filter(Number.isFinite);if(!v.length)return{mean:null,std:null,cvPct:null,count:0};
  const mean=v.reduce((s,x)=>s+x,0)/v.length,std=Math.sqrt(v.reduce((s,x)=>s+(x-mean)*(x-mean),0)/v.length);
  return{mean,std,cvPct:mean?100*std/Math.abs(mean):null,count:v.length}
}
function replayReconstructionMetrics(pairs,cal,session){
  const frames=pairs.map(p=>reconstructReplayFrame(p,cal)),validByLandmark=[],reprojByLandmark=[],disp=[];
  for(let i=0;i<LANDMARK_COUNT;i++){
    const valid=frames.filter(f=>f.points[i]).length;
    validByLandmark.push({landmark:i,validPct:100*valid/Math.max(1,frames.length),missingPct:100*(frames.length-valid)/Math.max(1,frames.length)});
    reprojByLandmark.push({landmark:i,...meanStd(frames.map(f=>f.residuals[i]))});
  }
  for(let f=1;f<frames.length;f++)for(let i=0;i<LANDMARK_COUNT;i++)if(frames[f-1].points[i]&&frames[f].points[i])disp.push(dist3(frames[f-1].points[i],frames[f].points[i]));
  const boneRows=[];
  for(const [a,b] of RIGID_BONES){
    const lengths=frames.map(f=>dist3(f.points[a],f.points[b]));
    boneRows.push({bone:`${a}-${b}`,...meanStd(lengths)})
  }
  const boneCv=meanStd(boneRows.map(b=>b.cvPct));
  const stationary=[];
  for(const interval of session.intervals||[]){
    if(interval.type!=='stationary')continue;
    const pts=[];
    for(let i=0;i<frames.length;i++){
      const ts=pairs[i].a.ts;if(Number.isFinite(interval.startTs)&&ts<interval.startTs)continue;if(Number.isFinite(interval.endTs)&&ts>interval.endTs)continue;
      const valid=frames[i].points.filter(Boolean);if(!valid.length)continue;
      pts.push([0,1,2].map(k=>valid.reduce((s,p)=>s+p[k],0)/valid.length))
    }
    const sx=meanStd(pts.map(p=>p[0])).std,sy=meanStd(pts.map(p=>p[1])).std,sz=meanStd(pts.map(p=>p[2])).std;
    stationary.push({label:interval.label||'stationary',units:'arbitrary stereo units',sigmaX:sx,sigmaY:sy,sigmaZ:sz,sigma3D:[sx,sy,sz].every(Number.isFinite)?Math.sqrt(sx*sx+sy*sy+sz*sz):null,count:pts.length})
  }
  return{frames:frames.length,landmarks:validByLandmark,reprojectionByLandmark:reprojByLandmark,validReconstructionPct:meanStd(validByLandmark.map(x=>x.validPct)).mean,medianReprojectionResidualPx:median(frames.flatMap(f=>f.residuals).filter(Number.isFinite)),frameToFrameDisplacement:meanStd(disp),missingOutlierPct:meanStd(validByLandmark.map(x=>x.missingPct)).mean,bones:boneRows,medianBoneCvPct:median(boneRows.map(b=>b.cvPct)),boneCvSummary:boneCv,stationary}
}
function replayCalibrationSummary(cal,pairs){
  return{success:!!cal,acceptedPairCount:pairs.length,rejectedPairCount:0,correspondenceCount:pairs.reduce((n,p)=>n+gnmCalibrationIds(p.a.landmarks,p.b.landmarks).length,0),inlierRatio:cal?.inlierRatio??null,medianEpipolarError:cal?.medianError??null,medianReprojectionBeforePx:cal?.medianReprojBefore??null,medianReprojectionAfterPx:cal?.medianReprojPx??null,cheirality:cal?.cheirality??null,medianTriangulationAngleDeg:cal?.medianTriAngle??null,estimatedRigAngleDeg:cal?.rigAngle??null,geometryScore:cal?.geometryFit??null,baselineScore:cal?.baselineScore??null,locked:!!cal?.locked,provisional:!!cal?.provisional,highConfidence:!!cal?.highConfidence}
}
function evaluateReplaySession(session,config={}){
  validatePoseiqSession(session);
  const cfg=replaySetIntrinsics(session,config),pairs=poseiqPairsFromSession(session);
  const started=now();let cal=null,error=null;
  try{cal=solveCalibration(pairs)}catch(e){error=e.message||String(e)}
  const runtimeMs=now()-started,tracking=cal?replayReconstructionMetrics(pairs,cal,session):null;
  return{schema:'poseiq.experiment-result.v1',dataset:session.sessionId,experiment:cfg.name||'unnamed',parameters:cfg,calibration:{...replayCalibrationSummary(cal,pairs),error},tracking:tracking?{validReconstructionPct:tracking.validReconstructionPct,medianReprojectionResidualPx:tracking.medianReprojectionResidualPx,missingOutlierPct:tracking.missingOutlierPct,landmarks:tracking.landmarks,reprojectionByLandmark:tracking.reprojectionByLandmark}:null,stability:tracking?{medianBoneCvPct:tracking.medianBoneCvPct,bones:tracking.bones,stationary:tracking.stationary,units:'arbitrary stereo units'}:null,accuracy:{units:'arbitrary stereo units',groundTruth:session.groundTruth||null,externalAccuracyAvailable:false},runtime:{mode:'FAST',frames:pairs.length,runtimeMs}}
}
