/* Additive display-only working-area guide. Reads the existing camera model;
   never writes to calibration, tracking, measurements, controls or scene state. */
(function(){
  'use strict';
  const INSET=.10;
  const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  function cameraPlanes(K,R,t){
    const xmin=(INSET*K.w-K.cx)/K.fx,xmax=((1-INSET)*K.w-K.cx)/K.fx;
    const ymin=(INSET*K.h-K.cy)/K.fy,ymax=((1-INSET)*K.h-K.cy)/K.fy;
    const combine=(a,b,ka,kb)=>({n:a.map((v,i)=>ka*v+kb*b[i]),d:ka*t[R.indexOf(a)]+kb*t[R.indexOf(b)]});
    return [combine(R[0],R[2],1,-xmin),combine(R[2],R[0],xmax,-1),
      combine(R[1],R[2],1,-ymin),combine(R[2],R[1],ymax,-1),{n:R[2].slice(),d:t[2]}];
  }
  function overlapGeometry(Ka,Kb,R,t,near,far){
    const identity=[[1,0,0],[0,1,0],[0,0,1]];
    const planes=[...cameraPlanes(Ka,identity,[0,0,0]),...cameraPlanes(Kb,R,t),
      {n:[0,0,1],d:-near},{n:[0,0,-1],d:far}].map(p=>{const len=Math.hypot(...p.n);return{n:p.n.map(v=>v/len),d:p.d/len}});
    const eps=Math.max(far,Math.hypot(...t),1)*1e-7,vertices=[];
    for(let i=0;i<planes.length;i++)for(let j=i+1;j<planes.length;j++)for(let k=j+1;k<planes.length;k++){
      const a=planes[i],b=planes[j],c=planes[k],bc=cross(b.n,c.n),ca=cross(c.n,a.n),ab=cross(a.n,b.n),det=dot(a.n,bc);
      if(Math.abs(det)<1e-10)continue;
      const v=bc.map((x,m)=>-(a.d*x+b.d*ca[m]+c.d*ab[m])/det);
      if(!v.every(Number.isFinite)||!planes.every(p=>dot(p.n,v)+p.d>=-eps))continue;
      if(!vertices.some(p=>Math.hypot(...p.map((x,m)=>x-v[m]))<eps*4))vertices.push(v);
    }
    const edges=[];
    for(let i=0;i<vertices.length;i++)for(let j=i+1;j<vertices.length;j++){
      const shared=planes.filter(p=>Math.abs(dot(p.n,vertices[i])+p.d)<eps*4&&Math.abs(dot(p.n,vertices[j])+p.d)<eps*4);
      if(shared.some((p,a)=>shared.slice(a+1).some(q=>Math.hypot(...cross(p.n,q.n))>1e-6)))edges.push([i,j]);
    }
    return{vertices,edges,planes,near,far};
  }
  if(typeof module!=='undefined'&&module.exports){module.exports={INSET,cameraPlanes,overlapGeometry};return}
  function init(){
    const app=document.getElementById('mainApp'),actions=app?.querySelector('.ux-header-actions');
    if(!actions||document.getElementById('workingAreaBtn'))return;
    const btn=document.createElement('button');btn.id='workingAreaBtn';btn.type='button';btn.className='ux-icon-btn';
    btn.title='Visual guide only. The 3D guide is the calibrated overlap within a finite displayed depth range, not a validated tracking boundary.';
    actions.append(btn);
    const previews=['videoA','videoB'].map(id=>{
      const video=document.getElementById(id),guide=document.createElement('div');guide.className='working-area-2d';guide.setAttribute('aria-hidden','true');video.parentElement.append(guide);return{video,guide};
    });
    let enabled=false,mode='',modelKey='',displayKey='',worldGuide=null,line=null,scene=null;
    function visibility(){btn.textContent='Working area: '+(enabled?'ON':'OFF');btn.setAttribute('aria-pressed',String(enabled));previews.forEach(p=>p.guide.hidden=!enabled);if(line)line.visible=enabled}
    function stage(){const next=app.dataset.uxMode||'connect';if(next===mode)return;mode=next;enabled=mode==='calibrate';visibility()}
    btn.addEventListener('click',()=>{enabled=!enabled;visibility()});
    new MutationObserver(stage).observe(app,{attributes:true,attributeFilter:['data-ux-mode']});
    function previewLayout({video,guide}){
      const r=video.getBoundingClientRect();
      if(!r.width||!r.height)return;
      const w=video.videoWidth||1280,h=video.videoHeight||720,s=Math.min(r.width/w,r.height/h),dw=w*s,dh=h*s;
      // Match the existing contain-fit image rectangle, excluding its letterbox bars.
      guide.style.left=(video.offsetLeft+(r.width-dw)/2+dw*INSET)+'px';
      guide.style.top=(video.offsetTop+(r.height-dh)/2+dh*INSET)+'px';
      guide.style.width=(dw*(1-2*INSET))+'px';guide.style.height=(dh*(1-2*INSET))+'px';
    }
    const ro=new ResizeObserver(()=>previews.forEach(previewLayout));
    previews.forEach(p=>{ro.observe(p.video);p.video.addEventListener('loadedmetadata',()=>previewLayout(p));p.video.addEventListener('resize',()=>previewLayout(p))});
    function removeLine(){if(!line)return;line.parent?.remove(line);line.geometry.dispose();line.material.dispose();line=null}
    function refresh(){
      previews.forEach(previewLayout);
      if(typeof three==='undefined'||!three.scene||!three.worldCenter||!three.displayScale||typeof calibration==='undefined'||!calibration){removeLine();modelKey='';displayKey='';worldGuide=null;return}
      const pair=typeof lastStereoPair!=='undefined'?lastStereoPair:null;
      const va=previews[0].video,vb=previews[1].video;
      const wa=pair?.a?.width||va.videoWidth||1280,ha=pair?.a?.height||va.videoHeight||720;
      const wb=pair?.b?.width||vb.videoWidth||1280,hb=pair?.b?.height||vb.videoHeight||720;
      const cal=calibration,dfovA=cal.dfovA||62,dfovB=cal.dfovB||62;
      const key=JSON.stringify([cal.R,cal.t,dfovA,dfovB,wa,ha,wb,hb]);
      if(key!==modelKey){
        if(!cal.R?.flat().every(Number.isFinite)||!cal.t?.every(Number.isFinite))return;
        const baseline=Math.hypot(...cal.t);if(!(baseline>0))return;
        const depth=Math.max(baseline,Math.abs(three.worldCenter[2]));
        // Fixed display caps captured with this calibrated model. They only make
        // its unbounded viewing-cone intersection drawable, never clip real data.
        const near=Math.max(baseline*.02,depth*.25),far=Math.max(depth*1.75,baseline*4);
        worldGuide=overlapGeometry(KFor(wa,ha,dfovA),KFor(wb,hb,dfovB),cal.R,cal.t,near,far);
        modelKey=key;displayKey='';
      }
      const tf=JSON.stringify([three.worldCenter,three.displayScale]);
      if(tf!==displayKey||scene!==three.scene||!line){
        removeLine();scene=three.scene;
        if(worldGuide?.edges.length){
          const coords=[];for(const [a,b] of worldGuide.edges)for(const i of [a,b]){const p=worldToScenePoint(worldGuide.vertices[i]);coords.push(p.x,p.y,p.z)}
          const geom=new THREE.BufferGeometry();geom.setAttribute('position',new THREE.Float32BufferAttribute(coords,3));
          line=new THREE.LineSegments(geom,new THREE.LineDashedMaterial({color:0x8bb7b0,transparent:true,opacity:.16,depthWrite:false,depthTest:true,dashSize:.085,gapSize:.075}));
          line.name='poseiqWorkingAreaGuide';line.userData.visualGuideOnly=true;line.computeLineDistances();line.visible=enabled;scene.add(line);
        }
        displayKey=tf;
      }
    }
    stage();visibility();refresh();setInterval(()=>{try{refresh()}catch(_){/* Guidance must never interrupt the working app. */}},250);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
