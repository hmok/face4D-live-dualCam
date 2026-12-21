
/* ---------------- Main role ---------------- */
let mainRoom='',peer=null,conn=null,mediaCall=null,streamA=null,handsA=null,runningA=false,processingA=false,lastA=null,lastAAt=0,lastB=null,lastBAt=0,remoteMeta=null;
let localBuffer=[],clockOffset=0,clockRTT=0,clockReady=false,pingSeq=0,pings=new Map(),clockSamples=[];
let mainInputTs=0,remoteInputTs=0;
let mainInferStartAt=0,lastMainInferResultAt=0,lastMainTrackerRestartAt=0,mainTrackerRestarting=false,mainTrackerRecovering=false,mainTrackerRestartAttempts=0;
let lastBPacketAt=0,cameraBTrackerFailed=false,cameraBPhoneUnavailable=false,lastMainBSendAt=0,lastPhoneBPacketAt=0,cameraBMainTracked=false,handsBMain=null,processingBMain=false,mainBLoopToken=0,mainBInputTs=0,previewBStartedAt=0,lastMainBTrackError='',mainLandmarkTimes=[],remoteLandmarkTimes=[],remotePacketTimes=[],stereoPairTimes=[];
let calibrating=false,calStarted=0,calPairs=[],lastPairRemoteTs=0,calibration=null,calRejected=0,calRejectReasons={delta:0,speed:0,scale:0,duplicate:0,rate:0},lastRejectLogAt=0,lastAcceptedPairAt=0,calMetrics=null,provisionalBusy=false,lastProvisionalAt=0,greenSince=0,liveSmooth=Array(LANDMARK_COUNT).fill(null),liveLastAt=0,lastStereoPair=null;
let lastRansacSummary=null,lastProvisionalFailure=null;
let three={scene:null,camera:null,renderer:null,group:null,rig:null,worldRef:null,trail:null,
  pointerMode:null,lastX:0,lastY:0,yaw:-0.55,pitch:0.32,distance:6,target:null,
  worldCenter:null,displayScale:null,lastTrailAt:0,trailWorld:[],rigVisible:true,lastGoodPts:null,
  trailFrozen:false,trailEnabled:false,directionMode:'',directionStart:null};
let metricScaleMm=null,lastRaw3D=null,referenceBones=null,oneEuroBank=Array.from({length:LANDMARK_COUNT},()=>[null,null,null]),lastFilterTs=0,calibrationRefining=false;
let fixedIntrinsics=null,calibrationLocked=false,ingestFilterA=Array.from({length:LANDMARK_COUNT},()=>[null,null]),ingestFilterB=Array.from({length:LANDMARK_COUNT},()=>[null,null]);
let geometryRuntimeReady=false;
let inputMode='live',videoHandsA=null,videoHandsB=null,videoProcessingA=false,videoProcessingB=false,videoProcessingPair=false,videoResultA=null,videoResultB=null,videoPendingTsA=null,videoPendingTsB=null,videoLoopToken=0,videoObjectUrls=[],videoFrameCanvasA=null,videoFrameCanvasB=null;
let lengthHistory=[],lengthHistoryKey='';
