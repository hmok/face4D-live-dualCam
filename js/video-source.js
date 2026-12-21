/* Local synchronized-video source. It changes only how frames enter the existing
   PoseIQ landmark/calibration/3D pipeline. Geometry and metric reconstruction remain shared. */
function initVideoSourceUI(){
  $('liveModeBtn').onclick=()=>setInputMode('live');
  $('videoModeBtn').onclick=()=>setInputMode('video');
  $('videoAFile').onchange=loadUploadedVideos;
  $('videoBFile').onchange=loadUploadedVideos;
  $('videoPlayPauseBtn').onclick=toggleUploadedPlayback;
  $('videoRestartBtn').onclick=restartUploadedVideos;
  $('videoSpeed').onchange=()=>setUploadedPlaybackRate(Number($('videoSpeed').value)||1);
  document.addEventListener('keydown',e=>{const tag=(e.target?.tagName||'').toLowerCase();if(inputMode==='video'&&e.code==='Space'&&!['input','select','textarea','button'].includes(tag)){e.preventDefault();toggleUploadedPlayback()}});
  for(const v of [$('videoA'),$('videoB')]){
    v.addEventListener('play',syncUploadedPlaybackState);
    v.addEventListener('pause',syncUploadedPlaybackState);
    v.addEventListener('ended',()=>{if(inputMode==='video')restartUploadedVideos(true)});
  }
}
function sourceReadyForCalibration(){
  return inputMode==='video'
    ? !!(geometryRuntimeReady&&videoHandsA&&videoHandsB&&lastA&&lastB)
    : !!(geometryRuntimeReady&&conn?.open&&clockReady&&lastA&&lastB);
}
function refreshCalibrationButton(){const b=$('calibrateBtn');if(b&&!calibrating)b.disabled=!sourceReadyForCalibration()}
function setInputMode(mode){
  if(mode!=='live'&&mode!=='video')return;
  if(inputMode===mode){updateSourceModeUI();return}
  stopSourceActivity();resetCalibration();inputMode=mode;updateSourceModeUI();
  if(mode==='video'){
    setPill('mainCamBadge','Video A waiting','warn');setPill('peerBadge','Video B waiting','warn');$('syncReadout').textContent='LOCAL / 0 ms';clockReady=true;clockRTT=0;clockOffset=0;
    logLine('Input switched to synchronized uploaded videos. Geometry and metric calculations are unchanged.');
  }else{
    setPill('mainCamBadge','Main camera waiting','');setPill('peerBadge',conn?.open?'Camera B connected':'Camera B waiting',conn?.open?'good':'warn');clockReady=!!(conn?.open&&clockSamples.length>=3);
    logLine('Input switched to live cameras.');
  }
  refreshCalibrationButton();updateGateDiagnostics();
}
function updateSourceModeUI(){
  const video=inputMode==='video';
  $('liveModeBtn').classList.toggle('active',!video);$('videoModeBtn').classList.toggle('active',video);
  $('videoUploadPanel').classList.toggle('hidden',!video);$('liveSetupPanel').classList.toggle('hidden',video);
  $('startMainBtn').classList.toggle('hidden',video);$('copyBtn').classList.toggle('hidden',video);
  $('sourceModeHint').textContent=video?'Both local files are sampled at the same playback time and feed the existing 3D pipeline.':'Live cameras use the existing Camera A + Camera B workflow.';
  document.querySelector('.video-card:first-child .label').textContent=video?'Video A · Uploaded':'Camera A · Main';
  document.querySelector('.video-card:nth-child(2) .label').textContent=video?'Video B · Uploaded':'Camera B · Joined by QR';
  $('latencyMode').textContent=video?'VIDEO':'LITE';
}
function stopSourceActivity(){
  videoLoopToken++;runningA=false;processingA=false;videoProcessingA=false;videoProcessingB=false;videoProcessingPair=false;videoResultA=null;videoResultB=null;lastA=lastB=null;localBuffer=[];remotePairQueue.length=0;ingestFilterA=Array.from({length:LANDMARK_COUNT},()=>[null,null]);ingestFilterB=Array.from({length:LANDMARK_COUNT},()=>[null,null]);
  try{streamA?.getTracks().forEach(t=>t.stop())}catch(e){}streamA=null;
  for(const v of [$('videoA'),$('videoB')]){try{v.pause();v.srcObject=null;if(inputMode==='video')v.removeAttribute('src')}catch(e){}}
  for(const h of [videoHandsA,videoHandsB]){try{h?.close?.()}catch(e){}}videoHandsA=videoHandsB=null;
}
function revokeVideoUrls(){for(const u of videoObjectUrls)try{URL.revokeObjectURL(u)}catch(e){}videoObjectUrls=[]}
async function loadUploadedVideos(){
  if(inputMode!=='video')return;
  const fa=$('videoAFile').files?.[0],fb=$('videoBFile').files?.[0];if(!fa||!fb){$('videoSyncStatus').textContent='Choose both videos. They will start together and loop together.';return}
  stopSourceActivity();revokeVideoUrls();resetCalibration();
  const va=$('videoA'),vb=$('videoB'),ua=URL.createObjectURL(fa),ub=URL.createObjectURL(fb);videoObjectUrls=[ua,ub];
  va.srcObject=vb.srcObject=null;va.src=ua;vb.src=ub;va.loop=false;vb.loop=false;va.autoplay=vb.autoplay=false;va.muted=vb.muted=true;va.pause();vb.pause();
  try{
    await Promise.all([waitVideoMetadata(va),waitVideoMetadata(vb)]);
    await Promise.all([waitVideoFrameReady(va),waitVideoFrameReady(vb)]);va.pause();vb.pause();setUploadedPlaybackRate(Number($('videoSpeed').value)||1);
    va.currentTime=vb.currentTime=0;$('videoSyncStatus').textContent='Compiling GNM model; please wait…';await initGNM();await ensureVideoHands();
    setPill('mainCamBadge',`Video A ready · ${va.videoWidth}×${va.videoHeight}`,'good');setPill('peerBadge',`Video B ready · ${vb.videoWidth}×${vb.videoHeight}`,'good');
    $('videoPlayPauseBtn').disabled=$('videoRestartBtn').disabled=false;$('videoSyncStatus').textContent=`Ready · A ${formatDuration(va.duration)} · B ${formatDuration(vb.duration)} · loop enabled`;
    drawHand(va,$('overlayA'),null,false);drawHand(vb,$('overlayB'),null,false);startUploadedProcessing();logLine(`Uploaded videos ready: A ${va.videoWidth}x${va.videoHeight}, B ${vb.videoWidth}x${vb.videoHeight}.`);
  }catch(e){$('videoSyncStatus').textContent='Video load failed: '+e.message;logLine('Video load failed: '+e.message)}
}
function waitVideoMetadata(v){return new Promise((resolve,reject)=>{if(v.readyState>=1&&v.videoWidth)return resolve();const ok=()=>{cleanup();resolve()},bad=()=>{cleanup();reject(new Error('Could not read video metadata'))},cleanup=()=>{v.removeEventListener('loadedmetadata',ok);v.removeEventListener('error',bad)};v.addEventListener('loadedmetadata',ok,{once:true});v.addEventListener('error',bad,{once:true});v.load()})}
function waitVideoFrameReady(v){return new Promise((resolve,reject)=>{if(v.readyState>=2)return resolve();const ok=()=>{cleanup();resolve()},bad=()=>{cleanup();reject(new Error('Could not decode the first video frame'))},cleanup=()=>{v.removeEventListener('loadeddata',ok);v.removeEventListener('canplay',ok);v.removeEventListener('error',bad)};v.addEventListener('loadeddata',ok,{once:true});v.addEventListener('canplay',ok,{once:true});v.addEventListener('error',bad,{once:true})})}
function formatDuration(s){if(!Number.isFinite(s))return '--';const m=Math.floor(s/60),r=Math.floor(s%60);return `${m}:${String(r).padStart(2,'0')}`}
function ensureVideoFrameCanvases(){
  const a=$('videoA'),b=$('videoB');
  if(!videoFrameCanvasA)videoFrameCanvasA=document.createElement('canvas');
  if(!videoFrameCanvasB)videoFrameCanvasB=document.createElement('canvas');
  for(const [v,c] of [[a,videoFrameCanvasA],[b,videoFrameCanvasB]]){
    const w=v.videoWidth||1280,h=v.videoHeight||720;if(c.width!==w)c.width=w;if(c.height!==h)c.height=h;
  }
}
function snapshotUploadedPair(){
  const a=$('videoA'),b=$('videoB');ensureVideoFrameCanvases();
  const base=now(),ta=base,tb=base+(b.currentTime-a.currentTime)*1000;
  videoFrameCanvasA.getContext('2d',{alpha:false}).drawImage(a,0,0,videoFrameCanvasA.width,videoFrameCanvasA.height);
  videoFrameCanvasB.getContext('2d',{alpha:false}).drawImage(b,0,0,videoFrameCanvasB.width,videoFrameCanvasB.height);
  return {ta,tb};
}
async function warmVideoHand(which,hand,canvas,ts){
  if(which==='A')videoPendingTsA=ts;else videoPendingTsB=ts;
  try{await hand.send({image:canvas})}catch(e){reportPoseIQTrackingError('Video '+which,e);throw e}
}
async function ensureVideoHands(){
  try{await videoHandsA?.close?.()}catch(e){}try{await videoHandsB?.close?.()}catch(e){}
  videoHandsA=videoHandsB=null;videoProcessingPair=false;
  const snap=snapshotUploadedPair();
  // The tracking engine's legacy WASM loader uses shared global Module state. Initialize each
  // tracker fully, one at a time, then keep all A/B inference serialized as well.
  videoHandsA=makeHands(res=>onUploadedHand('A',res));
  await warmVideoHand('A',videoHandsA,videoFrameCanvasA,snap.ta);
  videoHandsB=makeHands(res=>onUploadedHand('B',res));
  await warmVideoHand('B',videoHandsB,videoFrameCanvasB,snap.tb);
  logLine('Uploaded-video face trackers initialized serially using the same makeHands() detector as live mode.');
}
function setUploadedPlaybackRate(rate){for(const v of [$('videoA'),$('videoB')])v.playbackRate=rate}
async function toggleUploadedPlayback(){
  const a=$('videoA'),b=$('videoB');if(a.paused||b.paused){
    if(a.ended||b.ended||Math.min(a.duration-a.currentTime,b.duration-b.currentTime)<.05){a.currentTime=b.currentTime=0}
    const t=Math.min(a.currentTime,b.currentTime);a.currentTime=b.currentTime=t;await Promise.allSettled([a.play(),b.play()]);
  }else{a.pause();b.pause();}
  syncUploadedPlaybackState();
}
function syncUploadedPlaybackState(){if(inputMode!=='video')return;const paused=$('videoA').paused||$('videoB').paused;$('videoPlayPauseBtn').textContent=paused?'Play':'Pause'}
async function restartUploadedVideos(autoPlay=false){
  const a=$('videoA'),b=$('videoB');a.pause();b.pause();a.currentTime=b.currentTime=0;videoResultA=videoResultB=null;
  if(autoPlay)await Promise.allSettled([a.play(),b.play()]);syncUploadedPlaybackState();
}
function startUploadedProcessing(){const token=++videoLoopToken;const tick=()=>{if(token!==videoLoopToken||inputMode!=='video')return;processUploadedFrames();requestAnimationFrame(tick)};requestAnimationFrame(tick)}
async function processUploadedFrames(){
  const a=$('videoA'),b=$('videoB');if(videoProcessingPair||!videoHandsA||!videoHandsB||a.readyState<2||b.readyState<2||a.paused||b.paused)return;
  // Keep playback alignment tight. Large drift is corrected without touching frame geometry.
  const drift=a.currentTime-b.currentTime;if(Math.abs(drift)>.040){b.currentTime=a.currentTime;return}
  // Snapshot both rendered video frames first. A and B therefore represent the same playback
  // instant even though their PoseIQ tracking inference is deliberately serialized for WASM safety.
  let snap;try{snap=snapshotUploadedPair()}catch(e){reportPoseIQTrackingError('Uploaded videos',e);return}
  videoResultA=videoResultB=null;videoProcessingPair=true;videoPendingTsA=snap.ta;videoPendingTsB=snap.tb;
  try{
    videoProcessingA=true;await videoHandsA.send({image:videoFrameCanvasA});videoProcessingA=false;
    videoProcessingB=true;await videoHandsB.send({image:videoFrameCanvasB});videoProcessingB=false;
  }catch(e){videoProcessingA=videoProcessingB=false;reportPoseIQTrackingError('Uploaded videos',e)}
  finally{videoProcessingPair=false}
}
function onUploadedHand(which,res){
  const t=now(),v=which==='A'?$('videoA'):$('videoB');if(which==='A')videoProcessingA=false;else videoProcessingB=false;
  let raw=null,handedness=null;try{raw=sanitizeLandmarks(firstHand(res));handedness=firstHandedness(res)}catch(e){reportPoseIQTrackingError('Video '+which,e);return}
  const ts=(which==='A'?videoPendingTsA:videoPendingTsB)??v.currentTime*1000,meta={width:v.videoWidth||1280,height:v.videoHeight||720,facing:'environment'},bank=which==='A'?ingestFilterA:ingestFilterB,calLm=raw?filterLandmarksAtIngestion(raw,bank,ts):null;
  const packet={ts,landmarks:raw?cloneLm(raw):null,calLandmarks:calLm?cloneLm(calLm):null,handedness,...meta};
  if(which==='A'){videoResultA=packet;lastA=packet.landmarks;lastAAt=t;drawHand(v,$('overlayA'),lastA,false);setHandIndicator('handAStatus',!!lastA);if(lastA)markRate(mainLandmarkTimes,t)}
  else{videoResultB=packet;lastB=packet.landmarks;lastBAt=t;drawHand(v,$('overlayB'),lastB,false);setHandIndicator('handBStatus',!!lastB);if(lastB)markRate(remoteLandmarkTimes,t)}
  if(which==='B')pairUploadedResults();refreshCalibrationButton();updateTrackingTelemetry();
}
function pairUploadedResults(){
  const a=videoResultA,b=videoResultB;if(!a?.landmarks||!b?.landmarks||!handFinite(a.landmarks)||!handFinite(b.landmarks))return;
  const delta=Math.abs(a.ts-b.ts);if(delta>40)return;
  ingestStereoPair(a,b,delta,Math.round(Math.min(a.ts,b.ts)));
}
