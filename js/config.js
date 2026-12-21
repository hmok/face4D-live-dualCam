/* PoseIQ dual-camera face 3D MVP. One file, two roles. */
const APP_VERSION='v2.1.1-gnm729';
const BUILD_SHA='v2.1.1-gnm729';
const APP_BUILD_LABEL='Build: v2.1.1 · GNM 729';
const APP_BUILD_LOG='PoseIQ Face 3D build v2.1.1 GNM 729';
console.log(APP_BUILD_LOG);
const $=id=>document.getElementById(id);
document.getElementById('buildId')?.append(APP_BUILD_LABEL);
const params=new URLSearchParams(location.search);
const ROLE=params.get('role')==='camera'?'camera':'main';
const ROOM=params.get('room')||'';
const LANDMARK_COUNT=729;
const POSEIQ_FACE_LINKS=GNM_CONNECTIONS;
// Geometry samples are selected per synchronized pair from spatially spread, low-uncertainty correspondences.
const CAL_LANDMARKS=Array.from({length:LANDMARK_COUNT},(_,i)=>i);
const CAL_SAMPLE_LIMIT=32;
// No anatomical rigidity is assumed for lips, tongue, eyes or other GNM landmarks.
const RIGID_BONES=[];
const INFERENCE_STALL_MS=35000,TRACKING_STALE_MS=1000,TRACKER_RESTART_COOLDOWN_MS=5000,RATE_WINDOW_MS=4000;
let depsReady=false, depErrors=[];

function loadScript(urls,name,timeoutMs=3000){return new Promise((resolve,reject)=>{let i=0;const next=()=>{if(i>=urls.length)return reject(new Error(name+' failed to load'));const s=document.createElement('script'),url=urls[i++];s.async=true;if(url.startsWith('https:')&&new URL(url).origin!==location.origin)s.crossOrigin='anonymous';s.src=url;let done=false;const timer=setTimeout(fail,timeoutMs);function fail(){if(done)return;done=true;clearTimeout(timer);s.remove();next()}s.onload=()=>{if(done)return;done=true;clearTimeout(timer);resolve()};s.onerror=fail;document.head.appendChild(s)};next()})}

// v2.1.1 ICE: Hossein's v2.1.0 test proved signaling OK, ICE failed
// (STUN-only, same Wi-Fi host/mDNS/hairpin). Add TURN relay candidates:
// Open Relay (public demo creds) + PeerJS TURN (creds from vendored
// peerjs.min.js defaultConfig). Free public TURN = no SLA; only encrypted
// WebRTC traverses it; production needs PoseIQ's own TURN server.
// ?relay=1 forces iceTransportPolicy 'relay' (TURN only) for diagnosis.
function poseiqPeerOptions(){
  const relay=params.get('relay')==='1';
  return {debug:2,config:{iceTransportPolicy:relay?'relay':'all',iceServers:[
    {urls:'stun:stun.l.google.com:19302'},
    {urls:'stun:global.stun.twilio.com:3478'},
    {urls:['turn:openrelay.metered.ca:80','turn:openrelay.metered.ca:443','turn:openrelay.metered.ca:80?transport=tcp','turns:openrelay.metered.ca:443?transport=tcp'],username:'openrelayproject',credential:'openrelayproject'},
    {urls:['turn:eu-0.turn.peerjs.com:3478','turn:us-0.turn.peerjs.com:3478'],username:'peerjs',credential:'peerjsp'}
  ]}};
}
// Compact ICE diagnostics: candidate TYPES only, never IP addresses.
// report(msg) is logLine on Camera A, status+send on Camera B.
function poseiqIceDiagnostics(pc,label,report){
  if(!pc||pc.__poseiqIceDiag)return;pc.__poseiqIceDiag=true;
  const counts={},seenErr=new Set();let gathered=false;
  const summary=()=>Object.keys(counts).sort().map(k=>k+'×'+counts[k]).join(' ')||'none yet';
  pc.addEventListener('icecandidate',e=>{
    if(e.candidate){const k=(e.candidate.type||'?')+'/'+(e.candidate.protocol||'?');counts[k]=(counts[k]||0)+1}
    else if(!gathered){gathered=true;report(label+' ICE candidates gathered: '+summary())}
  });
  pc.addEventListener('icecandidateerror',e=>{
    let host='?';try{host=new URL(e.url).hostname}catch(_){}
    const k=host+':'+e.errorCode;if(seenErr.has(k))return;seenErr.add(k);
    report(label+' ICE candidate error '+e.errorCode+' via '+host);
  });
  pc.addEventListener('iceconnectionstatechange',async()=>{
    const s=pc.iceConnectionState;
    report(label+' ICE '+s+' · candidates '+summary());
    if(s==='connected'||s==='completed'){
      try{const stats=await pc.getStats(),byId={};let pair=null;
        stats.forEach(r=>{byId[r.id]=r;if(r.type==='candidate-pair'&&(r.nominated||r.state==='succeeded'))pair=r});
        if(pair)report(label+' ICE selected pair: '+(byId[pair.localCandidateId]?.candidateType||'?')+' ↔ '+(byId[pair.remoteCandidateId]?.candidateType||'?'));
      }catch(_){}
    }
  });
}
