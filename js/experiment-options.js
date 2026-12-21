/* PoseIQ v1.1.23 experimental options.
   Defaults intentionally preserve v1.1.22 behaviour:
   - filtered calibration landmarks: ON
   - Camera B video preview: ON
   Core calibration/reconstruction math is not modified here. */
let filteredCalibrationEnabled=false;
let cameraBPreviewEnabled=true;
let remoteCalibrationEnabled=false;

function calibrationPacketForExperiment(packet){
  if(!packet)return packet;
  const source=filteredCalibrationEnabled?(packet.calLandmarks||packet.landmarks):packet.landmarks;
  return{...packet,landmarks:source?cloneLm(source):source}
}
function configuredCameraBJoinUrl(room){
  const u=new URL(joinUrl(room));
  if(!cameraBPreviewEnabled)u.searchParams.set('preview','0');
  return u.href
}
function refreshCameraBJoinLink(){
  if(!mainRoom)return;
  const url=configuredCameraBJoinUrl(mainRoom),link=$('joinLink'),qr=$('qr');
  if(link)link.textContent=url;
  if(qr)qr.src=qrUrl(url)
}
function setExperimentControlsLocked(locked){
  const a=$('filteredCalibrationToggle'),b=$('cameraBPreviewToggle'),c=$('remoteCalibrationToggle');
  if(a)a.disabled=!!locked;
  if(b)b.disabled=!!locked;
  if(c)c.disabled=!!locked
}
function applyCameraBPreviewSetting(){
  refreshCameraBJoinLink();
  mainSend({type:'command',command:'camera-preview',enabled:cameraBPreviewEnabled});
  if(!cameraBPreviewEnabled){
    try{mediaCall?.close?.()}catch(e){}
    mediaCall=null;
    const v=$('videoB');if(v)v.srcObject=null;
    if(typeof stopMainBPreviewTracking==='function')stopMainBPreviewTracking();
    logLine('Camera B preview off · landmarks only.')
  }else logLine('Camera B preview on.')
}
function initExperimentOptions(){
  const filtered=$('filteredCalibrationToggle'),preview=$('cameraBPreviewToggle'),remote=$('remoteCalibrationToggle');
  if(filtered){
    filtered.checked=false;
    filtered.onchange=()=>{
      filteredCalibrationEnabled=!!filtered.checked;
      logLine(`Calibration input: ${filteredCalibrationEnabled?'filtered landmarks (experimental)':'raw landmarks'}.`)
    }
  }
  if(preview){
    preview.checked=true;
    preview.onchange=()=>{cameraBPreviewEnabled=!!preview.checked;applyCameraBPreviewSetting()}
  }
  if(remote){
    remote.checked=false;
    remote.onchange=()=>{remoteCalibrationEnabled=!!remote.checked;logLine(`Final calibration solver: ${remoteCalibrationEnabled?'Netlify test':'Local (current)'}.`)}
  }
  refreshCameraBJoinLink();
  setExperimentControlsLocked(false)
}
