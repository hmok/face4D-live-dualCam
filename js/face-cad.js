/* PoseIQ CAD overlay: measurement-only integration; tracking/calibration unchanged. */
(()=>{'use strict';
const root=document.getElementById('threeWrap');if(!root)return;
const panel=document.createElement('div');panel.className='face-cad-tools';panel.innerHTML='<strong>Face CAD</strong><button type="button" data-cad="distance">Distance</button><button type="button" data-cad="angle">Angle</button><button type="button" data-cad="clear">Clear</button><button type="button" data-cad="export">CSV</button><span id="faceCadStatus">Calibrate, then select a tool</span><span id="faceCadOrigin">Display origin: centred face (0,0,0)</span><div class="face-cad-scale"><label>Reference distance (mm) <input id="cadKnownMm" type="number" min="10" max="500" step="0.1" value="100"></label><label>A <select id="cadScaleA"></select></label><label>B <select id="cadScaleB"></select></label><button type="button" data-cad="pickscale">Pick A + B on face</button><button type="button" data-cad="scale">Apply scale</button><span id="cadScaleStatus">Distance requires metric scale. Angles do not.</span></div>';
root.appendChild(panel);
const canvas=document.createElement('canvas');canvas.className='face-cad-overlay';canvas.setAttribute('aria-label','Face CAD measurement overlay');root.appendChild(canvas);
const ctx=canvas.getContext('2d');let mode=null,pending=[],items=[],pts=null,scale=null,down=null,hover=null;
const metricReady=()=>Number.isFinite(scale)&&scale>0;
const setScaleFeedback=(message,ok=false)=>{panel.querySelector('#cadScaleStatus').textContent=message;panel.querySelector('#cadScaleStatus').dataset.ok=String(ok);};
const status=()=>panel.querySelector('#faceCadStatus');
for(let i=0;i<LANDMARK_COUNT;i++){for(const id of ['cadScaleA','cadScaleB']){const o=document.createElement('option');o.value=i;o.textContent=i+" · vertex "+GNM_VERTEX_IDS[i];panel.querySelector('#'+id).appendChild(o)}}panel.querySelector('#cadScaleB').value='1';
function valid(){return Array.isArray(pts)&&pts.some(p=>p&&p.every(Number.isFinite))}
function ready(){return valid()&&typeof three!=='undefined'&&three?.camera&&three.worldCenter&&typeof worldToScenePoint==='function'}
function xy(p){const v=worldToScenePoint(p).project(three.camera);return{x:(v.x+1)*canvas.clientWidth/2,y:(1-v.y)*canvas.clientHeight/2,z:v.z}}
function resize(){const d=Math.min(devicePixelRatio||1,2),w=root.clientWidth,h=root.clientHeight;if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);canvas.style.width=w+'px';canvas.style.height=h+'px'}ctx.setTransform(d,0,0,d,0,0)}
function distance(a,b){return Math.hypot(...[0,1,2].map(k=>a[k]-b[k]))}
function angle(a,b,c){const u=a.map((v,k)=>v-b[k]),v=c.map((x,k)=>x-b[k]),n=Math.hypot(...u)*Math.hypot(...v);return n>1e-12?Math.acos(Math.max(-1,Math.min(1,u.reduce((s,x,k)=>s+x*v[k],0)/n)))*180/Math.PI:NaN}
function value(it){const p=it.ids.map(i=>pts?.[i]);if(p.some(x=>!x))return null;return it.type==='angle'?angle(...p):distance(...p)*(scale||1)}
function dot(p,r=4){ctx.beginPath();ctx.arc(p.x,p.y,r,0,Math.PI*2);ctx.fill()}
function axes(){
  if(typeof three==='undefined'||!three?.camera)return;
  const origin={x:72,y:canvas.clientHeight-90},length=34;
  const basis=[[1,0,0],[0,1,0],[0,0,1]],names=['X','Y','Z'],colors=['#ff7272','#74eaa4','#75aaff'];
  const q=new THREE.Quaternion();three.camera.getWorldQuaternion(q);const inverse=q.invert();
  ctx.save();ctx.fillStyle='rgba(6,12,20,.82)';ctx.beginPath();ctx.arc(origin.x,origin.y,49,0,Math.PI*2);ctx.fill();
  for(let i=0;i<3;i++){const v=new THREE.Vector3(...basis[i]).applyQuaternion(inverse);const x=origin.x+v.x*length,y=origin.y-v.y*length;ctx.strokeStyle=colors[i];ctx.fillStyle=colors[i];ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(origin.x,origin.y);ctx.lineTo(x,y);ctx.stroke();ctx.font='bold 13px system-ui';ctx.textAlign='center';ctx.fillText(names[i],x+v.x*8,y-v.y*8+4)}
  ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(origin.x,origin.y,3,0,Math.PI*2);ctx.fill();ctx.restore();
}
function draw(){resize();ctx.clearRect(0,0,canvas.clientWidth,canvas.clientHeight);axes();if(!ready())return;
for(const it of items){const p=it.ids.map(i=>pts[i]);if(p.some(x=>!x))continue;const q=p.map(xy);if(q.some(x=>x.z>1||x.z< -1))continue;ctx.lineWidth=2.5;ctx.strokeStyle='#ffe18a';ctx.fillStyle='#ffe18a';ctx.beginPath();ctx.moveTo(q[0].x,q[0].y);ctx.lineTo(q[1].x,q[1].y);if(it.type==='angle')ctx.lineTo(q[2].x,q[2].y);ctx.stroke();q.forEach(x=>dot(x));const v=value(it),label=Number.isFinite(v)?(it.type==='angle'?v.toFixed(1)+'°':metricReady()?v.toFixed(1)+' mm':v.toPrecision(3)+' units'):'unavailable';const x=q.reduce((s,p)=>s+p.x,0)/q.length,y=q.reduce((s,p)=>s+p.y,0)/q.length-17;ctx.font='bold 13px system-ui';const w=ctx.measureText(label).width+18;ctx.fillStyle='rgba(8,13,25,.88)';ctx.fillRect(x-w/2,y-15,w,23);ctx.fillStyle='#fff';ctx.textAlign='center';ctx.fillText(label,x,y+1)}
ctx.fillStyle='#67e8f9';for(const i of pending)if(pts[i])dot(xy(pts[i]),7);
if(hover!=null&&pts[hover]){const h=xy(pts[hover]);ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.beginPath();ctx.arc(h.x,h.y,10,0,Math.PI*2);ctx.stroke();ctx.fillStyle='#fff';ctx.font='bold 12px system-ui';ctx.fillText('#'+hover,h.x+15,h.y-12)}
}
function pick(x,y){if(!ready())return null;let best=null,dist=30;pts.forEach((p,i)=>{if(!p)return;const q=xy(p);if(q.z< -1||q.z>1)return;const d=Math.hypot(q.x-x,q.y-y);if(d<dist){best=i;dist=d}});return best}
root.addEventListener('pointermove',e=>{if(!mode||!ready()){hover=null;return}const r=canvas.getBoundingClientRect();hover=pick(e.clientX-r.left,e.clientY-r.top)},true);
// Overlay never captures pointer events: original Three.js orbit/pan/zoom remains available.
// Capture a landmark click on the renderer without interfering with drag interactions.
root.addEventListener('pointerdown',e=>{if(e.target.closest('.face-cad-tools')||e.button!==0)return;down={x:e.clientX,y:e.clientY,target:e.target}} ,true);
root.addEventListener('pointerup',e=>{if(!mode||!down)return;const d=down;down=null;if(Math.hypot(e.clientX-d.x,e.clientY-d.y)>7||e.button!==0||e.target.closest('.face-cad-tools'))return;if(!ready()){status().textContent='Waiting for live 3D landmarks';return}const r=canvas.getBoundingClientRect(),id=pick(e.clientX-r.left,e.clientY-r.top);if(id==null){status().textContent='Click nearer to a visible marker';return}if(pending.includes(id)){status().textContent='Choose a different marker';return}pending.push(id);if(mode==='pickscale'){
 if(pending.length===2){panel.querySelector('#cadScaleA').value=String(pending[0]);panel.querySelector('#cadScaleB').value=String(pending[1]);pending=[];mode=null;status().textContent='Reference selected. Enter known mm, then Apply scale.';panel.querySelectorAll('[data-cad]').forEach(b=>b.classList.remove('active'))}
 else status().textContent='Reference A: #'+id+'. Select reference B.';
}else if(pending.length===(mode==='angle'?3:2)){items.push({type:mode,ids:[...pending]});pending=[];status().textContent=items.length+' live measurement(s)'}else status().textContent=`${pending.length} selected. Choose ${mode==='angle'?3:2} markers`;draw()},true);
panel.addEventListener('click',e=>{const action=e.target.closest('button')?.dataset.cad;if(!action)return;
if(action==='pickscale'){mode='pickscale';pending=[];status().textContent='Click first reference marker, then second. Drag to rotate.';panel.querySelectorAll('[data-cad]').forEach(b=>b.classList.toggle('active',b.dataset.cad===mode));return}
if(action==='scale'){
 if(!ready()){setScaleFeedback('Live 3D landmarks are required.');return}
 const mm=Number(panel.querySelector('#cadKnownMm').value),a=Number(panel.querySelector('#cadScaleA').value),b=Number(panel.querySelector('#cadScaleB').value);
 if(!Number.isFinite(mm)||mm<10||mm>500||a===b||!pts[a]||!pts[b]||distance(pts[a],pts[b])<1e-8){setScaleFeedback('Select two different visible markers and enter a known 10–500 mm distance.');return}
 if(typeof calibration==='undefined'||!calibration){setScaleFeedback('Finish stereo calibration first.');return}
 // Feed the existing calibration function its actual source coordinates. Its
 // dropdowns previously only contained hand IDs, so selecting a face ID failed.
 const sa=document.getElementById('scalePointA'),sb=document.getElementById('scalePointB'),known=document.getElementById('knownLenMm');
 if(!sa||!sb||!known||typeof applyMetricScale!=='function'){setScaleFeedback('Original metric calibration is unavailable.');return}
 for(const [sel,id] of [[sa,a],[sb,b]]){if(![...sel.options].some(o=>o.value===String(id))){const o=document.createElement('option');o.value=String(id);o.textContent=id+' · Face landmark';sel.add(o)}sel.value=String(id)}
 known.value=String(mm);applyMetricScale();
 scale=typeof metricScaleMm==='number'&&Number.isFinite(metricScaleMm)&&metricScaleMm>0?metricScaleMm:null;
 if(metricReady()){setScaleFeedback('✓ Metric scale locked · '+scale.toPrecision(5)+' mm/unit',true);status().textContent='Ready: choose Distance and click any two face markers.'}
 else{const reason=document.getElementById('scaleStatus')?.textContent||'Scale could not be locked';setScaleFeedback(reason);status().textContent='Scale not locked. Keep both reference markers visible in both cameras.'}
 draw();return
}
if(action==='clear'){items=[];pending=[];status().textContent='Measurements cleared'}else if(action==='export'){const rows=[['type','landmark_1','landmark_2','landmark_3','value','unit']];for(const it of items){const v=value(it);rows.push([it.type,...[0,1,2].map(i=>it.ids[i]??''),Number.isFinite(v)?v.toFixed(3):'',it.type==='angle'?'deg':metricReady()?'mm':'stereo units'])}const blob=new Blob([rows.map(r=>r.join(',')).join('\n')],{type:'text/csv'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='poseiq-face-cad.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return}else{mode=action;pending=[];status().textContent=action==='distance'&&!scale?'Click two markers for relative distance. Set scale for millimetres.':`Click ${action==='angle'?3:2} markers. Drag to orbit.`}panel.querySelectorAll('[data-cad]').forEach(b=>b.classList.toggle('active',b.dataset.cad===mode));draw()});
window.PoseIQFaceCAD={update(p,s){pts=p;requestCadDraw();scale=Number.isFinite(s)&&s>0?s:null;if(metricReady())setScaleFeedback('✓ Metric scale locked · '+scale.toPrecision(5)+' mm/unit',true);},reset(){pts=null;requestCadDraw();scale=null;pending=[];items=[];mode=null;status().textContent='Calibrate, then select a tool';setScaleFeedback('Distance requires metric scale. Angles do not.')},getMeasurements:()=>items.map(x=>({...x,ids:[...x.ids]}))};
/* v2.6.0 CAD overlay on demand: was continuous rAF redraw. */
let cadRaf=0;function requestCadDraw(){if(!cadRaf)cadRaf=requestAnimationFrame(()=>{cadRaf=0;if(document.contains(canvas))draw()})}
root.addEventListener('pointermove',requestCadDraw,true);root.addEventListener('wheel',requestCadDraw,{passive:true,capture:true});addEventListener('resize',requestCadDraw);
requestCadDraw();
})();
