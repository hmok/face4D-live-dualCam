/* PoseIQ dual-camera face 3D MVP. One file, two roles. */
const APP_VERSION='v2.4.0-gnm729';
const BUILD_SHA='v2.4.0-gnm729';
const APP_BUILD_LABEL='Build: v2.4.0 · GNM 729';
const APP_BUILD_LOG='PoseIQ Face 3D build v2.4.0 GNM 729';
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

/* v2.4.0 ICE: exact v2.2.0/Hand STUN-only, inline at both Peer sites.
   Do NOT re-add TURN: the v2.3 8-server TURN list (incl. TURN-over-TLS)
   regressed iPhone connection that worked STUN-only in v2.2.0
   (WebKit bug 219274: Safari TURN-TLS relay CA failures). */
