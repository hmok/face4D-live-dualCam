/* PoseIQ dual-camera face 3D MVP. One file, two roles. */
const APP_VERSION='v2.1.0-gnm729';
const BUILD_SHA='v2.1.0-gnm729';
const APP_BUILD_LABEL='Build: v2.1.0 · GNM 729';
const APP_BUILD_LOG='PoseIQ Face 3D build v2.1.0 GNM 729';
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

// Restore the original v1.1.25 ICE config exactly (proven cross-network).
// Do not use PeerJS default TURN: the public relay is not guaranteed and
// was not part of the working original. ?direct=1 is now a harmless no-op.
function poseiqPeerOptions(){
  return {debug:2,config:{iceServers:[{urls:'stun:stun.l.google.com:19302'},{urls:'stun:global.stun.twilio.com:3478'}]}};
}
