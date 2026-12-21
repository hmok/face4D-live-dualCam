const remotePairQueue=[];
const calRejectReasons={delta:0,speed:0,scale:0,duplicate:0,rate:0};let calRejectLogAt=0;
function noteCalReject(reason){try{calRejectReasons[reason]=(calRejectReasons[reason]||0)+1;calRejected++;const el=$('rejectCount');if(el)el.textContent=calRejected;const t=now();if(calibrating&&t-calRejectLogAt>=5000){calRejectLogAt=t;logLine(`Calibration pairs: accepted ${calPairs.length}, rejected ${calRejected} (delta ${calRejectReasons.delta}, speed ${calRejectReasons.speed}, scale ${calRejectReasons.scale}, duplicate ${calRejectReasons.duplicate}, rate ${calRejectReasons.rate})`)}}catch(e){}}
function interpLm(a,b,k){return a.map((p,i)=>{const q=b[i]||p;return{x:p.x+(q.x-p.x)*k,y:p.y+(q.y-p.y)*k,z:(p.z||0)+((q.z||0)-(p.z||0))*k}})}
function interpolateAFrame(ts){
  // Main-tracked B only. Any error -> null -> exact v2.4 nearest behaviour.
  try{
    let lo=null,hi=null;
    for(const a of localBuffer){if(a.ts<=ts&&(!lo||a.ts>lo.ts))lo=a;if(a.ts>=ts&&(!hi||a.ts<hi.ts))hi=a}
    if(!lo||!hi||hi.ts-lo.ts>250||!handFinite(lo.landmarks)||!handFinite(hi.landmarks))return null;
    if(lo===hi)return{...lo,interpolated:true,bracketGap:0};
    const k=(ts-lo.ts)/(hi.ts-lo.ts);
    const frame={...lo,ts,landmarks:interpLm(lo.landmarks,hi.landmarks,k),interpolated:true,bracketGap:hi.ts-lo.ts};
    if(lo.calLandmarks&&hi.calLandmarks)frame.calLandmarks=interpLm(lo.calLandmarks,hi.calLandmarks,k);
    return handFinite(frame.landmarks)?frame:null;
  }catch(e){return null}
}
function pairRemoteFrame(d){
  if(!clockReady||!handFinite(d.landmarks))return;
  remotePairQueue.push({d,ts:d.ts-clockOffset,arrival:now()});
  if(remotePairQueue.length>12)remotePairQueue.shift();
  flushRemotePairs();
}
function flushRemotePairs(){
  while(remotePairQueue.length&&localBuffer.length){
    const q=remotePairQueue[0],latest=localBuffer[localBuffer.length-1];
    if(latest.ts<q.ts&&now()-q.arrival<200)return;
    remotePairQueue.shift();let best=null,delta=Infinity;
    for(const a of localBuffer){const dd=Math.abs(a.ts-q.ts);if(dd<delta){delta=dd;best=a}}
    const d=q.d;
    let interp=null;
    if(d.mainTracked){try{interp=interpolateAFrame(q.ts)}catch(e){interp=null}}
    if(interp){best=interp}
    else if(!best||delta>40||!handFinite(best.landmarks)){if(calibrating)noteCalReject('delta');continue}
    const stereoB={ts:q.ts,remoteTs:d.ts,landmarks:cloneLm(d.landmarks),calLandmarks:cloneLm(d.calLandmarks)||cloneLm(d.landmarks),width:d.width,height:d.height,facing:d.facing};
    ingestStereoPair(best,stereoB,delta,d.ts,interp?{interpolated:true,bracketGap:interp.bracketGap}:null);
  }
}
function ingestStereoPair(best,stereoB,delta,uniqueKey,opts){
  if((delta>40&&!opts?.interpolated)||!best?.landmarks||!stereoB?.landmarks||!handFinite(best.landmarks)||!handFinite(stereoB.landmarks))return;
  lastStereoPair={a:{...best,landmarks:best.landmarks},b:{...stereoB,landmarks:stereoB.landmarks},delta,interpolated:!!opts?.interpolated,bracketGap:opts?.bracketGap??null};$('pairDelta').textContent=(calPairs.length?Math.round(median(calPairs.slice(-40).map(p=>p.delta))):Math.round(delta))+' ms';
  markRate(stereoPairTimes);updateTrackingTelemetry();
  if(calibration)updateLive3D();
  if(!calibrating)return;
  if(uniqueKey===lastPairRemoteTs)return;lastPairRemoteTs=uniqueKey;
  const strictLimit=clockRTT>90?48:40;
  if(delta>strictLimit&&!opts?.interpolated){noteCalReject('delta');updateCalibrationMetrics();return}
  if(best.ts-lastAcceptedPairAt<65){noteCalReject('rate');return}
  const bestCal=calibrationPacketForExperiment(best),stereoBCal=calibrationPacketForExperiment(stereoB);
  const ca=handCenter(bestCal.landmarks),cb=handCenter(stereoBCal.landmarks),sa=palmScale2D(bestCal.landmarks),sb=palmScale2D(stereoBCal.landmarks);
  if(sa<.035||sb<.035||sa>.55||sb>.55){noteCalReject('scale');return}
  if(calPairs.length){const prev=calPairs[calPairs.length-1],pc=handCenter(prev.a.landmarks),dt=Math.max(.03,(best.ts-prev.a.ts)/1000),speed=Math.hypot(ca.x-pc.x,ca.y-pc.y)/dt;if(speed>1.35){noteCalReject('speed');setCalCue(inputMode==='video'?'Video motion is too fast here for a reliable synchronized calibration pair.':'Move more slowly so both cameras observe the same head position.');return}}
  // Avoid flooding the solver with nearly identical frames.
  if(calPairs.length){const prev=calPairs[calPairs.length-1],pc=handCenter(prev.a.landmarks),ps=palmScale2D(prev.a.landmarks);if(Math.hypot(ca.x-pc.x,ca.y-pc.y)<.008&&Math.abs(sa-ps)<.004&&best.ts-prev.a.ts<180){noteCalReject('duplicate');return}}
  lastAcceptedPairAt=best.ts;
  calPairs.push({interpolated:!!opts?.interpolated,bracketGap:opts?.bracketGap??null,a:bestCal,b:stereoBCal,rawA:cloneLm(best.landmarks),rawB:cloneLm(stereoB.landmarks),delta,ca,cb,sa,sb,orientA:palmOrientationCue(bestCal.landmarks),orientB:palmOrientationCue(stereoBCal.landmarks)});
  $('pairCount').textContent=calPairs.length;$('corrCount').textContent=calPairs.reduce((n,p)=>n+gnmCalibrationIds(p.a.landmarks,p.b.landmarks).length,0);$('pairDelta').textContent=Math.round(median(calPairs.slice(-40).map(p=>p.delta)))+' ms';
  updateCalibrationMetrics();maybeProvisionalSolve();
}
