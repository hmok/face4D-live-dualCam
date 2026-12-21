
function oneEuro2D(bank,i,p,t){
  if(!validLandmarkPoint(p))return null;
  if(!bank[i])bank[i]=[null,null];
  let sx=oneEuroScalar(bank[i][0],p.x,t,1.25,.018,1.0),sy=oneEuroScalar(bank[i][1],p.y,t,1.25,.018,1.0);
  if(!sx||!sy||!Number.isFinite(sx.x)||!Number.isFinite(sy.x)){bank[i]=[null,null];sx=oneEuroScalar(null,p.x,t,1.25,.018,1.0);sy=oneEuroScalar(null,p.y,t,1.25,.018,1.0)}
  if(!sx||!sy||!Number.isFinite(sx.x)||!Number.isFinite(sy.x))return null;
  bank[i][0]=sx;bank[i][1]=sy;return{...p,x:sx.x,y:sy.x}
}
function filterLandmarksAtIngestion(lm,bank,t){
  lm=sanitizeLandmarks(lm);if(!lm)return null;
  const out=lm.map((p,i)=>oneEuro2D(bank,i,p,t));
  return validLandmarkArray(out)?out:null
}
function buildV1Raw(pairs){
  if(!fixedIntrinsics)throw new Error('Intrinsics are not fixed.');
  const raw=[];
  for(const pair of pairs){
    // IMPORTANT: pair landmarks are already filtered exactly once at camera-frame ingestion.
    // Calibration is now a pure batch read and never mutates temporal filter state.
    const aa=pair.a,bb=pair.b,Ka=KForFov(aa.width,aa.height,fixedIntrinsics.dfovA),Kb=KForFov(bb.width,bb.height,fixedIntrinsics.dfovB);
    for(const i of gnmCalibrationIds(aa.landmarks,bb.landmarks)){
      const p1=aa.landmarks[i],p2=bb.landmarks[i];if(!p1||!p2)continue;
      raw.push({a:normPt(p1,Ka,aa.facing),b:normPt(p2,Kb,bb.facing),pair,Ka,Kb,index:i});
    }
  }
  return raw
}

