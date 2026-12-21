
function mainSend(d){try{if(conn?.open)conn.send(d)}catch(e){}}
function initMainUI(){
  $('mainApp').classList.remove('hidden');
  mainRoom=roomId();initExperimentOptions();refreshCameraBJoinLink();
  $('copyBtn').onclick=()=>navigator.clipboard?.writeText(configuredCameraBJoinUrl(mainRoom)).then(()=>logLine('Camera B link copied.')).catch(()=>{});
  $('debugExportBtn').onclick=downloadCalibrationDebug;
  $('startMainBtn').onclick=startMainCamera;$('calibrateBtn').onclick=startCalibration;$('finishCalBtn').onclick=()=>finishCalibration(false);$('resetCalBtn').onclick=resetCalibration;
  initRecordingUI();
  initVideoSourceUI();updateSourceModeUI();
  initThree();createMainPeer();
  setInterval(updateTrackingTelemetry,500);
  addEventListener('resize',()=>{drawHand($('videoA'),$('overlayA'),lastA,false);drawHand($('videoB'),$('overlayB'),lastB,false);resizeThree()});
}
function createMainPeer(){
  peer=new Peer(mainRoom,{debug:1,config:{iceServers:poseiqIceServers()}});
  peer.on('open',()=>{if(inputMode==='live')setPill('peerBadge','Camera B waiting','warn');logLine('Room ready: '+mainRoom)});
  peer.on('connection',c=>{if(conn)try{conn.close()}catch(e){}conn=c;wireMainConnection(c)});
  peer.on('call',call=>{if(!cameraBPreviewEnabled){try{call.close()}catch(e){}return}mediaCall=call;logIceDiagnostics(call.peerConnection,'preview');call.answer();call.on('stream',s=>{if(inputMode!=='live'||!cameraBPreviewEnabled)return;$('videoB').srcObject=s;$('videoB').play().catch(()=>{});logLine('Camera B preview connected.');startMainBPreviewTracking()});call.on('close',()=>{if(mediaCall===call)mediaCall=null;$('videoB').srcObject=null;stopMainBPreviewTracking()})});
  peer.on('error',e=>{setPill('peerBadge','Peer error','bad');logLine('Peer error: '+e.message)});
}
function wireMainConnection(c){
  logIceDiagnostics(c.peerConnection,'data');
  c.on('open',()=>{lastPhoneBPacketAt=0;setPill('peerBadge','Camera B connected','good');$('calibrateBtn').disabled=!(geometryRuntimeReady&&runningA&&lastA);logLine('Camera B data channel connected.');mainSend({type:'command',command:'camera-preview',enabled:cameraBPreviewEnabled});startClockSync()});
  c.on('data',handleMainData);c.on('close',()=>{setPill('peerBadge','Camera B disconnected','bad');lastB=null;lastPhoneBPacketAt=0;stopMainBPreviewTracking();drawHand($('videoB'),$('overlayB'),null);$('calibrateBtn').disabled=true});
  c.on('error',e=>logLine('Camera B data error: '+e.message));
}
function startClockSync(){sendPing();const id=setInterval(()=>{if(!conn?.open)return clearInterval(id);sendPing()},1500)}
function sendPing(){const id=++pingSeq,t0=now();pings.set(id,t0);mainSend({type:'ping',id,t0})}
function handlePong(d){const t3=now(),t0=pings.get(d.id);if(t0==null)return;pings.delete(d.id);const rtt=Math.max(0,(t3-t0)-(d.t2-d.t1)),offset=((d.t1-t0)+(d.t2-t3))/2;if(!Number.isFinite(offset)||!Number.isFinite(rtt))return;clockSamples.push({offset,rtt,at:t3});if(clockSamples.length>30)clockSamples.shift();const ranked=[...clockSamples].sort((a,b)=>a.rtt-b.rtt),best=ranked.slice(0,Math.min(7,ranked.length));clockOffset=median(best.map(x=>x.offset));clockRTT=median(best.map(x=>x.rtt));clockReady=best.length>=3;$('syncReadout').textContent=Math.round(clockOffset)+' ms / '+Math.round(clockRTT)+' ms';updateGateDiagnostics()}
function handleMainData(d){if(inputMode!=='live'||!d||typeof d!=='object')return;if(d.type==='pong')return handlePong(d);if(d.type==='source-info'){remoteMeta=d;logLine(`Camera B source ${d.width}x${d.height} @ ${d.frameRate||'?'} fps`);return}if(d.type==='hand'){if(d.schema!==GNM_SCHEMA){logLine('Camera B must use the same GNM 729 preview.');return}cameraBTrackerFailed=false;if(cameraBMainTracked){cameraBMainTracked=false;logLine('Camera B phone landmarks resumed · main-side tracking off.')}lastPhoneBPacketAt=now();lastBPacketAt=lastPhoneBPacketAt;markRate(remotePacketTimes,lastBPacketAt);lastB=d.landmarks;if(lastB){lastBAt=lastBPacketAt;markRate(remoteLandmarkTimes,lastBAt)}drawHand($('videoB'),$('overlayB'),lastB,false);setHandIndicator('handBStatus',!!lastB);updateTrackingTelemetry();if(lastB)pairRemoteFrame(d);return}if(d.type==='status'){const msg=d.message||'';if(msg.includes('tracker failed')||msg.includes('GNM failed'))cameraBTrackerFailed=true;if(msg.includes('tracking recovered')||msg.includes('GNM ready'))cameraBTrackerFailed=false;logLine('Camera B: '+msg);updateTrackingTelemetry()}}
async function startMainCamera(){
  if(inputMode!=='live'||!depsReady)return;try{$('startMainBtn').disabled=true;streamA=await openCamera($('videoA'),'environment');setPill('mainCamBadge','Main camera on','good');handsA=makeHands(onMainHand);runningA=true;loopMainHands();$('startMainBtn').textContent='Camera A running';const t=streamA.getVideoTracks()[0],s=t.getSettings();logLine(`Camera A source ${$('videoA').videoWidth||s.width}x${$('videoA').videoHeight||s.height} @ ${s.frameRate||'?'} fps`)}catch(e){$('startMainBtn').disabled=false;setPill('mainCamBadge','Camera failed','bad');logLine('Camera A failed: '+e.message)}
}
function onMainHand(res){
  processingA=false;mainInferStartAt=0;lastMainInferResultAt=now();if(mainTrackerRecovering){logLine('Camera A tracking recovered');mainTrackerRecovering=false;mainTrackerRestartAttempts=0}if(!runningA)return;
  let raw=null,handedness=null;try{raw=sanitizeLandmarks(firstHand(res));handedness=firstHandedness(res)}catch(e){reportPoseIQTrackingError('Camera A',e);return}
  if(firstHand(res)&&!raw){reportPoseIQTrackingError('Camera A',new Error('Malformed PoseIQ tracking landmarks rejected'));lastA=null;drawHand($('videoA'),$('overlayA'),null,false);updateTrackingTelemetry();return}
  lastAAt=mainInputTs||lastMainInferResultAt;
  lastA=raw;drawHand($('videoA'),$('overlayA'),lastA,false);setHandIndicator('handAStatus',!!lastA);
  if(lastA){
    markRate(mainLandmarkTimes,lastAAt);
    const calLm=filterLandmarksAtIngestion(raw,ingestFilterA,lastAAt),meta=getVideoMeta($('videoA'),streamA);
    if(!calLm){reportPoseIQTrackingError('Camera A',new Error('Camera A filter rejected landmarks'));return}
    localBuffer.push({ts:lastAAt,landmarks:cloneLm(raw),calLandmarks:cloneLm(calLm),handedness,...meta});
    if(localBuffer.length>120)localBuffer.shift();flushRemotePairs()
  }
  updateTrackingTelemetry();
  const canCal=!!(geometryRuntimeReady&&conn?.open&&clockReady&&lastA&&lastB),btn=$('calibrateBtn');if(btn&&btn.disabled===canCal)btn.disabled=!canCal
}
function loopMainHands(){if(!runningA)return;const t=now();if(processingA&&mainInferStartAt&&t-mainInferStartAt>INFERENCE_STALL_MS)restartMainTracker();if($('videoA').readyState>=2&&!processingA&&!mainTrackerRestarting){processingA=true;mainInputTs=t;mainInferStartAt=t;handsA.send({image:$('videoA')}).catch(e=>{processingA=false;mainInferStartAt=0;reportPoseIQTrackingError('Camera A',e)})}updateTrackingTelemetry();requestAnimationFrame(loopMainHands)}
function getVideoMeta(v,s){const set=s?.getVideoTracks?.()[0]?.getSettings?.()||{};return{width:v.videoWidth||set.width||1280,height:v.videoHeight||set.height||720,facing:set.facingMode||'environment'}}
async function restartMainTracker(){
  const t=now();if(mainTrackerRestarting||t-lastMainTrackerRestartAt<TRACKER_RESTART_COOLDOWN_MS)return;
  mainTrackerRestarting=true;lastMainTrackerRestartAt=t;mainTrackerRestartAttempts++;
  if(mainTrackerRestartAttempts===1)logLine('Camera A tracking stalled');
  logLine(`Camera A PoseIQ tracking restart attempt ${mainTrackerRestartAttempts}`);
  if(mainTrackerRestartAttempts>=3)logLine('Camera A connected · tracker failed');
  try{try{await handsA?.close?.()}catch(e){}ingestFilterA=Array.from({length:LANDMARK_COUNT},()=>[null,null]);handsA=makeHands(onMainHand);processingA=false;mainInferStartAt=0;mainTrackerRecovering=true}
  finally{mainTrackerRestarting=false}
}
function updateTrackingTelemetry(){
  const t=now(),aStale=runningA&&lastMainInferResultAt&&t-lastMainInferResultAt>TRACKING_STALE_MS,bConnected=!!conn?.open,bStale=bConnected&&(!lastBPacketAt||t-lastBPacketAt>TRACKING_STALE_MS);
  setTextIfChanged('trackAReadout',hzAgeText(mainLandmarkTimes,lastAAt||lastMainInferResultAt));
  setTextIfChanged('trackBReadout',hzAgeText(remoteLandmarkTimes,lastBAt||lastBPacketAt));
  setTextIfChanged('stereoHzReadout',rateHz(stereoPairTimes).toFixed(1)+' Hz');
  if(runningA&&aStale){setTextIfChanged('handAStatus','Camera A tracking stale');$('handAStatus').className='hand-status bad'}
  else if(runningA&&!lastA){setTextIfChanged('handAStatus','Camera A tracking · no face');$('handAStatus').className='hand-status warn'}
  if(cameraBTrackerFailed&&!cameraBMainTracked){setTextIfChanged('handBStatus','Camera B connected · tracker failed');$('handBStatus').className='hand-status bad'}
  else if(bStale){setTextIfChanged('handBStatus','Camera B connected · tracking stale');$('handBStatus').className='hand-status bad'}
  else if(bConnected&&cameraBMainTracked&&lastB){setTextIfChanged('handBStatus','Camera B connected · main-tracked');$('handBStatus').className='hand-status warn'}
  else if(bConnected&&cameraBMainTracked&&!lastB){setTextIfChanged('handBStatus','Camera B connected · main-tracked · no face');$('handBStatus').className='hand-status warn'}
  else if(bConnected&&!lastB){setTextIfChanged('handBStatus','Camera B connected · no face');$('handBStatus').className='hand-status warn'}
}

