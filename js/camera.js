let rPeer=null,rConn=null,rStream=null,rHands=null,rRunning=false,rProcessing=false,rFacing='environment',rLast=null,rLastSend=0,rMediaCall=null,rPreviewEnabled=params.get('preview')!=='0';
let rSession=0,rStarting=false,rLoopToken=0,rStartupTimer=null,rIceLog=[];
let rInferStartAt=0,rLastInferResultAt=0,rLastTrackerRestartAt=0,rTrackerRestarting=false,rTrackerRecovering=false,rTrackerRestartAttempts=0;
function initCameraUI(){$('cameraApp').classList.remove('hidden');$('startOverlay').classList.remove('hidden');$('startRemoteBtn').disabled=$('startRemoteFrontBtn').disabled=true;$('startRemoteBtn').onclick=()=>startRemote('environment');$('startRemoteFrontBtn').onclick=()=>startRemote('user');$('flipRemoteBtn').onclick=flipRemote;$('endRemoteBtn').onclick=endRemote;if(!ROOM){$('startError').textContent='Missing room ID. Scan a fresh QR from the main device.';$('startError').classList.remove('hidden');$('startRemoteBtn').disabled=$('startRemoteFrontBtn').disabled=true}}
function remoteSend(d){try{if(rConn?.open)rConn.send(d)}catch(e){}}
// Camera B hotfix: one preview call per session/lens; show progress before GNM compilation.
function stopRemotePreview(){const call=rMediaCall;rMediaCall=null;try{call?.close?.()}catch(e){}}
function startRemotePreview(){
  if(!rPreviewEnabled||!rPeer||!rConn?.open||!rStream||rMediaCall)return;
  try{const call=rPeer.call(ROOM,rStream,{metadata:{kind:'poseiq-face3d-preview'}});if(!call)return;rMediaCall=call;poseiqIceDiagnostics(call.peerConnection,'Camera B preview',m=>remoteSend({type:'status',message:m}));
    call.on('close',()=>{if(rMediaCall===call)rMediaCall=null});
    call.on('error',e=>{if(rMediaCall===call){rMediaCall=null;remoteSend({type:'status',message:'Camera B preview error: '+(e.message||e)})}});
  }catch(e){rMediaCall=null;remoteSend({type:'status',message:'Camera B preview error: '+(e.message||e)})}
}
function setRemotePreviewEnabled(enabled){
  rPreviewEnabled=enabled!==false;if(rPreviewEnabled)startRemotePreview();else stopRemotePreview();
  if(rRunning)setTextIfChanged('remoteDetail',rPreviewEnabled?'Face landmarks + preview streaming to main device':'Face landmarks streaming · preview off')
}
function updateRemoteIceStatus(c,session){
  if(session!==rSession||rConn!==c||c.open)return;
  const pc=c.peerConnection;if(!pc)return;
  remoteStartupStatus('Signaling connected · ICE '+pc.iceConnectionState+' · WebRTC '+(pc.connectionState||'unknown'));
}
function remoteStartupStatus(msg){
  setTextIfChanged('remoteDetail',msg);const el=$('startProgress');if(el)el.textContent=msg;
}
function releaseRemoteSession(){
  ++rSession;++rLoopToken;rStarting=rRunning=rProcessing=false;rInferStartAt=0;
  clearTimeout(rStartupTimer);rStartupTimer=null;stopRemotePreview();if($('cancelRemoteStartBtn'))$('cancelRemoteStartBtn').classList.add('hidden');
  const oldConn=rConn,oldPeer=rPeer,oldStream=rStream;rConn=rPeer=rStream=null;
  try{rHands?.close?.()}catch(e){}rHands=null;
  try{oldStream?.getTracks().forEach(t=>t.stop())}catch(e){}
  try{oldConn?.close()}catch(e){}try{oldPeer?.destroy()}catch(e){}
  $('videoRemote').srcObject=null;$('flipRemoteBtn').disabled=$('endRemoteBtn').disabled=true;
}
function failRemoteSession(session,error){
  if(session!==rSession)return;
  const message=error?.message||String(error);
  remoteSend({type:'status',message:'Camera B startup/connection failed: '+message});
  releaseRemoteSession();
  $('startOverlay').classList.remove('hidden');$('startError').textContent=message;$('startError').classList.remove('hidden');
  remoteStartupStatus('Retry Camera B after resolving the error.');
  setTextIfChanged('remoteStatus','Camera B not connected');
  $('startRemoteBtn').disabled=$('startRemoteFrontBtn').disabled=false;
}
async function startRemote(facing){
  if(rStarting||rRunning)return;
  if(!ROOM)return;
  const session=++rSession;rStarting=true;let stage='Camera';
  $('startRemoteBtn').disabled=$('startRemoteFrontBtn').disabled=true;
  $('startError').classList.add('hidden');$('startError').textContent='';if($('cancelRemoteStartBtn')){$('cancelRemoteStartBtn').classList.remove('hidden');$('cancelRemoteStartBtn').onclick=endRemote;}
  try{
    if(!window.Peer)throw Error('PeerJS did not load. Check your internet connection and reload this page.');
    rFacing=facing;remoteStartupStatus('Opening '+(facing==='user'?'front':'rear')+' camera…');
    // Camera permission is requested directly from the tap, not after waiting for GPU compile.
    const stream=await openCamera($('videoRemote'),facing);
    if(session!==rSession){stream.getTracks().forEach(t=>t.stop());return}rStream=stream;
    stage='Connection';remoteStartupStatus('Camera open. Registering with PeerJS signaling…');
    const p=new Peer(null,poseiqPeerOptions());rPeer=p;
    rStartupTimer=setTimeout(()=>{if(session===rSession&&rStarting&&!rConn?.open){const pc=rConn?.peerConnection;const state=pc?'ICE '+pc.iceConnectionState+' / '+(pc.connectionState||'unknown'):'waiting for signaling';$('startError').textContent='Still waiting: '+state+'. You can continue waiting or cancel and retry. Keep Camera A open.';$('startError').classList.remove('hidden')}},25000);
    p.on('disconnected',()=>{if(session===rSession&&!rConn?.open){remoteStartupStatus('PeerJS signaling disconnected; reconnecting…');try{p.reconnect()}catch(e){}}});
    p.on('error',e=>{if(session!==rSession)return;const msg='Peer connection '+(e.type||'')+': '+(e.message||e);if(rConn?.open){remoteStartupStatus('Connected · '+msg);remoteSend({type:'status',message:'Camera B '+msg});return}failRemoteSession(session,Error(msg))});
    p.on('open',()=>{
      if(session!==rSession)return;remoteStartupStatus('Signaling connected. Joining Camera A room…');
      let c;try{c=p.connect(ROOM,{reliable:true})}catch(e){failRemoteSession(session,e);return}rConn=c;
      const pc=c.peerConnection;if(pc){for(const event of ['iceconnectionstatechange','connectionstatechange','icegatheringstatechange'])pc.addEventListener(event,()=>updateRemoteIceStatus(c,session));poseiqIceDiagnostics(pc,'Camera B data',m=>{if(session!==rSession)return;rIceLog.push(m);remoteStartupStatus(m);if(rConn?.open)remoteSend({type:'status',message:m})});updateRemoteIceStatus(c,session)}
      c.on('data',d=>{if(session===rSession)handleRemoteData(d)});
      c.on('error',e=>{if(session!==rSession)return;if(c.open){remoteStartupStatus('Connected · data channel warning: '+(e.message||e));return}failRemoteSession(session,Error('Data channel: '+(e.message||e)))});
      c.on('close',()=>failRemoteSession(session,Error('Camera A disconnected. Open Camera A and retry with its current QR.')));
      c.on('open',async()=>{
        if(session!==rSession)return;
        clearTimeout(rStartupTimer);rStartupTimer=null;$('startError').classList.add('hidden');stage='GNM model';
        setTextIfChanged('remoteStatus','Connected · loading GNM');
        remoteStartupStatus('Connected. Loading GNM WebGPU on this phone…');
        remoteSendSourceInfo();startRemotePreview();
        remoteSend({type:'status',message:'Camera B connected · loading GNM WebGPU'});for(const m of rIceLog)remoteSend({type:'status',message:m});
        try{
          await initGNM();if(session!==rSession)return;
          rHands=makeHands(res=>{if(session===rSession)onRemoteHand(res)});rStarting=false;rRunning=true;rLastSend=0;
          $('startOverlay').classList.add('hidden');if($('cancelRemoteStartBtn'))$('cancelRemoteStartBtn').classList.add('hidden');$('flipRemoteBtn').disabled=$('endRemoteBtn').disabled=false;
          setTextIfChanged('remoteStatus','Connected');remoteStartupStatus('Face landmarks streaming to main device');
          remoteSend({type:'status',message:'Camera B GNM ready · 729 landmarks'});
          loopRemoteHands(++rLoopToken)
        }catch(e){if(session!==rSession)return;rStarting=false;const msg='GNM on Camera B: '+(e.message||e);setTextIfChanged('remoteStatus','Connected · GNM failed');remoteStartupStatus('Connected to Camera A (data + preview stay up), but '+msg+'. Tap End, then Start to retry GNM without rescanning.');remoteSend({type:'status',message:'Camera B connected but '+msg});$('startOverlay').classList.add('hidden');if($('cancelRemoteStartBtn'))$('cancelRemoteStartBtn').classList.add('hidden');$('flipRemoteBtn').disabled=$('endRemoteBtn').disabled=false}
      });
    });
  }catch(e){failRemoteSession(session,Error(stage+': '+(e.message||e)))}
}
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
function loopRemoteHands(token=rLoopToken){if(!rRunning||token!==rLoopToken)return;const t=now();if(rProcessing&&rInferStartAt&&t-rInferStartAt>INFERENCE_STALL_MS)restartRemoteTracker();if($('videoRemote').readyState>=2&&!rProcessing&&!rTrackerRestarting){rProcessing=true;remoteInputTs=t;rInferStartAt=t;rHands.send({image:$('videoRemote')}).catch(e=>{rProcessing=false;rInferStartAt=0;reportPoseIQTrackingError('Camera B',e);if(token===rLoopToken)setTextIfChanged('remoteDetail','Tracking error: '+(e.message||e))})}requestAnimationFrame(()=>loopRemoteHands(token))}
async function restartRemoteTracker(){
  const t=now();if(rTrackerRestarting||t-rLastTrackerRestartAt<TRACKER_RESTART_COOLDOWN_MS)return;
  rTrackerRestarting=true;rLastTrackerRestartAt=t;rTrackerRestartAttempts++;
  if(rTrackerRestartAttempts===1)remoteSend({type:'status',message:'Camera B tracking stalled'});
  remoteSend({type:'status',message:`Camera B PoseIQ tracking restart attempt ${rTrackerRestartAttempts}`});
  if(rTrackerRestartAttempts>=3)remoteSend({type:'status',message:'Camera B connected · tracker failed'});
  setTextIfChanged('remoteDetail',`PoseIQ tracking restart attempt ${rTrackerRestartAttempts}`);
  try{try{await rHands?.close?.()}catch(e){}ingestFilterB=Array.from({length:LANDMARK_COUNT},()=>[null,null]);const session=rSession;rHands=makeHands(res=>{if(session===rSession)onRemoteHand(res)});rProcessing=false;rInferStartAt=0;rTrackerRecovering=true}
  finally{rTrackerRestarting=false}
}
async function flipRemote(){try{$('flipRemoteBtn').disabled=true;rFacing=rFacing==='user'?'environment':'user';stopRemotePreview();rStream?.getTracks().forEach(t=>t.stop());rStream=await openCamera($('videoRemote'),rFacing);remoteSendSourceInfo();startRemotePreview();$('flipRemoteBtn').disabled=false}catch(e){$('remoteDetail').textContent=e.message;$('flipRemoteBtn').disabled=false}}
function endRemote(){releaseRemoteSession();$('remoteStatus').textContent='Ended';$('startOverlay').classList.remove('hidden');$('startError').classList.add('hidden');remoteStartupStatus('Camera stopped. Tap to start again.');$('startRemoteBtn').disabled=$('startRemoteFrontBtn').disabled=false}

addEventListener('resize',()=>{try{refreshAllCanvasLayouts();resizeThree()}catch(e){}});
