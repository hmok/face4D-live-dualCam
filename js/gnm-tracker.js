/* GLR v4 adapter for the original Face3D tracker callback contract.
 * BlazeFace detects an ROI only; both cameras independently run the same GLR model.
 * Model Z is deliberately not used: 3D derives exclusively from stereo rays. */
let gnmRuntime=null,gnmInit=null,gnmQueue=Promise.resolve(),gnmDetector=null;
const GNM_SCHEMA='google.glr-v4.729';
let lastGnmStatusSent='';
/* v2.6.0 stage timing (speed only): rolling medians, screenshot-able HUD.
   Genuine inference ms is the runtime's own inferMs, never interpolated. */
const gnmStage={det:[],crop:[],infer:[],overlay:[],detCalls:0,detSkipped:0};
function gnmStagePush(k,ms){try{const a=gnmStage[k];if(!a||!Number.isFinite(ms))return;a.push(ms);if(a.length>60)a.shift()}catch(e){}}
function gnmStageMedian(k){const a=[...(gnmStage[k]||[])].sort((x,y)=>x-y);return a.length?a[Math.floor(a.length/2)]:NaN}
function gnmStageText(){const f=v=>Number.isFinite(v)?v.toFixed(0):'--';const tot=gnmStage.detCalls+gnmStage.detSkipped;return 'det '+f(gnmStageMedian('det'))+' ms (reuse '+(tot?Math.round(100*gnmStage.detSkipped/tot):0)+'%) · crop '+f(gnmStageMedian('crop'))+' ms · infer '+f(gnmStageMedian('infer'))+' ms · overlay '+f(gnmStageMedian('overlay'))+' ms'}
function gnmStatus(msg){const el=document.getElementById('gnmStatus');if(el)el.textContent=msg;if(typeof ROLE!=='undefined'&&ROLE==='camera'){const r=document.getElementById('remoteDetail'),p=document.getElementById('startProgress');if(r)r.textContent=msg;if(p)p.textContent=msg;
  /* Forward phone GNM status to main log (deduped; only marked
     sent once the data channel is open, so an early failure still
     reports on the next tracker attempt after connect). */
  try{if(msg!==lastGnmStatusSent&&typeof remoteSend==='function'&&typeof rConn!=='undefined'&&rConn?.open){remoteSend({type:'status',message:'GNM: '+msg});lastGnmStatusSent=msg}}catch(e){}}
  console.log('[Face3D GNM]',msg)}
