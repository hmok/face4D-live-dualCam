const remotePairQueue=[];
/* v2.5.0 calibration pair rejection visibility: no silent rejection.
   Reasons: delta (sync), speed, scale, duplicate (near-identical), rate. */
function noteCalReject(reason){
  if(typeof calRejectReasons==='undefined')return;
  calRejectReasons[reason]=(calRejectReasons[reason]||0)+1;
  calRejected++;
  const el=document.getElementById('rejectCount');if(el)el.textContent=calRejected;
  const t=now();
  if(calibrating&&t-lastRejectLogAt>5000){
    lastRejectLogAt=t;
    logLine(`Calibration pairs: accepted ${calPairs.length}, rejected ${calRejected} (delta ${calRejectReasons.delta||0}, speed ${calRejectReasons.speed||0}, scale ${calRejectReasons.scale||0}, duplicate ${calRejectReasons.duplicate||0}, rate ${calRejectReasons.rate||0}).`);
  }
}
function interpolateLandmarks(a,b,alpha){
  if(!a||!b||a.length!==b.length)return null;
  return a.map((p,i)=>{const q=b[i],o={x:p.x+(q.x-p.x)*alpha,y:p.y+(q.y-p.y)*alpha,z:0};
    if(Number.isFinite(p.sigma)&&Number.isFinite(q.sigma))o.sigma=p.sigma+(q.sigma-p.sigma)*alpha;
    if(Number.isFinite(p.sigmaPx)&&Number.isFinite(q.sigmaPx))o.sigmaPx=p.sigmaPx+(q.sigmaPx-p.sigmaPx)*alpha;
    return o});
}
/* Main-tracked B only: interpolate Camera A landmarks to the exact B
   timestamp between bracketing A frames (gap <=250 ms). A+B share one
   serial inference queue, so nearest-A delta often exceeds 40 ms even
   though A frames bracket B. Interpolated A is an estimate, kept
   labelled (interpolated/bracketGap); pair.delta remains the honest
   nearest-frame sync estimate. Phone-tracked packets never use this. */
function interpolatedAFrame(ts){
  let before=null,after=null;
  for(const a of localBuffer){
    if(a.ts<=ts&&(!before||a.ts>before.ts))before=a;
    if(a.ts>=ts&&(!after||a.ts<after.ts))after=a;
  }
  if(!before||!after)return null;
  const gap=after.ts-before.ts;
  if(gap>250)return null;
  if(gap===0)return{...before,interpolated:false,bracketGap:0};
  const alpha=(ts-before.ts)/gap;
  const landmarks=interpolateLandmarks(before.landmarks,after.landmarks,alpha);
  if(!landmarks)return null;
  const cal=(before.calLandmarks&&after.calLandmarks)?interpolateLandmarks(before.calLandmarks,after.calLandmarks,alpha):null;
  return{...before,ts,landmarks,calLandmarks:cal||landmarks,interpolated:true,bracketGap:gap};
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
    let interpolated=false,bracketGap=null;
    if(d.mainTracked){
      const interp=interpolatedAFrame(q.ts);
      if(interp&&handFinite(interp.landmarks)){best=interp;interpolated=!!interp.interpolated;bracketGap=interp.bracketGap}
    }
    if(!best||!handFinite(best.landmarks)){if(calibrating)noteCalReject('delta');continue}
    if(delta>40&&!interpolated&&bracketGap===null){if(calibrating)noteCalReject('delta');continue}
    const stereoB={ts:q.ts,remoteTs:d.ts,landmarks:cloneLm(d.landmarks),calLandmarks:cloneLm(d.calLandmarks)||cloneLm(d.landmarks),width:d.width,height:d.height,facing:d.facing,mainTracked:!!d.mainTracked};
    ingestStereoPair(best,stereoB,delta,d.ts,{interpolated,bracketGap});
  }
}
function ingestStereoPair(best,stereoB,delta,uniqueKey,opts={}){
  const interpolated=!!opts.interpolated;
  if((delta>40&&!interpolated)||!best?.landmarks||!stereoB?.landmarks||!handFinite(best.landmarks)||!handFinite(stereoB.landmarks))return;
  lastStereoPair={a:{...best,landmarks:best.landmarks},b:{...stereoB,landmarks:stereoB.landmarks},delta,interpolated,bracketGap:opts.bracketGap??null};$('pairDelta').textContent=(calPairs.length?Math.round(median(calPairs.slice(-40).map(p=>p.delta))):Math.round(delta))+' ms';
  markRate(stereoPairTimes);updateTrackingTelemetry();
  if(calibration)updateLive3D();
  if(!calibrating)return;
  if(uniqueKey===lastPairRemoteTs){noteCalReject('duplicate');return}lastPairRemoteTs=uniqueKey;
  const strictLimit=clockRTT>90?48:40;
  if(delta>strictLimit&&!interpolated){noteCalReject('delta');updateCalibrationMetrics();return}
  if(best.ts-lastAcceptedPairAt<65){noteCalReject('rate');return}
  const bestCal=calibrationPacketForExperiment(best),stereoBCal=calibrationPacketForExperiment(stereoB);
  const ca=handCenter(bestCal.landmarks),cb=handCenter(stereoBCal.landmarks),sa=palmScale2D(bestCal.landmarks),sb=palmScale2D(stereoBCal.landmarks);
  if(sa<.035||sb<.035||sa>.55||sb>.55){noteCalReject('scale');return}
  if(calPairs.length){const prev=calPairs[calPairs.length-1],pc=handCenter(prev.a.landmarks),dt=Math.max(.03,(best.ts-prev.a.ts)/1000),speed=Math.hypot(ca.x-pc.x,ca.y-pc.y)/dt;if(speed>1.35){noteCalReject('speed');setCalCue(inputMode==='video'?'Video motion is too fast here for a reliable synchronized calibration pair.':'Move more slowly so both cameras observe the same head position.');return}}
  // Avoid flooding the solver with nearly identical frames.
  if(calPairs.length){const prev=calPairs[calPairs.length-1],pc=handCenter(prev.a.landmarks),ps=palmScale2D(prev.a.landmarks);if(Math.hypot(ca.x-pc.x,ca.y-pc.y)<.008&&Math.abs(sa-ps)<.004&&best.ts-prev.a.ts<180){noteCalReject('duplicate');return}}
  lastAcceptedPairAt=best.ts;
  calPairs.push({a:bestCal,b:stereoBCal,rawA:cloneLm(best.landmarks),rawB:cloneLm(stereoB.landmarks),delta,interpolated,bracketGap:opts.bracketGap??null,ca,cb,sa,sb,orientA:palmOrientationCue(bestCal.landmarks),orientB:palmOrientationCue(stereoBCal.landmarks)});
  $('pairCount').textContent=calPairs.length;$('corrCount').textContent=calPairs.reduce((n,p)=>n+gnmCalibrationIds(p.a.landmarks,p.b.landmarks).length,0);$('pairDelta').textContent=Math.round(median(calPairs.slice(-40).map(p=>p.delta)))+' ms';
  updateCalibrationMetrics();maybeProvisionalSolve();
}
