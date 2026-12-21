/* PoseIQ Camera A facing selector.
   Surgical product add-on: chooses which physical Camera A lens openCamera() requests.
   It does not alter PeerJS, Camera B, PoseIQ tracking, calibration, geometry, metric, timing,
   recording, or the reconstruction loop. */
(function poseiqCameraAChoice(){
  'use strict';
  if(typeof ROLE!=='undefined' && ROLE!=='main') return;

  window.POSEIQ_MAIN_FACING='user';

  // Keep the frozen startMainCamera() code untouched. It still asks openCamera(videoA,'environment').
  // For Camera A only, translate that legacy request to the user's selected lens. Camera B never
  // loads this wrapper because this module returns immediately for ROLE !== 'main'.
  const coreOpenCamera=openCamera;
  openCamera=async function(video,facing='environment'){
    if(video && video.id==='videoA') facing=window.POSEIQ_MAIN_FACING||'user';
    return coreOpenCamera(video,facing);
  };

  const $id=id=>document.getElementById(id);
  const safe=fn=>{try{return fn()}catch(e){return undefined}};

  function setSelected(facing){
    window.POSEIQ_MAIN_FACING=facing;
    const front=$id('mainFrontBtn'),rear=$id('mainRearBtn');
    if(front){front.classList.toggle('active',facing==='user');front.setAttribute('aria-pressed',facing==='user'?'true':'false')}
    if(rear){rear.classList.toggle('active',facing==='environment');rear.setAttribute('aria-pressed',facing==='environment'?'true':'false')}
  }

  async function switchRunningCamera(facing){
    setSelected(facing);
    if(typeof streamA==='undefined' || !streamA || typeof runningA==='undefined' || !runningA) return;
    const front=$id('mainFrontBtn'),rear=$id('mainRearBtn');
    if(front)front.disabled=true;if(rear)rear.disabled=true;
    try{
      streamA.getTracks().forEach(t=>t.stop());
      streamA=await openCamera($id('videoA'),facing);
      safe(()=>{
        const t=streamA.getVideoTracks()[0],s=t.getSettings();
        setPill('mainCamBadge',`${facing==='user'?'Front':'Rear'} camera on`,'good');
        logLine(`Camera A switched to ${facing==='user'?'front':'rear'} camera · ${$id('videoA').videoWidth||s.width}x${$id('videoA').videoHeight||s.height} @ ${s.frameRate||'?'} fps`);
      });
    }catch(e){
      safe(()=>logLine('Camera A switch failed: '+e.message));
      safe(()=>setPill('mainCamBadge','Camera switch failed','bad'));
    }finally{
      if(front)front.disabled=false;if(rear)rear.disabled=false;
    }
  }

  function init(){
    const actions=$id('mainActions'),start=$id('startMainBtn');
    if(!actions||!start||$id('mainCameraFacing')) return;

    const wrap=document.createElement('div');wrap.id='mainCameraFacing';wrap.className='main-camera-facing';wrap.setAttribute('aria-label','Camera A lens');
    const label=document.createElement('span');label.className='main-camera-facing-label';label.textContent='Camera A';
    const front=document.createElement('button');front.type='button';front.id='mainFrontBtn';front.className='main-facing-btn active';front.textContent='Front';front.setAttribute('aria-pressed','true');
    const rear=document.createElement('button');rear.type='button';rear.id='mainRearBtn';rear.className='main-facing-btn';rear.textContent='Rear';rear.setAttribute('aria-pressed','false');
    wrap.append(label,front,rear);
    start.insertAdjacentElement('afterend',wrap);

    front.addEventListener('click',()=>switchRunningCamera('user'));
    rear.addEventListener('click',()=>switchRunningCamera('environment'));
    setSelected('user');
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