async function initGNM(){
  if(gnmRuntime)return gnmRuntime;
  if(gnmInit)return gnmInit;
  gnmInit=(async()=>{
    if(!navigator.gpu||!isSecureContext)throw Error('Use current Chrome/Edge with WebGPU and hardware acceleration (localhost or trusted HTTPS).');
    gnmStatus('Checking GNM deployment files…');
    if(!globalThis.crossOriginIsolated)console.warn('[Face3D GNM] Not cross-origin isolated (Hand-exact headers: no COOP/COEP). GNM must load without isolation; if it fails here, headers are the A/B variable.');
    await Promise.all([
      ['litert/dist/index.js', null, /javascript|ecmascript/i],
      ['litert/wasm-utils/index.js', null, /javascript|ecmascript/i],
      ['litert/wasm/litert_wasm_jspi_internal.js', null, /javascript|ecmascript/i],
      ['litert/wasm/litert_wasm_jspi_internal.wasm',12561552,null],
      ['mediapipe/vision_bundle.mjs',null,/javascript|ecmascript/i],
      ['mediapipe/wasm/vision_wasm_internal.js',null,/javascript|ecmascript/i],
      ['mediapipe/wasm/vision_wasm_internal.wasm',9423986,null],
      ['mediapipe/blaze_face_short_range.tflite',229746,null]
    ].map(async ([path,size,mime])=>{
      const url=PoseIQ.vendorUrl(path);
      const res=await fetch(url,{method:'HEAD',cache:'no-cache'});
      if(!res.ok)throw Error('Deployment file '+path+' returned HTTP '+res.status+'; redeploy the full ZIP.');
      const type=res.headers.get('Content-Type')||'';
      if(type.includes('text/html')||(mime&&!mime.test(type)))throw Error('Incorrect MIME for '+path+': '+type);
      const n=res.headers.get('Content-Length');
      if(size&&n&&Number(n)!==size&&!res.headers.get('Content-Encoding'))throw Error('Incomplete deployment file '+path);
    }));
    gnmStatus('Loading bundled GNM model (33 MB)…');
    const r=await fetch(PoseIQ.vendorUrl('models/glr_adjx_fixed.tflite'));
    if(!r.ok)throw Error('Model HTTP '+r.status);
    const bytes=await r.arrayBuffer();
    if(bytes.byteLength!==33359480||String.fromCharCode(...new Uint8Array(bytes,4,4))!=='TFL3')throw Error('Incorrect GNM model file');
    const runtime=PoseIQ.createRuntime('webgpu',{},s=>gnmStatus(s));
    try{
      gnmStatus('Compiling WebGPU model…');await runtime.load(bytes);
      const warm=await runtime.infer(new Uint8Array(448*448*3).fill(128));
      gnmStatus('Loading face ROI detector…');
      const vision=await import(PoseIQ.vendorUrl('mediapipe/vision_bundle.mjs'));
      const files=await vision.FilesetResolver.forVisionTasks(PoseIQ.vendorUrl('mediapipe/wasm'));
      gnmDetector=await vision.FaceDetector.createFromOptions(files,{baseOptions:{modelAssetPath:PoseIQ.vendorUrl('mediapipe/blaze_face_short_range.tflite'),delegate:'CPU'},runningMode:'IMAGE',minDetectionConfidence:.35});
      gnmRuntime=runtime;
      gnmStatus('GNM ready · 729 landmarks · '+(runtime.info.isFullyAccelerated===true?'WebGPU fully delegated':runtime.info.isFullyAccelerated===false?'WebGPU with non-GPU operations':'WebGPU delegation unverified')+' · warmup '+warm.inferMs.toFixed(0)+' ms');
      return runtime;
    }catch(e){runtime.close();throw e}
  })();
  try{return await gnmInit}catch(e){gnmStatus('GNM failed: '+e.message);throw e}finally{gnmInit=null}
}
function gnmQuantile(a,q){const s=Array.from(a).filter(Number.isFinite).sort((a,b)=>a-b);return s.length?s[Math.floor(q*(s.length-1))]:NaN}
function gnmMapOutput(out,roi,w,h){
  if(!out?.xy||out.xy.length!==1458||out?.variance?.length!==729||!w||!h||!(roi.side>0))return null;
  const xs=[],ys=[],points=[];
  for(let i=0;i<729;i++){
    const u=out.xy[2*i],v=out.xy[2*i+1],variance=out.variance[i];
    if(!Number.isFinite(u)||!Number.isFinite(v)||!Number.isFinite(variance)||variance<0)return null;
    xs.push(u);ys.push(v);
    points.push({x:(roi.x+u*roi.side/448)/w,y:(roi.y+v*roi.side/448)/h,z:0,sigma:Math.sqrt(variance),sigmaPx:Math.sqrt(variance)*roi.side/448});
  }
  const sx=gnmQuantile(xs,.95)-gnmQuantile(xs,.05),sy=gnmQuantile(ys,.95)-gnmQuantile(ys,.05);
  if(sx<20||sy<20||sx<.30*sy||sy<.15*sx)return null;
  return points;
}
function makeGNMTracker(callback){
  const frame=document.createElement('canvas'),crop=document.createElement('canvas'),detCanvas=document.createElement('canvas');
  crop.width=crop.height=448;
  const fctx=frame.getContext('2d',{alpha:false}),ctx=crop.getContext('2d',{alpha:false,willReadFrequently:true}),dctx=detCanvas.getContext('2d',{alpha:false}),rgb=new Uint8Array(448*448*3);
  let closed=false,lastRoi=null,lastCentre=null,frameCount=0;
  return {
    async send({image}){
      if(closed)return;
      const w=image.videoWidth||image.naturalWidth||image.width,h=image.videoHeight||image.naturalHeight||image.height;
      if(!w||!h){callback({multiFaceLandmarks:[]});return}
      if(frame.width!==w)frame.width=w;if(frame.height!==h)frame.height=h;
      // Freeze pixels synchronously at the captured timestamp, before asynchronous work.
      fctx.drawImage(image,0,0,w,h);
      const task=async()=>{
        if(closed)return;
        const runtime=await initGNM();if(closed)return;
        /* v2.6.0 ROI reuse: detector was full-frame CPU every send, both
           cameras, serial queue. Reuse last ROI; re-detect first frame,
           every 12th, after lost/collapsed, or centre moved >25% side.
           Any reuse-path error falls back to the v2.5.1 detector path.
           Detector input downscaled to max 640 wide, bbox scaled back
           by exact 1/scale. Model/crop/sanity checks unchanged. */
        frameCount++;
        const detT0=performance.now();
        let roi=null;
        try{
          const centreMoved=lastRoi&&lastCentre&&Math.hypot(lastCentre.x-(lastRoi.x+lastRoi.side/2),lastCentre.y-(lastRoi.y+lastRoi.side/2))>0.25*lastRoi.side;
          if(lastRoi&&frameCount%12!==0&&!centreMoved)roi=lastRoi;
        }catch(e){roi=null}
        if(roi)gnmStage.detSkipped++;
        else{
          gnmStage.detCalls++;
          const scale=Math.min(1,640/w);
          let detInput=frame;
          if(scale<1){const dw=Math.max(1,Math.round(w*scale)),dh=Math.max(1,Math.round(h*scale));if(detCanvas.width!==dw)detCanvas.width=dw;if(detCanvas.height!==dh)detCanvas.height=dh;dctx.drawImage(frame,0,0,dw,dh);detInput=detCanvas}
          const det=gnmDetector.detect(detInput)?.detections?.[0];
          if(!det?.boundingBox){lastRoi=null;lastCentre=null;gnmStagePush('det',performance.now()-detT0);callback({multiFaceLandmarks:[]});return}
          const b=det.boundingBox,inv=1/scale;
          roi=PoseIQ.expandBoxToRoi({x:b.originX*inv,y:b.originY*inv,w:b.width*inv,h:b.height*inv},1.5);
        }
        gnmStagePush('det',performance.now()-detT0);
        const d=PoseIQ.roiDrawParams(roi,w,h,448);
        if(!d||roi.side<40){lastRoi=null;lastCentre=null;callback({multiFaceLandmarks:[]});return}
        const cropT0=performance.now();
        ctx.fillStyle='#000';ctx.fillRect(0,0,448,448);
        ctx.drawImage(frame,d.sx,d.sy,d.sw,d.sh,d.dx,d.dy,d.dw,d.dh);
        PoseIQ.rgbaToRgb(ctx.getImageData(0,0,448,448).data,rgb);
        gnmStagePush('crop',performance.now()-cropT0);
        let out;try{out=await runtime.infer(rgb)}catch(e){if(/timed out|worker stopped/i.test(e.message)){runtime.close();gnmRuntime=null;gnmDetector?.close?.();gnmDetector=null}throw e}if(closed)return;
        gnmStagePush('infer',out.inferMs);
        const points=gnmMapOutput(out,roi,w,h);
        try{
          if(points){
            let minX=1,minY=1,maxX=0,maxY=0;
            for(const p of points){if(p.x<minX)minX=p.x;if(p.x>maxX)maxX=p.x;if(p.y<minY)minY=p.y;if(p.y>maxY)maxY=p.y}
            lastCentre={x:(minX+maxX)/2*w,y:(minY+maxY)/2*h};
            const derived=PoseIQ.expandBoxToRoi({x:minX*w,y:minY*h,w:(maxX-minX)*w,h:(maxY-minY)*h},1.5);
            lastRoi=derived.side>=40?derived:roi;
          }else{lastRoi=null;lastCentre=null}
        }catch(e){lastRoi=null;lastCentre=null}
        callback({multiFaceLandmarks:points?[points]:[]});
        const el=document.getElementById('gnmFrameStatus');
        if(el)el.textContent=points?'Last inference '+out.inferMs.toFixed(0)+' ms · median predicted σ '+gnmQuantile(points.map(p=>p.sigma),.5).toFixed(1)+' crop px · '+gnmStageText():'Rejected invalid/collapsed model output · '+gnmStageText();
      };
      const job=gnmQueue.then(task);gnmQueue=job.catch(()=>{});return job;
    },
    close(){closed=true;lastRoi=null;lastCentre=null}
  };
}
