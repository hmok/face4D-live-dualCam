function clamp(v,a,b){return Math.max(a,Math.min(b,v))}
function now(){return Date.now()}
function roomId(){return 'poseiq-face3d-'+Math.random().toString(36).slice(2,8)+'-'+Date.now().toString(36).slice(-5)}
function joinUrl(room){const u=new URL(location.href);u.search='';if(params.get('direct')==='1')u.searchParams.set('direct','1');u.searchParams.set('role','camera');u.searchParams.set('room',room);return u.href}
function qrUrl(url){try{if(window.QRious)return new QRious({value:url,size:360,level:'M'}).toDataURL()}catch(e){}return 'data:,'}
function logLine(s){const el=$('log');if(!el)return;const t=new Date().toLocaleTimeString();el.textContent=`[${t}] ${s}\n`+el.textContent.slice(0,8000)}
function setPill(id,text,kind=''){const e=$(id);if(!e)return;e.textContent=text;e.className='pill '+kind}
function markRate(times,t=now()){times.push(t);while(times.length&&t-times[0]>RATE_WINDOW_MS)times.shift()}
function rateHz(times,t=now()){while(times.length&&t-times[0]>RATE_WINDOW_MS)times.shift();return times.length>1?(times.length-1)/Math.max(.001,(times[times.length-1]-times[0])/1000):0}
function ageText(t){return t?Math.max(0,now()-t).toFixed(0)+' ms':'--'}
function hzAgeText(times,lastAt){const hz=rateHz(times);return hz.toFixed(1)+' Hz · age '+ageText(lastAt)}
const poseiqTrackingErrorLog=new Map();
function trackingLog(camera,msg){if(camera==='Camera B')remoteSend({type:'status',message:msg});else logLine(msg)}
function reportPoseIQTrackingError(camera,e){
  const msg=(e&&e.message)||String(e),key=camera+'|'+msg,t=now(),rec=poseiqTrackingErrorLog.get(key)||{count:0,last:0,stacked:false};
  rec.count++;
  if(!rec.stacked){console.error(camera+' PoseIQ tracking error',e&&e.stack||e);rec.stacked=true}
  if(!rec.last||t-rec.last>3000){trackingLog(camera,`${camera} PoseIQ tracking error: ${msg}${rec.count>1?` · repeated ${rec.count-1} times`:''}`);rec.count=0;rec.last=t}
  poseiqTrackingErrorLog.set(key,rec)
}


const canvasLayoutCache=new WeakMap(),canvasObserverCache=new WeakMap();
function updateCanvasLayout(video,canvas){
  const r=video.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2);if(!r.width||!r.height)return null;
  const sw=video.videoWidth||1280,sh=video.videoHeight||720,scale=Math.min(r.width/sw,r.height/sh),dw=sw*scale,dh=sh*scale;
  const pxW=Math.max(1,Math.round(r.width*dpr)),pxH=Math.max(1,Math.round(r.height*dpr));
  if(canvas.width!==pxW)canvas.width=pxW;if(canvas.height!==pxH)canvas.height=pxH;
  const cssW=r.width+'px',cssH=r.height+'px';if(canvas.style.width!==cssW)canvas.style.width=cssW;if(canvas.style.height!==cssH)canvas.style.height=cssH;
  const ctx=canvas.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);
  const info={ctx,w:r.width,h:r.height,x:(r.width-dw)/2,y:(r.height-dh)/2,dw,dh,dpr,sw,sh};
  canvasLayoutCache.set(video,info);return info
}
function ensureCanvasObserver(video,canvas){
  if(canvasObserverCache.has(video))return;
  const refresh=()=>updateCanvasLayout(video,canvas),ro=new ResizeObserver(refresh);
  ro.observe(video);canvasObserverCache.set(video,ro);
  video.addEventListener('loadedmetadata',refresh);video.addEventListener('resize',refresh);requestAnimationFrame(refresh)
}
function fitCanvasToVideo(video,canvas){
  ensureCanvasObserver(video,canvas);
  return canvasLayoutCache.get(video)||updateCanvasLayout(video,canvas)
}
function refreshAllCanvasLayouts(){
  for(const [vId,cId] of [['videoA','overlayA'],['videoB','overlayB'],['videoRemote','overlayRemote']]){
    const v=$(vId),c=$(cId);if(v&&c)updateCanvasLayout(v,c)
  }
}
function drawHand(video,canvas,lm,mirror=false){
  const f=fitCanvasToVideo(video,canvas);if(!f)return;
  const {ctx,w,h,x,y,dw,dh}=f;ctx.clearRect(0,0,w,h);lm=sanitizeLandmarks(lm);if(!lm)return;
  const pt=p=>({x:x+(mirror?1-p.x:p.x)*dw,y:y+p.y*dh});
  ctx.save();ctx.strokeStyle='#b99cff';ctx.fillStyle='#43efba';ctx.lineWidth=1.2;ctx.lineCap='round';
  for(const [a,b] of POSEIQ_FACE_LINKS){if(!gnmUsable(lm[a])||!gnmUsable(lm[b]))continue;const A=pt(lm[a]),B=pt(lm[b]);ctx.beginPath();ctx.moveTo(A.x,A.y);ctx.lineTo(B.x,B.y);ctx.stroke()}
  for(let i=0;i<lm.length;i++){const q=pt(lm[i]);ctx.fillStyle=lm[i].sigma<=4?'#43efba':lm[i].sigma<=10?'#ffd166':'#ff7272';ctx.beginPath();ctx.arc(q.x,q.y,1.3,0,Math.PI*2);ctx.fill()}
  ctx.restore()
}

async function openCamera(video,facing='environment'){
  const constraints={video:{facingMode:{ideal:facing},width:{ideal:1280,max:1920},height:{ideal:720,max:1080},frameRate:{ideal:30,max:30}},audio:false};
  let s;try{s=await navigator.mediaDevices.getUserMedia(constraints)}catch(e){s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:facing}},audio:false})}
  video.srcObject=s;await video.play();return s;
}
function makeHands(onResults){return makeGNMTracker(onResults)}
function firstHand(res){return res?.multiFaceLandmarks?.[0]||null}
function firstHandedness(res){return null}


const uiState=new Map();
function setTextIfChanged(id,text){if(uiState.get(id)===text)return;uiState.set(id,text);const e=$(id);if(e)e.textContent=text}
function setHandIndicator(id,hasHand){const val=hasHand?'1':'0';if(uiState.get(id)===val)return;uiState.set(id,val);const e=$(id);if(!e)return;e.textContent=hasHand?'Face ✓':'No face';e.className='hand-status '+(hasHand?'good':'warn')}
