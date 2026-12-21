/* PoseIQ v1.1.24 remote final-calibration experiment.
   Local solveCalibration() remains unchanged and is still the default.
   Only the final calibration solve can be switched to the Netlify function. */

async function solveCalibrationRemote(pairs){
  if(!fixedIntrinsics)readFixedIntrinsics();
  const selected=selectCalibrationPairs(pairs,105),rawFull=buildV1Raw(selected);
  const raw=rawFull.map(q=>({
    a:q.a,b:q.b,index:q.index,
    Ka:{fx:q.Ka.fx,fy:q.Ka.fy,cx:q.Ka.cx,cy:q.Ka.cy,w:q.Ka.w,h:q.Ka.h},
    Kb:{fx:q.Kb.fx,fy:q.Kb.fy,cx:q.Kb.cx,cy:q.Kb.cy,w:q.Kb.w,h:q.Kb.h},
    pair:{
      a:{ts:q.pair.a.ts},b:{ts:q.pair.b.ts},
      ca:q.pair.ca||null,sa:q.pair.sa||null,delta:q.pair.delta||0
    }
  }));
  const t0=performance.now();
  const response=await fetch('/.netlify/functions/calibrate',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({raw,fixedIntrinsics:{dfovA:fixedIntrinsics.dfovA,dfovB:fixedIntrinsics.dfovB}})
  });
  let body=null;
  try{body=await response.json()}catch(e){}
  if(!response.ok)throw new Error(body?.error||`Remote calibration failed (${response.status}).`);
  if(!body?.calibration)throw new Error('Remote calibration returned no calibration result.');
  const c=body.calibration;
  c.boneTemplate=new Map(c.boneTemplateEntries||[]);
  delete c.boneTemplateEntries;
  if(body.ransacSummary)lastRansacSummary=body.ransacSummary;
  c.solverSource='netlify';
  c.remoteRoundTripMs=performance.now()-t0;
  logLine(`Netlify calibration solved in ${Math.round(c.remoteRoundTripMs)} ms round trip.`);
  return c
}

async function solveFinalCalibration(pairs){
  const c=solveCalibration(pairs);c.solverSource='local-gnm729';return c
}
