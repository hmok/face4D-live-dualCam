const fs=require('fs'),vm=require('vm'),assert=require('assert');
const src=fs.readFileSync(__dirname+'/../js/recording.js','utf8');

function makeCtx({withMediaRecorder=false}={}){
  const els={
    videoA:{srcObject:{id:'A'}},videoB:{srcObject:{id:'B'}},
    startRecordBtn:{disabled:false},stopRecordBtn:{disabled:true},downloadSessionBtn:{disabled:true},
    recordingStatus:{textContent:''},recordVideosCheck:{checked:false},fovAInput:{value:'74'},fovBInput:{value:'74'}
  };
  const ctx={
    console,Blob,Promise,setTimeout:(fn)=>{fn();return 1},clearTimeout(){},setInterval:()=>1,clearInterval(){},
    ROLE:'main',calibration:{P1:1},lastStereoPair:null,lastRaw3D:null,metricScaleMm:null,clockOffset:2,clockRTT:15,fixedIntrinsics:{dfovA:74,dfovB:74},streamA:{id:'A'},remoteMeta:{width:640,height:480,frameRate:30,facing:'environment'},
    now:()=>1000,cloneLm:lm=>lm?lm.map(p=>({...p})):lm,
    getVideoMeta:()=>({width:1280,height:720,frameRate:30,facing:'environment'}),
    poseiqSessionFromPairs:(pairs,meta)=>({schema:'poseiq.stereo-session.v1',sessionId:'test-session',createdAt:'now',frames:pairs.map((p,i)=>({id:i+1,deltaMs:p.delta,a:{landmarks:p.rawA},b:{landmarks:p.rawB}})),source:meta}),
    logLine:()=>{},
    $:id=>els[id]||null,
    document:{createElement:()=>({click(){},set href(v){this._href=v},get href(){return this._href},download:''})},
    URL:{createObjectURL:()=>"blob:test",revokeObjectURL:()=>{}},
    Number,Date
  };
  if(withMediaRecorder){
    class MR{
      static isTypeSupported(){return true}
      constructor(stream,opts){this.stream=stream;this.mimeType=opts?.mimeType||'video/webm';this.state='inactive';this.listeners={};this.ondataavailable=null}
      start(){this.state='recording'}
      addEventListener(name,fn){this.listeners[name]=fn}
      stop(){this.state='inactive';if(this.ondataavailable)this.ondataavailable({data:new Blob(['v'],{type:this.mimeType})});if(this.listeners.stop)this.listeners.stop()}
    }
    ctx.MediaRecorder=MR;
  }
  vm.createContext(ctx);vm.runInContext(src,ctx);
  return{ctx,els};
}
function lm(seed=0){return Array.from({length:21},(_,i)=>({x:seed+i/100,y:seed+i/200,z:seed-i/300}))}
function pair(t){return{a:{ts:t,width:1280,height:720,facing:'environment',landmarks:lm(.1)},b:{ts:t+5,remoteTs:t+7,width:640,height:480,facing:'environment',landmarks:lm(.2)},delta:5}}

(async()=>{
  {
    const {ctx,els}=makeCtx();
    ctx.lastStereoPair=pair(100);ctx.lastRaw3D=Array.from({length:21},(_,i)=>[i,i+1,i+2]);ctx.metricScaleMm=10;
    vm.runInContext('startDatasetRecording()',ctx);
    assert.equal(els.startRecordBtn.disabled,true);
    vm.runInContext('captureLiveStereoForRecording()',ctx);
    assert.equal(vm.runInContext('datasetRecording.pairs.length',ctx),1,'captures first live pair');
    vm.runInContext('captureLiveStereoForRecording()',ctx);
    assert.equal(vm.runInContext('datasetRecording.pairs.length',ctx),1,'deduplicates same live pair');
    ctx.lastStereoPair=pair(140);ctx.lastRaw3D=Array.from({length:21},(_,i)=>[i+1,i+2,i+3]);
    vm.runInContext('captureLiveStereoForRecording()',ctx);
    assert.equal(vm.runInContext('datasetRecording.pairs.length',ctx),2,'captures subsequent live pair');
    await vm.runInContext('stopDatasetRecording()',ctx);
    assert.equal(vm.runInContext('datasetRecording.session.frames.length',ctx),2);
    assert.equal(vm.runInContext('datasetRecording.session.measurement3d.frames.length',ctx),2);
    assert.equal(vm.runInContext('datasetRecording.session.measurement3d.frames[0].points3dMm[1][0]',ctx),10,'metric 3D exported in mm');
    assert.equal(els.downloadSessionBtn.disabled,false);
  }
  {
    const {ctx,els}=makeCtx();
    els.recordVideosCheck.checked=true;ctx.lastStereoPair=pair(100);ctx.lastRaw3D=Array.from({length:21},(_,i)=>[i,i,i]);
    vm.runInContext('startDatasetRecording()',ctx);
    assert.equal(vm.runInContext('datasetRecording.includeVideos',ctx),false,'falls back to data when MediaRecorder unavailable');
    assert.ok(els.recordingStatus.textContent.includes('Recording stereo + 3D data'));
  }
  {
    const {ctx,els}=makeCtx({withMediaRecorder:true});
    els.recordVideosCheck.checked=true;ctx.lastStereoPair=pair(100);ctx.lastRaw3D=Array.from({length:21},(_,i)=>[i,i,i]);
    vm.runInContext('startDatasetRecording()',ctx);
    assert.equal(vm.runInContext('datasetRecording.includeVideos',ctx),true);
    assert.equal(vm.runInContext('datasetRecording.video.a.recorder.state',ctx),'recording');
    assert.equal(vm.runInContext('datasetRecording.video.b.recorder.state',ctx),'recording');
    await vm.runInContext('stopDatasetRecording()',ctx);
    assert.ok(vm.runInContext('datasetRecording.video.a.blob.size',ctx)>0);
    assert.ok(vm.runInContext('datasetRecording.video.b.blob.size',ctx)>0);
    assert.equal(vm.runInContext('datasetRecording.session.recording.includeVideos',ctx),true);
  }
  const html=fs.readFileSync(__dirname+'/../app.html','utf8');
  assert.ok(html.includes('id="recordVideosCheck"'));
  console.log('PASS recording fix tests');
})().catch(e=>{console.error(e);process.exit(1)});