function solveV1All(raw){
  assertGeometryRuntime();if(raw.length<100)throw new Error('Not enough synchronized correspondences.');
  const frameCount=new Set(raw.map(frameKey)).size;
  if(frameCount<8)throw new Error('Need more distinct synchronized face poses, not more landmarks from the same pose.');
  const rng=seededRandom(raw.length*1193+frameCount*97+7),iters=Math.min(650,260+Math.floor(raw.length/5));
  let bestFit=null,bestEssential=null,best=[],bestMed=Infinity,bestSample=[];
  // Threshold is in K-normalized camera coordinates. Start tolerant, then robustly tighten after refit.
  const ransacThr=.009;
  for(let it=0;it<iters;it++){
    const ids=sampleFrameDiverse(raw,9,rng);let d;try{d=solveEightPointHartleyDetailed(ids.map(i=>raw[i]))}catch(e){continue}
    const err=raw.map(q=>epipolar(d.Efit,q.a,q.b)),ins=[];for(let i=0;i<err.length;i++)if(err[i]<ransacThr)ins.push(i);
    const med=median(ins.map(i=>err[i]));if(ins.length>best.length||(ins.length===best.length&&med<bestMed)){bestFit=d.Efit;bestEssential=d.Eessential;best=ins;bestMed=med;bestSample=ids}
  }
  lastRansacSummary=makeRansacSummary(raw,best,bestMed,bestSample,bestFit,ransacThr);
  const supportingFrames=new Set(best.map(i=>frameKey(raw[i]))).size;
  if(!bestFit||best.length<60||supportingFrames<8)
    throw new Error(`No stable Essential-matrix inlier set (${best.length}/${raw.length}, ${supportingFrames} supporting frames). Add out-of-plane head rotation and keep both cameras fixed.`);
  let inRaw=best.map(i=>raw[i]),detail=solveEightPointHartleyDetailed(inRaw),Efit=detail.Efit,E=detail.Eessential,errs=inRaw.map(q=>epipolar(Efit,q.a,q.b));
  const med0=median(errs),tight=Math.max(.0025,Math.min(.008,med0*2.8));
  const trimmed=inRaw.filter((q,i)=>errs[i]<=tight);
  if(trimmed.length>=Math.max(48,inRaw.length*.55)){inRaw=trimmed;detail=solveEightPointHartleyDetailed(inRaw);Efit=detail.Efit;E=detail.Eessential;errs=inRaw.map(q=>epipolar(Efit,q.a,q.b))}
  const pose=recoverPoseBestEffort(E,inRaw),P1=[[1,0,0,0],[0,1,0,0],[0,0,1,0]],P2=pose.R.map((r,i)=>[...r,pose.t[i]]);
  const stats=evaluateStereoModel(pose.R,pose.t,inRaw),med=median(errs),inlierRatio=100*inRaw.length/raw.length;
  const geometry=clamp(.40*inlierRatio+.30*clamp(100-med*12000,0,100)+.22*clamp(100-stats.medianReprojPx*5,0,100)+.08*stats.cheirality,0,100);
  lastRansacSummary=makeRansacSummary(raw,best,med,bestSample,Efit,ransacThr,inRaw,detail);
  return{E:Efit,Eessential:E,R:pose.R,t:pose.t,P1,P2,medianError:med,medianReprojPx:stats.medianReprojPx,medianTriAngle:stats.medianTriAngle,cheirality:stats.cheirality,
    geometryFit:geometry,baselineScore:clamp(stats.medianTriAngle/4.5*100,0,100),quality:{geometry},inlierRatio,inRaw,frameCount,
    dfovA:fixedIntrinsics.dfovA,dfovB:fixedIntrinsics.dfovB}
}
function veeAngle(R){
  const tr=clamp((R[0][0]+R[1][1]+R[2][2]-1)/2,-1,1),theta=Math.acos(tr);
  if(theta<1e-9)return[0,0,0];
  const s=2*Math.sin(theta)||1e-9;
  return[(R[2][1]-R[1][2])/s*theta,(R[0][2]-R[2][0])/s*theta,(R[1][0]-R[0][1])/s*theta];
}
function rodrigues(v){
  const th=Math.hypot(...v);if(th<1e-12)return eye3();
  const k=v.map(x=>x/th),K=[[0,-k[2],k[1]],[k[2],0,-k[0]],[-k[1],k[0],0]],K2=matMul(K,K),s=Math.sin(th),c=Math.cos(th);
  return addM(addM(eye3(),scaleM(K,s)),scaleM(K2,1-c));
}
function normalizedT(t){const n=Math.hypot(...t)||1;return t.map(x=>x/n)}
function modelFromParams(p){const R=rodrigues(p.slice(0,3)),t=normalizedT(p.slice(3,6));return{R,t,P1:[[1,0,0,0],[0,1,0,0],[0,0,1,0]],P2:R.map((r,i)=>[...r,t[i]])}}
function robustRefineRaw(raw,E,maxN=84){
  const scored=raw.map(q=>({q,e:epipolar(E,q.a,q.b)})).filter(x=>Number.isFinite(x.e)).sort((a,b)=>a.e-b.e);
  const med=median(scored.map(x=>x.e)),thr=Math.max(.0018,Math.min(.012,med*2.8));
  let good=scored.filter(x=>x.e<=thr).map(x=>x.q);
  if(good.length<36)good=scored.slice(0,Math.min(maxN,scored.length)).map(x=>x.q);
  if(good.length>maxN){const step=good.length/maxN;good=Array.from({length:maxN},(_,i)=>good[Math.floor(i*step)])}
  return good
}
function residualVectorForModel(raw,m){
  const r=[];
  for(const q of raw){
    const X=triangulateNorm(q.a,q.b,m.P1,m.P2);
    if(!X){r.push(.08,.08,.08,.08);continue}
    const pa=projectNorm(m.P1,X),pb=projectNorm(m.P2,X);
    let vals=[pa[0]-q.a[0],pa[1]-q.a[1],pb[0]-q.b[0],pb[1]-q.b[1]];
    const cap=.035;vals=vals.map(v=>clamp(v,-cap,cap));r.push(...vals)
  }
  return r
}
function rms(v){return Math.sqrt(v.reduce((s,x)=>s+x*x,0)/Math.max(1,v.length))}
function frameGroups(raw){const m=new Map();for(const q of raw){const k=q.pair.a.ts+'|'+q.pair.b.ts;if(!m.has(k))m.set(k,[]);m.get(k).push(q)}return[...m.values()].filter(g=>g.length>=8)}
function rigidTemplate(groups,model){const a=new Map();for(const g of groups){const pts=Array(LANDMARK_COUNT).fill(null);for(const q of g){const X=triangulateNorm(q.a,q.b,model.P1,model.P2);if(X)pts[q.index]=X}for(const [i,j] of RIGID_BONES){const d=dist3(pts[i],pts[j]);if(Number.isFinite(d)&&d>1e-8){const k=i+'-'+j;if(!a.has(k))a.set(k,[]);a.get(k).push(d)}}}const o=new Map();for(const [k,v] of a)if(v.length>=3)o.set(k,median(v));return o}
function constrainedResidual(raw,m,bones){return residualVectorForModel(raw,m)}
function refinePoseLM(cal,raw){const used=robustRefineRaw(raw,cal.E,72);if(used.length<32)return cal;const p0=[...veeAngle(cal.R),...normalizedT(cal.t)],init=modelFromParams(p0),bones=rigidTemplate(frameGroups(used),init);let p=p0.slice(),lambda=.002,bestR=constrainedResidual(used,init,bones),best=rms(bestR),accepted=0;for(let it=0;it<8;it++){const eps=[.00015,.00015,.00015,.00025,.00025,.00025],J=Array.from({length:bestR.length},()=>Array(6).fill(0));for(let j=0;j<6;j++){const pp=p.slice();pp[j]+=eps[j];const rr=constrainedResidual(used,modelFromParams(pp),bones);for(let i=0;i<bestR.length;i++)J[i][j]=(rr[i]-bestR[i])/eps[j]}const JT=matT(J),H=matMul(JT,J),g=matMul(JT,bestR);for(let j=0;j<6;j++)H[j][j]+=lambda;let d;try{d=numeric.solve(H,g.map(x=>-x))}catch(e){break}const c=p.map((x,j)=>x+clamp(d[j],-.08,.08)),rr=constrainedResidual(used,modelFromParams(c),bones),cost=rms(rr);if(cost<best){p=c;bestR=rr;best=cost;lambda=Math.max(1e-6,lambda*.4);accepted++}else lambda=Math.min(25,lambda*4.5);if(Math.hypot(...d)<1.5e-5)break}const m=modelFromParams(p),s=evaluateStereoModel(m.R,m.t,raw);if(!Number.isFinite(s.medianReprojPx)||s.medianReprojPx>cal.medianReprojPx*1.05)return{...cal,boneTemplate:bones,refined:false};return{...cal,R:m.R,t:m.t,P1:m.P1,P2:m.P2,medianReprojBefore:cal.medianReprojPx,medianReprojPx:s.medianReprojPx,medianTriAngle:s.medianTriAngle,cheirality:s.cheirality,lmAccepted:accepted,refined:true,boneTemplate:bones}}
function evaluateStereoModel(R,t,raw){
  const P1=[[1,0,0,0],[0,1,0,0],[0,0,1,0]],P2=R.map((r,i)=>[...r,t[i]]),reproj=[],angles=[];let positive=0;
  for(const q of raw){
    const X=triangulateNorm(q.a,q.b,P1,P2);if(!X)continue;
    const x2=matMul(R,X).map((v,i)=>v+t[i]);if(X[2]>0&&x2[2]>0)positive++;
    const pa=projectNorm(P1,X),pb=projectNorm(P2,X);
    const ea=Math.hypot(pa[0]-q.a[0],pa[1]-q.a[1])*q.Ka.fx,eb=Math.hypot(pb[0]-q.b[0],pb[1]-q.b[1])*q.Kb.fx;
    if(Number.isFinite(ea)&&Number.isFinite(eb))reproj.push((ea+eb)/2);
    const a=triangulationAngle(X,R,t);if(Number.isFinite(a))angles.push(a)
  }
  return{medianReprojPx:median(reproj),medianTriAngle:median(angles),cheirality:100*positive/Math.max(1,raw.length)}
}
function cameraRigAngle(R){
  const za=[0,0,1],zb=matMul(matT(R),[0,0,1]),n=Math.hypot(...zb)||1,c=clamp(numeric.dot(za,zb)/n,-1,1);
  return Math.acos(c)*180/Math.PI
}

