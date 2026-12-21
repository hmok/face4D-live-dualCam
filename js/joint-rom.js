/* PoseIQ Hand 3D v1.1.21 - Joint ROM inspect module.
   ADDITIVE ONLY: reads lastRaw3D. It does not modify PoseIQ reconstruction,
   calibration, camera, metric, recording, or existing measurement state. */
(function poseiqJointRom(){
  'use strict';

  const DEFINITIONS={
    // Thumb: PoseIQ tracking landmarks 1 CMC, 2 MCP, 3 IP, 4 tip.
    'thumb-mcp':[1,2,3],
    'thumb-ip':[2,3,4],
    // Fingers: wrist -> MCP approximates the metacarpal segment available from
    // the current 21-landmark hand model. PIP/DIP use adjacent phalanx segments.
    'index-mcp':[0,5,6],'index-pip':[5,6,7],'index-dip':[6,7,8],
    'middle-mcp':[0,9,10],'middle-pip':[9,10,11],'middle-dip':[10,11,12],
    'ring-mcp':[0,13,14],'ring-pip':[13,14,15],'ring-dip':[14,15,16],
    'little-mcp':[0,17,18],'little-pip':[17,18,19],'little-dip':[18,19,20]
  };
  const ORDER=['thumb-mcp','thumb-ip','index-mcp','index-pip','index-dip','middle-mcp','middle-pip','middle-dip','ring-mcp','ring-pip','ring-dip','little-mcp','little-pip','little-dip'];
  const CSV_LABELS={
    'thumb-mcp':'thumb_mcp_deg','thumb-ip':'thumb_ip_deg',
    'index-mcp':'index_mcp_deg','index-pip':'index_pip_deg','index-dip':'index_dip_deg',
    'middle-mcp':'middle_mcp_deg','middle-pip':'middle_pip_deg','middle-dip':'middle_dip_deg',
    'ring-mcp':'ring_mcp_deg','ring-pip':'ring_pip_deg','ring-dip':'ring_dip_deg',
    'little-mcp':'little_mcp_deg','little-pip':'little_pip_deg','little-dip':'little_dip_deg'
  };
  const LABELS={
    'thumb-mcp':{title:'Thumb MCP',points:['CMC','MCP','IP']},
    'thumb-ip':{title:'Thumb IP',points:['MCP','IP','Tip']},
    'index-mcp':{title:'Index MCP',points:['Wrist','MCP','PIP'],proxy:true},
    'index-pip':{title:'Index PIP',points:['MCP','PIP','DIP']},
    'index-dip':{title:'Index DIP',points:['PIP','DIP','Tip']},
    'middle-mcp':{title:'Middle MCP',points:['Wrist','MCP','PIP'],proxy:true},
    'middle-pip':{title:'Middle PIP',points:['MCP','PIP','DIP']},
    'middle-dip':{title:'Middle DIP',points:['PIP','DIP','Tip']},
    'ring-mcp':{title:'Ring MCP',points:['Wrist','MCP','PIP'],proxy:true},
    'ring-pip':{title:'Ring PIP',points:['MCP','PIP','DIP']},
    'ring-dip':{title:'Ring DIP',points:['PIP','DIP','Tip']},
    'little-mcp':{title:'Little MCP',points:['Wrist','MCP','PIP'],proxy:true},
    'little-pip':{title:'Little PIP',points:['MCP','PIP','DIP']},
    'little-dip':{title:'Little DIP',points:['PIP','DIP','Tip']}
  };
  const snapshots=[];
  let current=null,lastUpdate=0,selectedKey=null,overlayGroup=null,overlayBadge=null;

  function finitePoint(p){return Array.isArray(p)&&p.length>=3&&p.slice(0,3).every(Number.isFinite)}
  function vector(a,b){return[b[0]-a[0],b[1]-a[1],b[2]-a[2]]}
  function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]}
  function norm(v){return Math.hypot(v[0],v[1],v[2])}
  function clampLocal(v,lo,hi){return Math.max(lo,Math.min(hi,v))}
  function segmentFlexionDeg(a,b,c){
    if(!finitePoint(a)||!finitePoint(b)||!finitePoint(c))return null;
    // Vectors point away from the joint along each adjacent segment.
    const u=vector(b,a),v=vector(b,c),nu=norm(u),nv=norm(v);
    if(!(nu>1e-10&&nv>1e-10))return null;
    const included=Math.acos(clampLocal(dot(u,v)/(nu*nv),-1,1))*180/Math.PI;
    // Straight adjacent segments are ~180 degrees included angle, reported as 0 flexion.
    const flex=180-included;
    return Number.isFinite(flex)?clampLocal(flex,0,180):null
  }
  function computeAngles(points){
    const out={};
    for(const [key,[a,b,c]] of Object.entries(DEFINITIONS))out[key]=segmentFlexionDeg(points?.[a],points?.[b],points?.[c]);
    return out
  }
  function validAngleCount(angles){return ORDER.reduce((n,k)=>n+(Number.isFinite(angles?.[k])?1:0),0)}
  function cell(key){return document.querySelector(`[data-rom="${key}"]`)}
  function displayValue(key,v){
    if(key==='thumb-ip')return Number.isFinite(v)?`IP ${v.toFixed(1)}°`:'IP —';
    return Number.isFinite(v)?`${v.toFixed(1)}°`:'—'
  }
  function render(angles){
    ORDER.forEach(key=>{const el=cell(key),v=angles?.[key];if(!el)return;const ok=Number.isFinite(v);el.textContent=displayValue(key,v);el.dataset.valid=ok?'true':'false';el.classList.toggle('joint-rom-selected',selectedKey===key);el.title=ok?'Click to inspect this measured 3D angle. Right-click to clear.':'Unavailable: all 3 required landmarks must be reconstructed from both cameras at the same time.'});
    const n=validAngleCount(angles),status=document.getElementById('jointRomStatus'),snap=document.getElementById('jointRomSnapshotBtn');
    if(status)status.textContent=n===14?'Live · all 14 angles':(n?`Live · ${n}/14 · keep the full hand visible in both cameras`:'Waiting for reconstructed 3D hand.');
    if(snap)snap.disabled=n===0
  }

  function disposeOverlay(){
    if(overlayGroup){
      try{overlayGroup.traverse?.(o=>{o.geometry?.dispose?.();const mats=Array.isArray(o.material)?o.material:[o.material];mats.forEach(m=>{if(m?.map)m.map.dispose?.();m?.dispose?.()})});overlayGroup.parent?.remove(overlayGroup)}catch(_){}
      overlayGroup=null
    }
  }
  function ensureOverlayBadge(){
    const wrap=document.getElementById('threeWrap');if(!wrap)return null;
    if(!overlayBadge){overlayBadge=document.createElement('div');overlayBadge.className='joint-rom-inspect-badge';overlayBadge.hidden=true;wrap.appendChild(overlayBadge)}
    return overlayBadge
  }
  function clearSelection(){
    selectedKey=null;disposeOverlay();const badge=ensureOverlayBadge();if(badge)badge.hidden=true;
    document.querySelectorAll('[data-rom].joint-rom-selected').forEach(el=>el.classList.remove('joint-rom-selected'))
  }
  function makeOverlayLabel(text,pos){
    if(typeof makeTextSprite!=='function')return null;const s=makeTextSprite(text,'#dffef3',.70,.16,24);s.position.copy(pos);return s
  }
  function updateSelectionOverlay(points,angles){
    disposeOverlay();const badge=ensureOverlayBadge();if(!selectedKey){if(badge)badge.hidden=true;return}
    const meta=LABELS[selectedKey],def=DEFINITIONS[selectedKey],value=angles?.[selectedKey];
    document.querySelectorAll('[data-rom]').forEach(el=>el.classList.toggle('joint-rom-selected',el.dataset.rom===selectedKey));
    if(badge){badge.hidden=false;badge.innerHTML=`<b>${meta.title}</b><span>${meta.points.join(' → ')}</span><strong>${Number.isFinite(value)?value.toFixed(1)+'°':'unavailable'}</strong>${meta.proxy?'<em>current MCP proxy</em>':''}<small>Arc = measured flexion between the proximal-axis continuation and distal segment · right-click to clear</small>`}
    if(!Number.isFinite(value)||!Array.isArray(points)||typeof THREE==='undefined'||typeof three==='undefined'||!three?.scene||typeof worldToScenePoint!=='function')return;
    const [ia,ib,ic]=def,a=points[ia],b=points[ib],c=points[ic];if(!finitePoint(a)||!finitePoint(b)||!finitePoint(c))return;
    const A=worldToScenePoint(a),B=worldToScenePoint(b),C=worldToScenePoint(c);if(!A||!B||!C)return;
    const g=new THREE.Group();g.name='jointRomInspection';
    const segGeom=new THREE.BufferGeometry().setFromPoints([A,B,C]);
    g.add(new THREE.Line(segGeom,new THREE.LineBasicMaterial({color:0x43efba,transparent:true,opacity:1,depthWrite:false})));
    [A,B,C].forEach((p,i)=>{const m=new THREE.Mesh(new THREE.SphereGeometry(i===1?.070:.050,18,12),new THREE.MeshBasicMaterial({color:i===1?0xffd166:0x43efba,transparent:true,opacity:.95,depthWrite:false}));m.position.copy(p);g.add(m)});
    // The reported flexion is the angle between the proximal segment's forward
    // continuation (A -> B, extended through B) and the distal segment (B -> C).
    // This makes a straight joint 0 degrees and a right-angle bend 90 degrees.
    const proximalForward=B.clone().sub(A).normalize(),distalForward=C.clone().sub(B).normalize();
    const flexRad=Math.acos(clampLocal(proximalForward.dot(distalForward),-1,1));
    const refEnd=B.clone().add(proximalForward.clone().multiplyScalar(.42));
    const refGeom=new THREE.BufferGeometry().setFromPoints([B,refEnd]);
    g.add(new THREE.Line(refGeom,new THREE.LineDashedMaterial({color:0xffd166,dashSize:.055,gapSize:.030,transparent:true,opacity:.72,depthWrite:false})));g.children[g.children.length-1].computeLineDistances?.();
    let axis=new THREE.Vector3().crossVectors(proximalForward,distalForward);
    if(axis.lengthSq()<1e-8){axis=new THREE.Vector3().crossVectors(proximalForward,new THREE.Vector3(0,1,0));if(axis.lengthSq()<1e-8)axis=new THREE.Vector3().crossVectors(proximalForward,new THREE.Vector3(1,0,0))}
    axis.normalize();const radius=.28,arc=[];
    for(let i=0;i<=28;i++)arc.push(B.clone().add(proximalForward.clone().applyAxisAngle(axis,flexRad*(i/28)).multiplyScalar(radius)));
    const arcGeom=new THREE.BufferGeometry().setFromPoints(arc);g.add(new THREE.Line(arcGeom,new THREE.LineBasicMaterial({color:0xffd166,transparent:true,opacity:1,depthWrite:false})));
    const mid=B.clone().add(proximalForward.clone().applyAxisAngle(axis,flexRad*.5).multiplyScalar(radius*1.48));
    const label=makeOverlayLabel(`${meta.title} ${value.toFixed(1)}°`,mid);if(label)g.add(label);
    three.scene.add(g);overlayGroup=g
  }
  function selectKey(key){
    if(!DEFINITIONS[key])return;selectedKey=key;
    const pts=readLivePoints(),angles=pts?computeAngles(pts):null;render(angles);updateSelectionOverlay(pts,angles)
  }
  function readLivePoints(){
    try{
      if(typeof lastRaw3D==='undefined'||!Array.isArray(lastRaw3D))return null;
      if(typeof lastStereoPair==='undefined'||!lastStereoPair?.a?.ts)return null;
      if(Date.now()-Number(lastStereoPair.a.ts)>1200)return null;
      return lastRaw3D
    }catch(_){return null}
  }
  function refresh(){
    const pts=readLivePoints();
    if(!pts){current=null;render(null);updateSelectionOverlay(null,null);return}
    const angles=computeAngles(pts);current={angles,capturedFrom3DAtMs:Date.now()};lastUpdate=performance.now();render(angles);updateSelectionOverlay(pts,angles)
  }
  function snapshot(){
    if(!current||validAngleCount(current.angles)===0)return;
    const row={id:snapshots.length+1,timestamp:new Date().toISOString(),...Object.fromEntries(ORDER.map(k=>[k,Number.isFinite(current.angles[k])?Number(current.angles[k].toFixed(3)):null]))};
    snapshots.push(row);
    const count=document.getElementById('jointRomSnapshotCount'),exp=document.getElementById('jointRomExportBtn'),status=document.getElementById('jointRomStatus');
    if(count)count.textContent=`${snapshots.length} saved`;
    if(exp)exp.disabled=false;
    if(status)status.textContent=`Angle snapshot ${row.id} saved · ${new Date(row.timestamp).toLocaleTimeString()}`;
    renderSnapshotHistory()
  }

  function renderSnapshotHistory(){
    const el=document.getElementById('jointRomHistory');if(!el)return;
    if(!snapshots.length){el.innerHTML='<span>No angle snapshots saved yet.</span>';return}
    const recent=snapshots.slice(-5).reverse();
    el.innerHTML=recent.map(r=>`<span class="joint-rom-history-item"><b>#${r.id}</b> ${new Date(r.timestamp).toLocaleTimeString()} · angle values saved</span>`).join('');
    if(snapshots.length>5)el.innerHTML+=`<span class="joint-rom-history-more">+${snapshots.length-5} earlier snapshot${snapshots.length-5===1?'':'s'} included in CSV</span>`
  }

  function csvEscape(v){const s=v==null?'':String(v);return /[",\n]/.test(s)?`"${s.replace(/"/g,'""')}"`:s}
  function buildCsv(rows=snapshots){
    const headers=['snapshot','timestamp_iso',...ORDER.map(k=>CSV_LABELS[k])];
    const lines=[headers.join(',')];
    rows.forEach(r=>lines.push([r.id,r.timestamp,...ORDER.map(k=>r[k])].map(csvEscape).join(',')));
    return lines.join('\n')+'\n'
  }
  function downloadCsv(){
    if(!snapshots.length)return;
    const blob=new Blob([buildCsv()],{type:'text/csv;charset=utf-8'}),a=document.createElement('a');
    a.href=URL.createObjectURL(blob);a.download=`poseiq-hand-joint-rom-${new Date().toISOString().replace(/[:.]/g,'-')}.csv`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1500)
  }
  function init(){
    if(typeof ROLE!=='undefined'&&ROLE!=='main')return;
    const box=document.getElementById('jointRomBox');if(!box)return;
    document.getElementById('jointRomSnapshotBtn')?.addEventListener('click',snapshot);
    document.getElementById('jointRomExportBtn')?.addEventListener('click',downloadCsv);
    box.querySelectorAll('[data-rom]').forEach(el=>{
      el.addEventListener('click',()=>{if(el.dataset.valid==='true')selectKey(el.dataset.rom)});
      el.addEventListener('contextmenu',e=>{e.preventDefault();clearSelection()})
    });
    document.getElementById('threeWrap')?.addEventListener('contextmenu',()=>{if(selectedKey)clearSelection()});
    render(null);renderSnapshotHistory();setInterval(refresh,100)
  }

  // Pure helpers are exposed only for automated regression tests.
  if(typeof module!=='undefined'&&module.exports)module.exports={segmentFlexionDeg,computeAngles,buildCsv,DEFINITIONS,ORDER};
  if(typeof document!=='undefined'){
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init()
  }
})();
