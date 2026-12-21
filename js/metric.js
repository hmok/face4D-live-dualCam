


function resetLengthHistory(){lengthHistory=[];lengthHistoryKey=''}
function resetLengthGauge(){
  const marker=$('lengthGaugeMeasured'),err=$('lengthGaugeError');if(marker)marker.style.left='50%';if(err){err.style.left='50%';err.style.width='0%'}
  if($('lengthGaugeLow'))$('lengthGaugeLow').textContent='--';if($('lengthGaugeCenter'))$('lengthGaugeCenter').textContent='Target --';if($('lengthGaugeHigh'))$('lengthGaugeHigh').textContent='--';
}
function updateLengthValidationDisplay(measuredMm,targetMm,a,b){
  const errorMm=measuredMm-targetMm,errorPct=Number.isFinite(targetMm)&&targetMm>0?100*errorMm/targetMm:NaN,key=`${a}-${b}-${targetMm.toFixed(3)}-${metricScaleMm?.toFixed(6)}`;
  if(lengthHistoryKey!==key){lengthHistoryKey=key;lengthHistory=[]}
  lengthHistory.push(measuredMm);if(lengthHistory.length>3000)lengthHistory.shift();
  const n=lengthHistory.length,mean=lengthHistory.reduce((x,y)=>x+y,0)/n,sd=n>1?Math.sqrt(lengthHistory.reduce((x,y)=>x+(y-mean)*(y-mean),0)/(n-1)):0;
  $('lengthTestDistance').textContent=`${measuredMm.toFixed(1)} mm`;
  $('lengthTestError').textContent=Number.isFinite(errorPct)?`Live error: ${errorMm>=0?'+':''}${errorMm.toFixed(1)} mm (${errorPct>=0?'+':''}${errorPct.toFixed(1)}%) vs ${targetMm.toFixed(1)} mm`:'Error: enter target length';
  $('lengthStats').textContent=`Running mean ± SD: ${mean.toFixed(1)} ± ${sd.toFixed(1)} mm · n=${n}`;
  const span=Math.max(10,targetMm*.20,Math.abs(errorMm)*1.6,sd*3),lo=Math.max(0,targetMm-span),hi=targetMm+span,pct=v=>clamp((v-lo)/(hi-lo)*100,0,100),tp=pct(targetMm),mp=pct(measuredMm);
  $('lengthGaugeLow').textContent=`${lo.toFixed(0)} mm`;$('lengthGaugeCenter').textContent=`Target ${targetMm.toFixed(1)} mm`;$('lengthGaugeHigh').textContent=`${hi.toFixed(0)} mm`;
  $('lengthGaugeTarget').style.left=tp+'%';$('lengthGaugeMeasured').style.left=mp+'%';$('lengthGaugeError').style.left=Math.min(tp,mp)+'%';$('lengthGaugeError').style.width=Math.abs(mp-tp)+'%';
}

function oneEuroScalar(state,x,t,minCutoff=1.15,beta=.025,dCutoff=1.0){
  if(!state)return{x,lastX:x,lastT:t,dx:0};
  const dt=Math.max(.008,(t-state.lastT)/1000),freq=1/dt,dx=(x-state.lastX)*freq;
  const alphaD=1/(1+freq/(2*Math.PI*dCutoff)),edx=alphaD*dx+(1-alphaD)*(state.dx||0);
  const cutoff=minCutoff+beta*Math.abs(edx),alpha=1/(1+freq/(2*Math.PI*cutoff)),y=alpha*x+(1-alpha)*state.x;
  return{x:y,lastX:x,lastT:t,dx:edx}
}
function oneEuroPoint(i,p,t){
  if(!p)return null;const out=[];
  for(let k=0;k<3;k++){const s=oneEuroScalar(oneEuroBank[i][k],p[k],t);oneEuroBank[i][k]=s;out.push(s.x)}
  return out
}
function dist3(a,b){return a&&b?Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]):NaN}
function captureReferenceBones(pts){
  const m=new Map();for(const [a,b] of RIGID_BONES){const d=dist3(pts[a],pts[b]);if(Number.isFinite(d)&&d>1e-9)m.set(`${a}-${b}`,d)}return m
}
function enforceBoneConsistency(pts){
  if(!referenceBones)return pts;const out=pts.map(p=>p?p.slice():null);let bad=0;
  for(const [a,b] of RIGID_BONES){if(!out[a]||!out[b])continue;const ref=referenceBones.get(`${a}-${b}`),d=dist3(out[a],out[b]);if(!ref||!Number.isFinite(d))continue;
    const ratio=d/ref;if(ratio<.45||ratio>1.75){out[b]=null;bad++}}
  $('boneStatus').textContent=`Bone consistency: ${bad?bad+' outlier link'+(bad>1?'s':''):'stable'}`;return out
}
function applyMetricScale(){
  if(!calibration){$('scaleStatus').textContent='Finish calibration first';return}
  const mm=Number($('knownLenMm').value),a=Number($('scalePointA').value),b=Number($('scalePointB').value);
  if(a<0||b<0||a===b){$('scaleStatus').textContent='Choose two different scale points';return}
  if(!Number.isFinite(mm)||mm<10||mm>500){$('scaleStatus').textContent='Enter a valid 10–500 mm distance';return}
  if(!lastRaw3D?.[a]||!lastRaw3D?.[b]){$('scaleStatus').textContent=`Need landmarks ${a} and ${b} visible in BOTH cameras`;return}
  const d=dist3(lastRaw3D[a],lastRaw3D[b]);if(!Number.isFinite(d)||d<1e-8){$('scaleStatus').textContent='Current 3D distance is invalid';return}
  metricScaleMm=mm/d;referenceBones=captureReferenceBones(lastRaw3D);resetLengthHistory();resetLengthGauge();
  $('scaleStatus').textContent=`SCALE LOCKED ✓ · ${metricScaleMm.toFixed(3)} mm/unit`;
  $('metricDistance').textContent=`Reference ${a} ↔ ${b} = ${mm.toFixed(1)} mm`;
  $('lengthTestCue').textContent='Ready. Choose two test points and move the face around.';
  logLine(`Metric scale locked from landmarks ${a}↔${b}: ${mm.toFixed(1)} mm.`);updateLive3D(true)
}

