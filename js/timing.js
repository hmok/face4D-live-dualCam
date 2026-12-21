const remotePairQueue=[];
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
    if(!best||delta>40||!handFinite(best.landmarks))continue;
    const d=q.d,stereoB={ts:q.ts,remoteTs:d.ts,landmarks:cloneLm(d.landmarks),calLandmarks:cloneLm(d.calLandmarks)||cloneLm(d.landmarks),width:d.width,height:d.height,facing:d.facing};
    ingestStereoPair(best,stereoB,delta,d.ts);
  }
}
function ingestStereoPair(best,stereoB,delta,uniqueKey){
  if(delta>40||!best?.landmarks||!stereoB?.landmarks||!handFinite(best.landmarks)||!handFinite(stereoB.landmarks))return;
  lastStereoPair={a:{...best,landmarks:best.landmarks},b:{...stereoB,landmarks:stereoB.landmarks},delta};$('pairDelta').textContent=(calPairs.length?Math.round(median(calPairs.slice(-40).map(p=>p.delta))):Math.round(delta))+' ms';
  markRate(stereoPairTimes);updateTrackingTelemetry();
  if(calibration)updateLive3D();
  if(!calibrating)return;
  if(uniqueKey===lastPairRemoteTs)return;lastPairRemoteTs=uniqueKey;
  const strictLimit=clockRTT>90?48:40;
  if(delta>strictLimit){calRejected++;$('rejectCount').textContent=calRejected;updateCalibrationMetrics();return}
  if(best.ts-lastAcceptedPairAt<65)return;
  const bestCal=calibrationPacketForExperiment(best),stereoBCal=calibrationPacketForExperiment(stereoB);
  const ca=handCenter(bestCal.landmarks),cb=handCenter(stereoBCal.landmarks),sa=palmScale2D(bestCal.landmarks),sb=palmScale2D(stereoBCal.landmarks);
  if(sa<.035||sb<.035||sa>.55||sb>.55){calRejected++;$('rejectCount').textContent=calRejected;return}
  if(calPairs.length){const prev=calPairs[calPairs.length-1],pc=handCenter(prev.a.landmarks),dt=Math.max(.03,(best.ts-prev.a.ts)/1000),speed=Math.hypot(ca.x-pc.x,ca.y-pc.y)/dt;if(speed>1.35){calRejected++;$('rejectCount').textContent=calRejected;setCalCue(inputMode==='video'?'Video motion is too fast here for a reliable synchronized calibration pair.':'Move more slowly so both cameras observe the same head position.');return}}
  // Avoid flooding the solver with nearly identical frames.
  if(calPairs.length){const prev=calPairs[calPairs.length-1],pc=handCenter(prev.a.landmarks),ps=palmScale2D(prev.a.landmarks);if(Math.hypot(ca.x-pc.x,ca.y-pc.y)<.008&&Math.abs(sa-ps)<.004&&best.ts-prev.a.ts<180)return}
  lastAcceptedPairAt=best.ts;
  calPairs.push({a:bestCal,b:stereoBCal,rawA:cloneLm(best.landmarks),rawB:cloneLm(stereoB.landmarks),delta,ca,cb,sa,sb,orientA:palmOrientationCue(bestCal.landmarks),orientB:palmOrientationCue(stereoBCal.landmarks)});
  $('pairCount').textContent=calPairs.length;$('corrCount').textContent=calPairs.reduce((n,p)=>n+gnmCalibrationIds(p.a.landmarks,p.b.landmarks).length,0);$('pairDelta').textContent=Math.round(median(calPairs.slice(-40).map(p=>p.delta)))+' ms';
  updateCalibrationMetrics();maybeProvisionalSolve();
}
