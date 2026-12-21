function validLandmarkPoint(p){return !!p&&Number.isFinite(p.x)&&Number.isFinite(p.y)}
function validLandmarkArray(lm,n=LANDMARK_COUNT){return Array.isArray(lm)&&lm.length===n&&lm.every(validLandmarkPoint)}
function sanitizeLandmarks(lm){return validLandmarkArray(lm)?lm.slice():null}
function cloneLm(lm){return validLandmarkArray(lm)?lm.map(p=>({x:p.x,y:p.y,z:0,...(Number.isFinite(p.sigma)?{sigma:p.sigma}:{}),...(Number.isFinite(p.sigmaPx)?{sigmaPx:p.sigmaPx}:{})})):null}
// Predicted uncertainty (crop pixels) is a model score, not measured error.
function gnmUsable(p){return validLandmarkPoint(p)&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1&&(!Number.isFinite(p.sigma)||p.sigma<=12)}
function robustFaceStats(lm){
  const pts=lm.filter(gnmUsable);if(pts.length<20)return null;
  const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y);
  const x0=gnmQuantile(xs,.05),x1=gnmQuantile(xs,.95),y0=gnmQuantile(ys,.05),y1=gnmQuantile(ys,.95);
  return {x:(x0+x1)/2,y:(y0+y1)/2,w:x1-x0,h:y1-y0,x0,x1,y0,y1,pts};
}
function handCenter(lm){const s=robustFaceStats(lm);return s?{x:s.x,y:s.y}:{x:NaN,y:NaN}}
function palmScale2D(lm){const s=robustFaceStats(lm);return s?Math.sqrt(s.w*s.h):NaN}
function handFinite(lm){return validLandmarkArray(lm)&&lm.filter(gnmUsable).length>=100}
// Round-robin 5x5 spatial cells: select low-uncertainty common IDs, not MP indices.
function gnmCalibrationIds(a,b){
  const s=robustFaceStats(a);if(!s||s.w<=0||s.h<=0)return [];
  const cells=Array.from({length:25},()=>[]);
  for(let i=0;i<LANDMARK_COUNT;i++){
    if(!gnmUsable(a[i])||!gnmUsable(b[i]))continue;
    const x=clamp(Math.floor((a[i].x-s.x0)/s.w*5),0,4),y=clamp(Math.floor((a[i].y-s.y0)/s.h*5),0,4);
    cells[y*5+x].push({i,score:Math.max(a[i].sigma||0,b[i].sigma||0)});
  }
  for(const cell of cells)cell.sort((a,b)=>a.score-b.score||a.i-b.i);
  const ids=[];for(let level=0;ids.length<CAL_SAMPLE_LIMIT;level++){let more=false;for(const cell of cells){if(cell[level]){more=true;ids.push(cell[level].i);if(ids.length===CAL_SAMPLE_LIMIT)break}}if(!more)break}
  return ids;
}
