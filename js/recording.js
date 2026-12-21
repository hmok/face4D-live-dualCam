let datasetRecording={active:false,pairs:[],samples3d:[],startedAt:0,session:null,lastPairKey:'',timer:null,includeVideos:false,video:null};

function recordingCameraMeta(){
  const a=$('videoA'),b=$('videoB');
  let am={},bm={};
  try{am=getVideoMeta(a,streamA)}catch(_){}
  try{bm=remoteMeta||getVideoMeta(b,null)}catch(_){}
  return{cameraA:am,cameraB:bm}
}
function updateRecordingStatus(text){
  const el=$('recordingStatus');if(el)el.textContent=text
}
function recordingPairKey(pair){
  if(!pair)return'';
  const a=Number(pair.a?.ts)||0,b=Number(pair.b?.remoteTs??pair.b?.ts)||0;
  return`${a.toFixed(3)}|${b.toFixed(3)}`
}
function cloneRecordingPair(pair){
  if(!pair?.a?.landmarks||!pair?.b?.landmarks)return null;
  const a={...pair.a,landmarks:cloneLm(pair.a.landmarks),calLandmarks:cloneLm(pair.a.calLandmarks||pair.a.landmarks)};
  const b={...pair.b,landmarks:cloneLm(pair.b.landmarks),calLandmarks:cloneLm(pair.b.calLandmarks||pair.b.landmarks)};
  return{
    a,b,
    rawA:cloneLm(pair.rawA||pair.a.landmarks),
    rawB:cloneLm(pair.rawB||pair.b.landmarks),
    delta:Number(pair.delta)||Math.abs((Number(a.ts)||0)-(Number(b.ts)||0))
  }
}
function recording3dSample(pair){
  const pts=Array.isArray(lastRaw3D)?lastRaw3D.map(p=>p&&p.length>=3?[Number(p[0]),Number(p[1]),Number(p[2])]:null):[];
  const mm=metricScaleMm!=null&&Number.isFinite(metricScaleMm)?pts.map(p=>p?p.map(v=>v*metricScaleMm):null):null;
  return{
    id:datasetRecording.samples3d.length+1,
    hostTs:Number(pair?.a?.ts)||now(),
    deltaMs:Number(pair?.delta)||0,
    points3d:pts,
    points3dMm:mm,
    metricScaleMm:metricScaleMm!=null&&Number.isFinite(metricScaleMm)?metricScaleMm:null
  }
}
function captureLiveStereoForRecording(){
  if(!datasetRecording.active||!lastStereoPair)return;
  const key=recordingPairKey(lastStereoPair);if(!key||key===datasetRecording.lastPairKey)return;
  const pair=cloneRecordingPair(lastStereoPair);if(!pair)return;
  datasetRecording.lastPairKey=key;
  datasetRecording.pairs.push(pair);
  datasetRecording.samples3d.push(recording3dSample(pair));
  updateRecordingStatus(`Recording stereo + 3D data: ${datasetRecording.pairs.length} frames${datasetRecording.includeVideos?' · videos on':''}`)
}
function preferredRecordingMime(){
  if(typeof MediaRecorder==='undefined')return'';
  const types=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm','video/mp4'];
  return types.find(t=>{try{return MediaRecorder.isTypeSupported?.(t)}catch(_){return false}})||''
}
function startOneVideoRecorder(stream,label){
  if(!stream||typeof MediaRecorder==='undefined')return null;
  const mime=preferredRecordingMime(),chunks=[];
  let recorder;
  try{recorder=mime?new MediaRecorder(stream,{mimeType:mime}):new MediaRecorder(stream)}catch(e){logLine(`${label} video recorder unavailable: ${e.message}`);return null}
  recorder.ondataavailable=e=>{if(e.data&&e.data.size)chunks.push(e.data)};
  try{recorder.start(1000)}catch(e){logLine(`${label} video recorder failed to start: ${e.message}`);return null}
  return{label,recorder,chunks,mime:recorder.mimeType||mime||'video/webm',blob:null}
}
function startVideoRecording(){
  const aStream=streamA||$('videoA')?.srcObject||null,bStream=$('videoB')?.srcObject||null;
  const a=startOneVideoRecorder(aStream,'Camera A'),b=startOneVideoRecorder(bStream,'Camera B');
  if(!a||!b){
    try{if(a?.recorder?.state!=='inactive')a.recorder.stop()}catch(_){}
    try{if(b?.recorder?.state!=='inactive')b.recorder.stop()}catch(_){}
    return null
  }
  return{a,b}
}
function stopOneVideoRecorder(item){
  return new Promise(resolve=>{
    if(!item?.recorder)return resolve(null);
    const r=item.recorder;
    const done=()=>{item.blob=new Blob(item.chunks,{type:item.mime||r.mimeType||'video/webm'});resolve(item.blob)};
    if(r.state==='inactive')return done();
    r.addEventListener('stop',done,{once:true});
    try{r.stop()}catch(_){done()}
  })
}
async function stopVideoRecording(){
  if(!datasetRecording.video)return;
  await Promise.all([stopOneVideoRecorder(datasetRecording.video.a),stopOneVideoRecorder(datasetRecording.video.b)])
}
function buildRecordedSession(){
  const meta=recordingCameraMeta();
  const session=poseiqSessionFromPairs(datasetRecording.pairs,{...meta,offsetMs:clockOffset,rttMs:clockRTT,dfovA:fixedIntrinsics?.dfovA||Number($('fovAInput')?.value)||74,dfovB:fixedIntrinsics?.dfovB||Number($('fovBInput')?.value)||74});
  session.measurement3d={
    coordinateFrame:'PoseIQ reconstruction coordinates; points3dMm is present only when metric scale was locked during recording.',
    frames:datasetRecording.samples3d
  };
  session.recording={
    startedAtMs:datasetRecording.startedAt,
    includeVideos:datasetRecording.includeVideos,
    videoA:datasetRecording.video?.a?{mimeType:datasetRecording.video.a.mime||'',file:'camera-a'+recordingVideoExtension(datasetRecording.video.a.mime)}:null,
    videoB:datasetRecording.video?.b?{mimeType:datasetRecording.video.b.mime||'',file:'camera-b'+recordingVideoExtension(datasetRecording.video.b.mime)}:null
  };
  return session
}
function recordingVideoExtension(mime=''){
  return String(mime).includes('mp4')?'.mp4':'.webm'
}
function startDatasetRecording(){
  if(!calibration||!lastStereoPair){updateRecordingStatus('Finish calibration and show the face in both cameras first.');return}
  const includeVideos=!!$('recordVideosCheck')?.checked;
  datasetRecording={active:true,pairs:[],samples3d:[],startedAt:now(),session:null,lastPairKey:'',timer:null,includeVideos,video:null};
  if(includeVideos){
    datasetRecording.video=startVideoRecording();
    if(!datasetRecording.video){datasetRecording.includeVideos=false;updateRecordingStatus('Video recording unavailable here · recording data only');logLine('Video recording unavailable; continuing with stereo + 3D data only.')}
  }
  datasetRecording.timer=setInterval(captureLiveStereoForRecording,16);
  captureLiveStereoForRecording();
  $('startRecordBtn').disabled=true;$('stopRecordBtn').disabled=false;$('downloadSessionBtn').disabled=true;
  updateRecordingStatus(`Recording stereo + 3D data: ${datasetRecording.pairs.length} frames${datasetRecording.includeVideos?' · videos on':''}`);
  logLine(`Dataset recording started${datasetRecording.includeVideos?' with Camera A + B video':''}.`)
}
async function stopDatasetRecording(){
  if(!datasetRecording.active)return;
  captureLiveStereoForRecording();
  if(datasetRecording.timer)clearInterval(datasetRecording.timer);
  datasetRecording.timer=null;datasetRecording.active=false;
  if(datasetRecording.includeVideos){updateRecordingStatus('Finalising videos…');await stopVideoRecording()}
  datasetRecording.session=buildRecordedSession();
  $('startRecordBtn').disabled=false;$('stopRecordBtn').disabled=true;$('downloadSessionBtn').disabled=datasetRecording.session.frames.length===0;
  updateRecordingStatus(`Recorded ${datasetRecording.session.frames.length} stereo + 3D frames${datasetRecording.includeVideos?' · 2 videos ready':''}`);
  logLine(`Dataset recording stopped with ${datasetRecording.session.frames.length} stereo + 3D frames.`)
}
function downloadBlob(blob,filename){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=filename;document.body?.appendChild?.(a);a.click();a.remove?.();setTimeout(()=>URL.revokeObjectURL(a.href),1500)
}
async function downloadDatasetSession(){
  if(datasetRecording.active)await stopDatasetRecording();
  const session=datasetRecording.session||buildRecordedSession();
  if(!session.frames.length){updateRecordingStatus('Nothing recorded yet.');return}
  const base=session.sessionId||('poseiq-session-'+Date.now().toString(36));
  downloadBlob(new Blob([JSON.stringify(session,null,2)],{type:'application/json'}),`${base}.json`);
  if(datasetRecording.includeVideos){
    const a=datasetRecording.video?.a,b=datasetRecording.video?.b;
    if(a?.blob?.size)downloadBlob(a.blob,`${base}-camera-a${recordingVideoExtension(a.mime)}`);
    if(b?.blob?.size)downloadBlob(b.blob,`${base}-camera-b${recordingVideoExtension(b.mime)}`)
  }
  updateRecordingStatus(`Downloaded data${datasetRecording.includeVideos?' + Camera A/B videos':''}`);
  logLine(`PoseIQ session exported${datasetRecording.includeVideos?' with Camera A + B videos':''}.`)
}
function initRecordingUI(){
  if(ROLE!=='main')return;
  const start=$('startRecordBtn'),stop=$('stopRecordBtn'),download=$('downloadSessionBtn');
  if(!start||!stop||!download)return;
  start.onclick=startDatasetRecording;stop.onclick=()=>{stopDatasetRecording().catch(e=>{updateRecordingStatus('Could not stop recording cleanly');logLine('Recorder stop error: '+e.message)})};download.onclick=()=>{downloadDatasetSession().catch(e=>{updateRecordingStatus('Download failed');logLine('Recorder download error: '+e.message)})};
  stop.disabled=true;download.disabled=true;updateRecordingStatus('Recorder idle')
}
