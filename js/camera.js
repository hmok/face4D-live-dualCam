let rPeer=null,rConn=null,rStream=null,rHands=null,rRunning=false,rProcessing=false,rFacing='environment',rLast=null,rLastSend=0,rMediaCall=null,rPreviewEnabled=params.get('preview')!=='0';
/* v2.4.0 phone tracker capability gate: GNM needs WebGPU + JSPI
   (WebAssembly.Suspending). iPhone Safari lacks JSPI and hung forever
   loading LiteRT (v2.2.0 evidence), so on such browsers never create
   the tracker or load LiteRT/model: preview + data only, main tracks B. */
const rPhoneTracking=!!(navigator.gpu&&typeof WebAssembly!=='undefined'&&WebAssembly.Suspending);
let rInferStartAt=0,rLastInferResultAt=0,rLastTrackerRestartAt=0,rTrackerRestarting=false,rTrackerRecovering=false,rTrackerRestartAttempts=0;
function initCameraUI(){$('cameraApp').classList.remove('hidden');$('startOverlay').classList.remove('hidden');$('startRemoteBtn').disabled=$('startRemoteFrontBtn').disabled=true;$('startRemoteBtn').onclick=()=>startRemote('environment');$('startRemoteFrontBtn').onclick=()=>startRemote('user');$('flipRemoteBtn').onclick=flipRemote;$('endRemoteBtn').onclick=endRemote;if(!ROOM){$('startError').textContent='Missing room ID. Scan a fresh QR from the main device.';$('startError').classList.remove('hidden');$('startRemoteBtn').disabled=$('startRemoteFrontBtn').disabled=true}}
function remoteSend(d){try{if(rConn?.open)rConn.send(d)}catch(e){}}
function stopRemotePreview(){try{rMediaCall?.close?.()}catch(e){}rMediaCall=null}
function startRemotePreview(){if(!rPreviewEnabled||!rPeer||!rStream)return;stopRemotePreview();try{rMediaCall=rPeer.call(ROOM,rStream,{metadata:{kind:'poseiq-face3d-preview'}})}catch(e){rMediaCall=null}}
function setRemotePreviewEnabled(enabled){rPreviewEnabled=enabled!==false;if(rPreviewEnabled)startRemotePreview();else stopRemotePreview();setTextIfChanged('remoteDetail',rPhoneTracking?(rPreviewEnabled?'Face landmarks + preview streaming to main device':'Face landmarks streaming · preview off'):(rPreviewEnabled?'Preview streaming · main device tracks this camera':'Preview off · main device cannot track this camera'))}
async function startRemote(facing){try{$('startRemoteBtn').disabled=$('startRemoteFrontBtn').disabled=true;rFacing=facing;rStream=await openCamera($('videoRemote'),facing);rHands=rPhoneTracking?makeHands(onRemoteHand):null;rPeer=new Peer(null,{debug:1,config:{iceServers:[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:global.stun.twilio.com:3478'}]}});rPeer.on('open',()=>{rConn=rPeer.connect(ROOM,{reliable:true});rConn.on('open',()=>{rRunning=true;$('startOverlay').classList.add('hidden');$('flipRemoteBtn').disabled=$('endRemoteBtn').disabled=false;setTextIfChanged('remoteStatus','Connected');setTextIfChanged('remoteDetail',rPhoneTracking?'Face landmarks streaming to main device':'Preview streaming · main device tracks this camera');rConn.on('data',handleRemoteData);remoteSendSourceInfo();startRemotePreview();if(rPhoneTracking)loopRemoteHands();else remoteSend({type:'status',message:'GNM: phone tracking unavailable on this browser · main-side tracking'})});rConn.on('close',()=>{$('remoteStatus').textContent='Disconnected'});rConn.on('error',e=>{$('remoteStatus').textContent='Connection error';$('remoteDetail').textContent=e.message})});rPeer.on('error',e=>{$('remoteStatus').textContent='Peer error';$('remoteDetail').textContent=e.message})}catch(e){$('startError').textContent=e.message;$('startError').classList.remove('hidden');$('startRemoteBtn').disabled=$('startRemoteFrontBtn').disabled=false}}
function remoteSendSourceInfo(){const s=rStream?.getVideoTracks?.()[0]?.getSettings?.()||{};remoteSend({type:'source-info',width:$('videoRemote').videoWidth||s.width||0,height:$('videoRemote').videoHeight||s.height||0,frameRate:s.frameRate||0,facing:s.facingMode||rFacing})}
function handleRemoteData(d){if(!d||typeof d!=='object')return;if(d.type==='ping'){const t1=now(),t2=now();remoteSend({type:'pong',id:d.id,t0:d.t0,t1,t2});return}if(d.type==='command'&&d.command==='camera-preview'){setRemotePreviewEnabled(d.enabled);return}if(d.type==='command'&&d.command==='calibration-start'){$('remoteCue').textContent='CALIBRATING: move your face slowly through the shared camera view.'}if(d.type==='command'&&d.command==='calibration-cue'){$('remoteCue').textContent=d.text||'Keep moving slowly.'}if(d.type==='command'&&d.command==='calibration-stop'){$('remoteCue').textContent='Calibration captured. Keep the same face visible for live 3D.'}}
function onRemoteHand(res){
  rProcessing=false;rInferStartAt=0;rLastInferResultAt=now();if(rTrackerRecovering){remoteSend({type:'status',message:'Camera B tracking recovered'});setTextIfChanged('remoteDetail','Camera B tracking recovered');rTrackerRecovering=false;rTrackerRestartAttempts=0}if(!rRunning)return;
  let raw=null,handedness=null;try{raw=sanitizeLandmarks(firstHand(res));handedness=firstHandedness(res)}catch(e){reportPoseIQTrackingError('Camera B',e);return}
  if(firstHand(res)&&!raw){reportPoseIQTrackingError('Camera B',new Error('Malformed PoseIQ tracking landmarks rejected'));rLast=null;drawHand($('videoRemote'),$('overlayRemote'),null,false);return}
  const t=remoteInputTs||now();rLast=raw;drawHand($('videoRemote'),$('overlayRemote'),rLast,false);
  if(!rLast)setTextIfChanged('remoteCue','Show your face clearly to this camera.');
  if(t-rLastSend<20)return;rLastSend=t;
  const meta=getVideoMeta($('videoRemote'),rStream),calLm=raw?filterLandmarksAtIngestion(raw,ingestFilterB,t):null;
  if(raw&&!calLm){reportPoseIQTrackingError('Camera B',new Error('Camera B filter rejected landmarks'));return}
  remoteSend({type:'hand',schema:GNM_SCHEMA,landmarks:raw?cloneLm(raw):null,calLandmarks:calLm?cloneLm(calLm):null,handedness,ts:t,...meta})
}
function loopRemoteHands(){if(!rRunning||!rPhoneTracking||!rHands)return;const t=now();if(rProcessing&&rInferStartAt&&t-rInferStartAt>INFERENCE_STALL_MS)restartRemoteTracker();if($('videoRemote').readyState>=2&&!rProcessing&&!rTrackerRestarting){rProcessing=true;remoteInputTs=t;rInferStartAt=t;rHands.send({image:$('videoRemote')}).catch(e=>{rProcessing=false;rInferStartAt=0;reportPoseIQTrackingError('Camera B',e);setTextIfChanged('remoteDetail','Tracking error: '+(e.message||e))})}requestAnimationFrame(loopRemoteHands)}
async function restartRemoteTracker(){
  if(!rPhoneTracking||!rHands)return;
  const t=now();if(rTrackerRestarting||t-rLastTrackerRestartAt<TRACKER_RESTART_COOLDOWN_MS)return;
  rTrackerRestarting=true;rLastTrackerRestartAt=t;rTrackerRestartAttempts++;
  if(rTrackerRestartAttempts===1)remoteSend({type:'status',message:'Camera B tracking stalled'});
  remoteSend({type:'status',message:`Camera B PoseIQ tracking restart attempt ${rTrackerRestartAttempts}`});
  if(rTrackerRestartAttempts>=3)remoteSend({type:'status',message:'Camera B connected · tracker failed'});
  setTextIfChanged('remoteDetail',`PoseIQ tracking restart attempt ${rTrackerRestartAttempts}`);
  try{try{await rHands?.close?.()}catch(e){}ingestFilterB=Array.from({length:LANDMARK_COUNT},()=>[null,null]);rHands=makeHands(onRemoteHand);rProcessing=false;rInferStartAt=0;rTrackerRecovering=true}
  finally{rTrackerRestarting=false}
}
async function flipRemote(){try{$('flipRemoteBtn').disabled=true;rFacing=rFacing==='user'?'environment':'user';rStream?.getTracks().forEach(t=>t.stop());rStream=await openCamera($('videoRemote'),rFacing);remoteSendSourceInfo();startRemotePreview();$('flipRemoteBtn').disabled=false}catch(e){$('remoteDetail').textContent=e.message;$('flipRemoteBtn').disabled=false}}
function endRemote(){rRunning=false;stopRemotePreview();try{rStream?.getTracks().forEach(t=>t.stop());rConn?.close();rPeer?.destroy()}catch(e){}$('remoteStatus').textContent='Ended';$('endRemoteBtn').disabled=true}

addEventListener('resize',()=>{try{refreshAllCanvasLayouts();resizeThree()}catch(e){}});
