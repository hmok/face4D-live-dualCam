const POSEIQ_SESSION_SCHEMA='poseiq.stereo-session.gnm729.v2';

function poseiqCameraInfo(meta={}){
  return{
    width:Number(meta.width)||0,
    height:Number(meta.height)||0,
    frameRate:Number(meta.frameRate)||0,
    facing:meta.facing||''
  }
}
function poseiqLandmarksForJson(lm){
  const clean=cloneLm(lm);return clean?clean.map(p=>({...p})):null
}
function poseiqObservationFromPair(pair,id=1){
  const a=pair.a||{},b=pair.b||{};
  return{
    id,
    hostTs:Number(a.ts)||0,
    deltaMs:Number(pair.delta)||0,
    a:{
      ts:Number(a.ts)||0,
      width:Number(a.width)||0,
      height:Number(a.height)||0,
      facing:a.facing||'',
      landmarks:poseiqLandmarksForJson(pair.rawA||a.landmarks),
      calLandmarks:poseiqLandmarksForJson(a.calLandmarks||a.landmarks)
    },
    b:{
      ts:Number(b.remoteTs||b.ts)||0,
      hostTs:Number(b.ts)||0,
      width:Number(b.width)||0,
      height:Number(b.height)||0,
      facing:b.facing||'',
      landmarks:poseiqLandmarksForJson(pair.rawB||b.landmarks),
      calLandmarks:poseiqLandmarksForJson(b.calLandmarks||b.landmarks)
    }
  }
}
function poseiqPairFromObservation(obs){
  const rawA=cloneLm(obs?.a?.landmarks),rawB=cloneLm(obs?.b?.landmarks);
  const calA=cloneLm(obs?.a?.calLandmarks)||rawA,calB=cloneLm(obs?.b?.calLandmarks)||rawB;
  if(!rawA||!rawB||!calA||!calB)throw new Error('Stereo observation contains invalid landmarks.');
  const a={ts:Number(obs.a.ts||obs.hostTs)||0,width:Number(obs.a.width)||0,height:Number(obs.a.height)||0,facing:obs.a.facing||'',landmarks:calA,calLandmarks:calA};
  const b={ts:Number(obs.b.hostTs||obs.b.ts)||0,remoteTs:Number(obs.b.ts)||0,width:Number(obs.b.width)||0,height:Number(obs.b.height)||0,facing:obs.b.facing||'',landmarks:calB,calLandmarks:calB};
  return{a,b,rawA,rawB,delta:Number(obs.deltaMs)||Math.abs(a.ts-b.ts),ca:handCenter(calA),cb:handCenter(calB),sa:palmScale2D(calA),sb:palmScale2D(calB),orientA:palmOrientationCue(calA),orientB:palmOrientationCue(calB)}
}
function poseiqSessionFromPairs(pairs,meta={}){
  const dfovA=Number(meta.dfovA??fixedIntrinsics?.dfovA??$('fovAInput')?.value??74);
  const dfovB=Number(meta.dfovB??fixedIntrinsics?.dfovB??$('fovBInput')?.value??74);
  return{
    schema:POSEIQ_SESSION_SCHEMA,
    landmarkSchema:GNM_SCHEMA,
    sessionId:meta.sessionId||('poseiq-session-'+Date.now().toString(36)),
    createdAt:meta.createdAt||new Date().toISOString(),
    appVersion:meta.appVersion||`${APP_VERSION} ${BUILD_SHA}`,
    tags:meta.tags||['DEV'],
    source:{
      cameraA:poseiqCameraInfo(meta.cameraA||{}),
      cameraB:poseiqCameraInfo(meta.cameraB||{})
    },
    clock:{
      offsetMs:Number(meta.offsetMs??clockOffset)||0,
      rttMs:Number(meta.rttMs??clockRTT)||0
    },
    assumptions:{dfovA:Number.isFinite(dfovA)?dfovA:74,dfovB:Number.isFinite(dfovB)?dfovB:74},
    groundTruth:meta.groundTruth||{knownDistances:[],cameraBaselineMm:null,rigAngleDeg:null},
    intervals:meta.intervals||[],
    frames:pairs.map((p,i)=>poseiqObservationFromPair(p,i+1))
  }
}
function validatePoseiqSession(session){
  if(!session||session.schema!==POSEIQ_SESSION_SCHEMA)throw new Error('Unsupported PoseIQ session schema.');
  if(!Array.isArray(session.frames))throw new Error('PoseIQ session frames must be an array.');
  session.frames.forEach((f,i)=>{try{poseiqPairFromObservation(f)}catch(e){throw new Error(`Invalid stereo observation ${i+1}: ${e.message}`)}});
  return true
}
function poseiqPairsFromSession(session){
  validatePoseiqSession(session);
  return session.frames.map(poseiqPairFromObservation)
}
