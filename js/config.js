/* PoseIQ dual-camera face 3D MVP. One file, two roles. */
const APP_VERSION='v2.3.0-gnm729';
const BUILD_SHA='v2.3.0-gnm729';
const APP_BUILD_LABEL='Build: v2.3.0 · GNM 729';
const APP_BUILD_LOG='PoseIQ Face 3D build v2.3.0 GNM 729';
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

function loadScript(urls,name){return new Promise((resolve,reject)=>{let i=0;const next=()=>{if(i>=urls.length)return reject(new Error(name+' failed to load'));const s=document.createElement('script');s.src=urls[i++];s.async=true;s.onload=()=>resolve();s.onerror=()=>{s.remove();next()};document.head.appendChild(s)};next()})}

/* v2.3.0 ICE: STUN (Hand/original, proven on iPhone) + TURN relay fallback
   (Pixel Android still ICE-fails STUN-only). TURN is only used if direct
   candidates fail; no relay forcing. Open Relay + PeerJS public TURN,
   free/no-SLA, WebRTC stays end-to-end encrypted. */
function poseiqIceServers(){return[
  {urls:'stun:stun.l.google.com:19302'},
  {urls:'stun:global.stun.twilio.com:3478'},
  {urls:'turn:openrelay.metered.ca:80',username:'openrelayproject',credential:'openrelayproject'},
  {urls:'turn:openrelay.metered.ca:443',username:'openrelayproject',credential:'openrelayproject'},
  {urls:'turn:openrelay.metered.ca:80?transport=tcp',username:'openrelayproject',credential:'openrelayproject'},
  {urls:'turns:openrelay.metered.ca:443?transport=tcp',username:'openrelayproject',credential:'openrelayproject'},
  {urls:'turn:eu-0.turn.peerjs.com:3478',username:'peerjs',credential:'peerjsp'},
  {urls:'turn:us-0.turn.peerjs.com:3478',username:'peerjs',credential:'peerjsp'}
]}