function updateLive3D(force=false){
  if(!calibration||!lastStereoPair)return;
  const A=lastStereoPair.a,B=lastStereoPair.b;if(!A?.landmarks||!B?.landmarks)return;
  const Ka=KFor(A.width,A.height,calibration.dfovA||62),Kb=KFor(B.width||1280,B.height||720,calibration.dfovB||62),rawPts=[],errs=[],t=now();
  for(let i=0;i<LANDMARK_COUNT;i++){
    if(!gnmUsable(A.landmarks[i])||!gnmUsable(B.landmarks[i])){rawPts.push(null);continue}
    const a=normPt(A.landmarks[i],Ka,A.facing),b=normPt(B.landmarks[i],Kb,B.facing);
    if(calibration.E&&epipolar(calibration.E,a,b)>.018){rawPts.push(null);continue}
    const X=triangulateNorm(a,b,calibration.P1,calibration.P2);if(!X||!X.every(Number.isFinite)||X[2]<=0||matMul(calibration.P2,[...X,1])[2]<=0||triangulationAngle(X,calibration.R,calibration.t)<1.0){rawPts.push(null);continue}
    const pa=projectNorm(calibration.P1,X),pb=projectNorm(calibration.P2,X);
    const err=(Math.hypot(pa[0]-a[0],pa[1]-a[1])*Ka.fx+Math.hypot(pb[0]-b[0],pb[1]-b[1])*Kb.fx)/2;
    errs.push(err);rawPts.push(err<=Math.max(12,calibration.medianReprojPx*2.2)?X:null)
  }
  const candidates=rawPts.filter(Boolean),faceCenter=candidates.length>=10?[0,1,2].map(k=>median(candidates.map(p=>p[k]))):null;
  const radius=faceCenter?gnmQuantile(candidates.map(p=>dist3(p,faceCenter)),.90):NaN;
  let valid=0;const filtered=rawPts.map(p=>{if(!p||!faceCenter||!(radius>1e-9)||dist3(p,faceCenter)>3*radius)return null;valid++;return p});
  $('boneStatus').textContent='Stereo accepted: '+valid+'/'+LANDMARK_COUNT+' points · uncertainty + depth + reprojection';
  const smooth=filtered.map((p,i)=>{if(!p){oneEuroBank[i]=[null,null,null];return null}return oneEuroPoint(i,p,t)});
  lastRaw3D=smooth.map(p=>p?p.slice():null);
  const medErr=median(errs),metric=metricScaleMm!=null;
  if(metric){const sa=Number($('scalePointA')?.value),sb=Number($('scalePointB')?.value);if(smooth[sa]&&smooth[sb])$('metricDistance').textContent=`Scale ref ${sa} ↔ ${sb} live: ${(dist3(smooth[sa],smooth[sb])*metricScaleMm).toFixed(1)} mm`;}
  const lengthA=Number($('lengthPointA')?.value),lengthB=Number($('lengthPointB')?.value),targetMm=Number($('lengthTargetMm')?.value);
  if(metric&&smooth[lengthA]&&smooth[lengthB]){
    const measuredMm=dist3(smooth[lengthA],smooth[lengthB])*metricScaleMm;
    updateLengthValidationDisplay(measuredMm,targetMm,lengthA,lengthB);
    $('lengthTestCue').textContent=`Landmarks ${lengthA} ↔ ${lengthB} · move slowly / pause at test positions`;
  }else if(metric){
    $('lengthTestDistance').textContent='Distance: --';$('lengthTestError').textContent='Error: --';$('lengthTestCue').textContent='Keep both selected landmarks visible in both cameras.';
  }
  if(valid>=10){
    const state=calibration.highConfidence?'LOCKED':calibration.locked?'3D':'INSPECT';
    $('live3dBadge').textContent=`${state} ${valid}/${LANDMARK_COUNT} · ${Number.isFinite(medErr)?medErr.toFixed(1):'--'} px${metric?' · mm':''}`;
    $('live3dBadge').className='live-badge '+(calibration.locked&&medErr<6?'good':'warn');
    draw3D(smooth,force);appendTrajectory(smooth,t)
  }else{clear3DKeepCenter();window.PoseIQFaceCAD?.reset();$('live3dBadge').textContent='3D weak · keep face visible';$('live3dBadge').className='live-badge warn'}
}