/* ---- v2.3.0 main-side Camera B tracking fallback ----
   iPhone Safari connects + streams preview but cannot run the LiteRT
   JSPI/WebGPU GNM tracker, so no phone landmark packets arrive. Main
   already has the preview video, so main runs the same makeHands GNM
   tracker on $('videoB'), sharing gnmRuntime/gnmQueue with Camera A
   (serialised inference: A and B each get roughly half rate).
   Phone packets always take precedence: fallback only runs when no
   phone 'hand' packet has arrived for >3 s (or phone GNM reported
   failed), and any fallback result is discarded if a phone packet
   arrived within the last 2 s. */
function cameraBFallbackNeeded(t){
  if(inputMode!=='live'||!cameraBPreviewEnabled||!conn?.open||!previewBStartedAt)return false;
  if(t-lastPhoneBPacketAt<=2000&&lastPhoneBPacketAt)return false;
  return cameraBTrackerFailed||(t-previewBStartedAt>3000&&t-lastPhoneBPacketAt>3000);
}
function startMainBPreviewTracking(){
  stopMainBPreviewTracking();
  previewBStartedAt=now();
  if(!handsBMain)handsBMain=makeHands(onMainBHand);
  const token=++mainBLoopToken,v=$('videoB');
  const step=(ts,meta)=>{
    if(token!==mainBLoopToken)return;
    if(inputMode!=='live'||!cameraBPreviewEnabled||!v.srcObject)return;
    const t=now();
    if(cameraBFallbackNeeded(t)&&!processingBMain&&v.readyState>=2){
      if(!cameraBMainTracked){cameraBMainTracked=true;logLine('Camera B landmarks: main-side tracking of preview (phone GNM not sending). A+B share one inference queue, rates drop.')}
      processingBMain=true;
      /* Frame presentation time on main clock (epoch ms). rVFC gives a
         performance-timeline timestamp; timeOrigin converts to epoch. */
      mainBInputTs=(meta&&Number.isFinite(meta.presentationTime))?Math.round(performance.timeOrigin+meta.presentationTime):t;
      handsBMain.send({image:v}).catch(e=>{processingBMain=false;const m=(e&&e.message)||String(e);if(m!==lastMainBTrackError){lastMainBTrackError=m;logLine('Camera B main-side tracking error: '+m)}});
    }
    schedule();
  };
  const schedule=()=>{if(token!==mainBLoopToken)return;if(v.requestVideoFrameCallback)v.requestVideoFrameCallback(step);else requestAnimationFrame(()=>step())};
  schedule();
}
function stopMainBPreviewTracking(){
  mainBLoopToken++;processingBMain=false;previewBStartedAt=0;cameraBMainTracked=false;
}
function onMainBHand(res){
  processingBMain=false;
  if(inputMode!=='live'||!previewBStartedAt)return;
  const t=now();
  /* Phone packets take precedence, even mid-inference. */
  if(lastPhoneBPacketAt&&t-lastPhoneBPacketAt<=2000)return;
  let raw=null;try{raw=sanitizeLandmarks(firstHand(res))}catch(e){logLine('Camera B main-side tracking error: '+e.message);return}
  lastBPacketAt=t;markRate(remotePacketTimes,t);
  lastB=raw;
  if(lastB){lastBAt=t;markRate(remoteLandmarkTimes,t)}
  drawHand($('videoB'),$('overlayB'),lastB,false);
  setHandIndicator('handBStatus',!!lastB);
  if(lastB){
    /* Timestamp conversion, sign verified against timing.js:
       handlePong offset = phoneClock - mainClock (clockOffset);
       pairRemoteFrame computes tsMain = d.ts - clockOffset.
       Preview frame was presented on main at mainBInputTs; it left the
       phone roughly one-way-delay earlier (clockRTT/2, else 80 ms), so
       capture time on main clock = mainBInputTs - delay, and in phone
       clock terms d.ts = (mainBInputTs - delay) + clockOffset. */
    const delay=(Number.isFinite(clockRTT)&&clockRTT>0)?clockRTT/2:80;
    const ts=(mainBInputTs-delay)+clockOffset;
    const v=$('videoB');
    pairRemoteFrame({schema:GNM_SCHEMA,landmarks:cloneLm(raw),calLandmarks:cloneLm(filterLandmarksAtIngestion(raw,ingestFilterB,ts)),handedness:null,ts,width:v.videoWidth||remoteMeta?.width||1280,height:v.videoHeight||remoteMeta?.height||720,facing:remoteMeta?.facing||'user'});
  }
  updateTrackingTelemetry();
  const canCal=!!(geometryRuntimeReady&&conn?.open&&clockReady&&lastA&&lastB),btn=$('calibrateBtn');if(btn&&btn.disabled===canCal)btn.disabled=!canCal;
}

