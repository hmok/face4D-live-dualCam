
function mainSend(d){try{if(conn?.open)conn.send(d)}catch(e){}}
function initMainUI(){
  $('mainApp').classList.remove('hidden');
  mainRoom=roomId();initExperimentOptions();refreshCameraBJoinLink();
  $('copyBtn').onclick=()=>navigator.clipboard?.writeText(configuredCameraBJoinUrl(mainRoom)).then(()=>logLine('Camera B link copied.')).catch(()=>{});
  $('debugExportBtn').onclick=downloadCalibrationDebug;
  $('startMainBtn').onclick=startMainCamera;$('calibrateBtn').onclick=startCalibration;$('finishCalBtn').onclick=()=>finishCalibration(false);$('resetCalBtn').onclick=resetCalibration;
  initRecordingUI();
  initVideoSourceUI();updateSourceModeUI();
  initThree();if(window.Peer)createMainPeer();else{setPill("peerBadge","PeerJS failed to load","bad");logLine("PeerJS unavailable: reload to join Camera B. Uploaded video mode is still available.");}
  setInterval(updateTrackingTelemetry,500);
  addEventListener('resize',()=>{drawHand($('videoA'),$('overlayA'),lastA,false);drawHand($('videoB'),$('overlayB'),lastB,false);resizeThree()});
}
function createMainPeer(){
  peer=new Peer(mainRoom,poseiqPeerOptions());
  peer.on('open',()=>{if(inputMode==='live')setPill('peerBadge','Camera B waiting','warn');refreshCameraBJoinLink();logLine('Room ready: '+mainRoom+' · STUN+TURN'+(params.get('relay')==='1'?' · RELAY-ONLY (?relay=1)':''))});
  peer.on('disconnected',()=>{setPill('peerBadge','Room reconnecting','warn');logLine('PeerJS signaling disconnected; reconnecting room (QR stays valid only if reconnect succeeds).');try{peer.reconnect()}catch(e){logLine('PeerJS reconnect failed: '+e.message)}});
  peer.on('connection',c=>{const old=conn;conn=c;setPill('peerBadge','Camera B negotiating','warn');logLine('Camera B connection offer received.');if(old&&old!==c)try{old.close()}catch(e){}clockReady=false;clockSamples=[];pings.clear();remotePairQueue.length=0;lastB=null;lastBPacketAt=0;wireMainConnection(c)});
  peer.on('call',call=>{if(!cameraBPreviewEnabled){try{call.close()}catch(e){}return}const old=mediaCall;mediaCall=call;if(old&&old!==call)try{old.close()}catch(e){}poseiqIceDiagnostics(call.peerConnection,'Camera A preview',m=>logLine(m));call.answer();call.on('stream',s=>{if(mediaCall!==call||inputMode!=='live'||!cameraBPreviewEnabled)return;$('videoB').srcObject=s;$('videoB').play().catch(()=>{});logLine('Camera B preview connected.')});call.on('close',()=>{if(mediaCall!==call)return;mediaCall=null;$('videoB').srcObject=null});call.on('error',e=>{if(mediaCall===call)logLine('Camera B preview error: '+e.message)})});
  peer.on('error',e=>{setPill('peerBadge','Peer error','bad');logLine('Peer error: '+(e.type||'')+' '+e.message)});
}
function wireMainConnection(c){poseiqIceDiagnostics(c.peerConnection,'Camera A data',m=>logLine(m));
  c.on('open',()=>{poseiqIceDiagnostics(c.peerConnection,'Camera A data',m=>logLine(m));if(conn!==c)return;setPill('peerBadge','Camera B connected','good');$('calibrateBtn').disabled=!(geometryRuntimeReady&&runningA&&lastA);logLine('Camera B data channel connected.');mainSend({type:'command',command:'camera-preview',enabled:cameraBPreviewEnabled});startClockSync(c)});
  c.on('data',d=>{if(conn===c)handleMainData(d)});c.on('close',()=>{if(conn!==c)return;clockReady=false;setPill('peerBadge','Camera B disconnected','bad');lastB=null;drawHand($('videoB'),$('overlayB'),null);$('calibrateBtn').disabled=true});
  c.on('error',e=>logLine('Camera B data error: '+e.message));
}
function startClockSync(c=conn){sendPing();const id=setInterval(()=>{if(conn!==c||!c?.open)return clearInterval(id);sendPing()},1500)}
function sendPing(){const id=++pingSeq,t0=now();pings.set(id,t0);mainSend({type:'ping',id,t0})}
function handlePong(d){const t3=now(),t0=pings.get(d.id);if(t0==null)return;pings.delete(d.id);const rtt=Math.max(0,(t3-t0)-(d.t2-d.t1)),offset=((d.t1-t0)+(d.t2-t3))/2;if(!Number.isFinite(offset)||!Number.isFinite(rtt))return;clockSamples.push({offset,rtt,at:t3});if(clockSamples.length>30)clockSamples.shift();const ranked=[...clockSamples].sort((a,b)=>a.rtt-b.rtt),best=ranked.slice(0,Math.min(7,ranked.length));clockOffset=median(best.map(x=>x.offset));clockRTT=median(best.map(x=>x.rtt));clockReady=best.length>=3;$('syncReadout').textContent=Math.round(clockOffset)+' ms / '+Math.round(clockRTT)+' ms';updateGateDiagnostics()}
function handleMainData(d){if(inputMode!=='live'||!d||typeof d!=='object')return;if(d.type==='pong')return handlePong(d);if(d.type==='source-info'){remoteMeta=d;logLine(`Camera B source ${d.width}x${d.height} @ ${d.frameRate||'?'} fps`);return}if(d.type==='hand'){if(d.schema!==GNM_SCHEMA){logLine('Camera B must use the same GNM 729 preview.');return}cameraBTrackerFailed=false;lastBPacketAt=now();markRate(remotePacketTimes,lastBPacketAt);lastB=d.landmarks;if(lastB){lastBAt=lastBPacketAt;markRate(remoteLandmarkTimes,lastBAt)}drawHand($('videoB'),$('overlayB'),lastB,false);setHandIndicator('handBStatus',!!lastB);updateTrackingTelemetry();if(lastB)pairRemoteFrame(d);return}if(d.type==='status'){const msg=d.message||'';if(msg.includes('tracker failed'))cameraBTrackerFailed=true;if(msg.includes('tracking recovered'))cameraBTrackerFailed=false;logLine('Camera B: '+msg);updateTrackingTelemetry()}}
async function startMainCamera(){
  if(inputMode!=='live'||!depsReady)return;try{$('startMainBtn').disabled=true;await initGNM();streamA=await openCamera($('videoA'),'environment');setPill('mainCamBadge','Main camera on','good');handsA=makeHands(onMainHand);runningA=true;loopMainHands();$('startMainBtn').textContent='Camera A running';const t=streamA.getVideoTracks()[0],s=t.getSettings();logLine(`Camera A source ${$('videoA').videoWidth||s.width}x${$('videoA').videoHeight||s.height} @ ${s.frameRate||'?'} fps`)}catch(e){$('startMainBtn').disabled=false;setPill('mainCamBadge','Camera failed','bad');logLine('Camera A failed: '+e.message)}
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
  if(cameraBTrackerFailed){setTextIfChanged('handBStatus','Camera B connected · tracker failed');$('handBStatus').className='hand-status bad'}
  else if(bStale){setTextIfChanged('handBStatus','Camera B connected · tracking stale');$('handBStatus').className='hand-status bad'}
  else if(bConnected&&!lastB){setTextIfChanged('handBStatus','Camera B connected · no face');$('handBStatus').className='hand-status warn'}
}