function solveCalibration(pairs){assertGeometryRuntime();if(!fixedIntrinsics)readFixedIntrinsics();const raw=buildV1Raw(selectCalibrationPairs(pairs,105)),initial=solveV1All(raw);initial.rigAngle=cameraRigAngle(initial.R);const c=refinePoseLM(initial,initial.inRaw||raw);c.rigAngle=cameraRigAngle(c.R);c.baselineScore=clamp(c.medianTriAngle/4.5*100,0,100);const ep=clamp(100-c.medianError*16000,0,100),rp=clamp(100-c.medianReprojPx*6,0,100);c.geometryFit=clamp(.34*(c.inlierRatio||0)+.30*ep+.28*rp+.08*c.cheirality,0,100);c.quality={geometry:c.geometryFit};c.rigSanity=c.rigAngle>=45&&c.rigAngle<=135;c.epipolarPass=(c.inlierRatio||0)>=45&&c.medianError<.0045;c.reprojPass=c.medianReprojPx<3;const [tx,ty,tz]=c.t;c.E=matMul([[0,-tz,ty],[tz,0,-tx],[-ty,tx,0]],c.R);c.medianError=median((c.inRaw||raw).map(q=>epipolar(c.E,q.a,q.b)));c.epipolarPass=c.inlierRatio>=45&&c.medianError<.0045;c.depthPass=c.cheirality>=85&&c.medianTriAngle>=2.5;c.highConfidence=c.rigSanity&&c.epipolarPass&&c.reprojPass&&c.depthPass;c.locked=c.rigSanity&&c.epipolarPass&&c.medianReprojPx<6&&c.depthPass;c.provisional=!c.locked;return c}
function recoverPoseFromEssential(E,raw,allowRough=false){
  const s=numeric.svd(E);let U=s.U,V=s.V;if(det3(U)<0)U=scaleM(U,-1);if(det3(V)<0)V=scaleM(V,-1);
  const W=[[0,-1,0],[1,0,0],[0,0,1]],Wt=matT(W);
  let R1=matMul(matMul(U,W),matT(V)),R2=matMul(matMul(U,Wt),matT(V));
  if(det3(R1)<0)R1=scaleM(R1,-1);if(det3(R2)<0)R2=scaleM(R2,-1);
  const t=col(U,2),candidates=[[R1,t],[R1,t.map(x=>-x)],[R2,t],[R2,t.map(x=>-x)]];
  let best=null,bestCount=-1;
  const subset=raw.filter((_,i)=>i%Math.max(1,Math.floor(raw.length/120))===0).slice(0,140);
  for(const [R,T] of candidates){
    const P2=R.map((r,i)=>[...r,T[i]]);let count=0;
    for(const q of subset){
      const X=triangulateNorm(q.a,q.b,[[1,0,0,0],[0,1,0,0],[0,0,1,0]],P2);if(!X)continue;
      const x2=matMul(R,X).map((v,i)=>v+T[i]);if(X[2]>0&&x2[2]>0)count++
    }
    if(count>bestCount){bestCount=count;best={R,T}}
  }
  if(!best||bestCount<subset.length*(allowRough?.28:.42))throw new Error('Could not recover a physically consistent two-camera pose.');
  return{R:best.R,t:best.T}
}
function recoverPoseBestEffort(E,raw){
  const s=numeric.svd(E);let U=s.U,V=s.V;if(det3(U)<0)U=scaleM(U,-1);if(det3(V)<0)V=scaleM(V,-1);
  const W=[[0,-1,0],[1,0,0],[0,0,1]],Wt=matT(W);
  let R1=matMul(matMul(U,W),matT(V)),R2=matMul(matMul(U,Wt),matT(V));
  if(det3(R1)<0)R1=scaleM(R1,-1);if(det3(R2)<0)R2=scaleM(R2,-1);
  const t=col(U,2),candidates=[[R1,t],[R1,t.map(x=>-x)],[R2,t],[R2,t.map(x=>-x)]];
  let best=null,bestCount=-1,bestSpread=-Infinity;
  const subset=raw.filter((_,i)=>i%Math.max(1,Math.floor(raw.length/110))===0).slice(0,150);
  for(const [R,T] of candidates){
    const P2=R.map((r,i)=>[...r,T[i]]);let count=0;const zs=[];
    for(const q of subset){
      const X=triangulateNorm(q.a,q.b,[[1,0,0,0],[0,1,0,0],[0,0,1,0]],P2);if(!X)continue;
      const x2=matMul(R,X).map((v,i)=>v+T[i]);if(X[2]>0&&x2[2]>0){count++;zs.push(X[2])}
    }
    const spread=zs.length>3?Math.abs(median(zs)):0;
    if(count>bestCount||(count===bestCount&&spread>bestSpread)){bestCount=count;bestSpread=spread;best={R,T}}
  }
  if(!best)throw new Error('Could not decompose the stereo geometry.');
  return{R:best.R,t:best.T,positive:bestCount,total:subset.length}
}
function triangulateNorm(a,b,P1,P2){const A=[P1[0].map((v,j)=>a[0]*P1[2][j]-v),P1[1].map((v,j)=>a[1]*P1[2][j]-v),P2[0].map((v,j)=>b[0]*P2[2][j]-v),P2[1].map((v,j)=>b[1]*P2[2][j]-v)];try{const sv=numeric.svd(A),v=col(sv.V,3),w=v[3];if(Math.abs(w)<1e-9)return null;return[v[0]/w,v[1]/w,v[2]/w]}catch(e){return null}}
function projectNorm(P,X){const q=matMul(P,[...X,1]),z=q[2]||1e-9;return[q[0]/z,q[1]/z]}
function camera2Center(R,t){const Rt=matT(R),v=matMul(Rt,t);return v.map(x=>-x)}
function triangulationAngle(X,R,t){const C2=camera2Center(R,t),r1=X,r2=X.map((v,i)=>v-C2[i]),n1=Math.hypot(...r1),n2=Math.hypot(...r2);if(!n1||!n2)return 0;const c=clamp(numeric.dot(r1,r2)/(n1*n2),-1,1);return Math.acos(c)*180/Math.PI}
function median(a){const b=[...a].filter(Number.isFinite).sort((x,y)=>x-y),n=b.length;return n?b[Math.floor(n/2)]:Infinity}
function percentile(a,p){const b=[...a].filter(Number.isFinite).sort((x,y)=>x-y),n=b.length;if(!n)return Infinity;return b[clamp(Math.floor((n-1)*p),0,n-1)]}
function residualStats(errs,fx=900){return{min:percentile(errs,0),p10:percentile(errs,.10),p25:percentile(errs,.25),median:percentile(errs,.50),p75:percentile(errs,.75),p90:percentile(errs,.90),max:percentile(errs,1),medianPxApprox:percentile(errs,.50)*fx,p90PxApprox:percentile(errs,.90)*fx}}
function makeRansacSummary(raw,best,bestMed,bestSample,E,ransacThr,finalRaw=null,detail=null){
  const fx=median(raw.map(q=>(q.Ka?.fx+q.Kb?.fx)/2)),errs=E?raw.map(q=>epipolar(E,q.a,q.b)):[];
  const frames=new Set(best.map(i=>frameKey(raw[i]))),sample=(bestSample||[]).map(i=>({index:i,frame:frameKey(raw[i]),landmark:raw[i].index,center:raw[i].pair?.ca,scale:raw[i].pair?.sa,delta:raw[i].pair?.delta}));
  return{rawCount:raw.length,frameCount:new Set(raw.map(frameKey)).size,bestInlierCount:best.length,bestInlierRatio:100*best.length/Math.max(1,raw.length),supportingFrameCount:frames.size,bestMedianResidual:bestMed,thresholdNorm:ransacThr,thresholdPxApprox:ransacThr*fx,residuals:residualStats(errs,fx),sample,finalCount:finalRaw?.length||0,projectionMedianShift:detail?.projectionMedianShift||null,singularValuesBeforeProjection:detail?.singularValuesBefore||null}
}