/* ---- v2.3.0 lightweight ICE log (main only, candidate types, no IPs) ---- */
const iceLoggedPcs=new WeakSet();
function logIceDiagnostics(pc,label){
  if(!pc||iceLoggedPcs.has(pc))return;iceLoggedPcs.add(pc);
  const counts={};let pairLogged=false;
  pc.addEventListener?.('icecandidate',e=>{const ty=e.candidate?.type;if(ty)counts[ty]=(counts[ty]||0)+1});
  pc.addEventListener?.('icegatheringstatechange',()=>{if(pc.iceGatheringState==='complete')logLine(`ICE ${label} candidates: `+(Object.entries(counts).map(([k,n])=>k+'×'+n).join(' ')||'none'))});
  pc.addEventListener?.('iceconnectionstatechange',async()=>{
    const st=pc.iceConnectionState;
    if(st==='failed'||st==='disconnected')logLine(`ICE ${label} ${st} · candidates: `+(Object.entries(counts).map(([k,n])=>k+'×'+n).join(' ')||'none'));
    if((st==='connected'||st==='completed')&&!pairLogged){pairLogged=true;
      try{const stats=await pc.getStats();let pair=null;const byId={};
        stats.forEach(r=>{byId[r.id]=r;if(r.type==='candidate-pair'&&(r.selected||r.nominated)&&r.state==='succeeded')pair=r});
        if(pair)logLine(`ICE ${label} connected · pair ${byId[pair.localCandidateId]?.candidateType||'?'} ↔ ${byId[pair.remoteCandidateId]?.candidateType||'?'}`);
        else logLine(`ICE ${label} connected`);
      }catch(e){logLine(`ICE ${label} connected`)}
    }
  });
}
