/* Press Play addon: save the current video frame as a PNG (button next to PiP, or press S).
   It saves what you see: zoomed in, panned, cropped by Fill or a forced ratio, or partly off screen, only the visible
   part of the picture is kept, and black bars around it are left out. */
(function(){
  const V=document.getElementById('video-el'), pip=document.getElementById('pip-btn');
  if(!V) return;
  const toast=m=>{try{window.ppToast(m);}catch(e){}};
  const title=()=>((document.getElementById('np-title')||{}).textContent||'snapshot').replace(/[^\w\- ]+/g,'').trim().slice(0,60)||'snapshot';
  const isect=(a,b)=>{const l=Math.max(a.left,b.left),t=Math.max(a.top,b.top),r=Math.min(a.right,b.right),bt=Math.min(a.bottom,b.bottom);return r-l>1&&bt-t>1?{left:l,top:t,right:r,bottom:bt,width:r-l,height:bt-t}:null;};
  // Where the picture is on screen (CSS px), and which part of it can be seen. The <video> element carries the zoom,
  // pan and ratio scaling as its transform, so its rect is the scaled box; object-fit places the picture in that box.
  function visiblePicture(){
    const wrap=V.parentElement||V, B=V.getBoundingClientRect(), W=wrap.getBoundingClientRect();
    const vw=V.videoWidth||0, vh=V.videoHeight||0;
    const fit=(getComputedStyle(wrap).getPropertyValue('--vfit')||getComputedStyle(V).objectFit||'contain').trim();
    let C={left:B.left,top:B.top,width:B.width,height:B.height};
    if(vw&&vh&&fit!=='fill'){
      const s=fit==='cover'?Math.max(B.width/vw,B.height/vh):Math.min(B.width/vw,B.height/vh), w=vw*s, h=vh*s;
      C={left:B.left+(B.width-w)/2,top:B.top+(B.height-h)/2,width:w,height:h};
    }
    C.right=C.left+C.width; C.bottom=C.top+C.height;
    const view={left:0,top:0,right:window.innerWidth,bottom:window.innerHeight};
    let R=isect(C,B); R=R&&isect(R,W); R=R&&isect(R,view);
    return R?{C,R,W}:null;
  }
  const save=(c)=>c.toBlob(b=>{ if(!b){toast('Snapshot failed.');return;} window.ppSaveBlob(b, title()+' '+Math.floor(V.currentTime)+'s.png'); toast('Snapshot saved'); },'image/png');
  async function snapNative(){
    const vp=visiblePicture(); if(!vp){toast('No picture on screen.');return;}
    const blob=await PPNative.snapshot(), bmp=await createImageBitmap(blob);
    // the native copy is the whole video box (the container), in device pixels
    const kx=bmp.width/vp.W.width, ky=bmp.height/vp.W.height, R=vp.R;
    const sx=Math.round((R.left-vp.W.left)*kx), sy=Math.round((R.top-vp.W.top)*ky), sw=Math.round(R.width*kx), sh=Math.round(R.height*ky);
    const c=document.createElement('canvas'); c.width=Math.max(1,sw); c.height=Math.max(1,sh);
    c.getContext('2d').drawImage(bmp,sx,sy,sw,sh,0,0,c.width,c.height); try{bmp.close();}catch(e){}
    save(c);
  }
  function snapWeb(){
    const vp=visiblePicture(); if(!vp){toast('No picture on screen.');return;}
    const {C,R}=vp, vw=V.videoWidth, vh=V.videoHeight;
    // the visible part, in the video's own pixels
    const sx=(R.left-C.left)/C.width*vw, sy=(R.top-C.top)/C.height*vh, sw=R.width/C.width*vw, sh=R.height/C.height*vh;
    // keep the shape it has on screen (a stretched or forced-ratio picture stays that shape) at full detail
    const k=Math.max(sw/R.width, sh/R.height);
    const c=document.createElement('canvas'); c.width=Math.max(1,Math.round(R.width*k)); c.height=Math.max(1,Math.round(R.height*k));
    const x=c.getContext('2d'), f=getComputedStyle(V).filter;
    if(f&&f!=='none'){try{x.filter=f;}catch(e){ if (typeof ppCaught === "function") ppCaught(e); }}
    x.drawImage(V,sx,sy,sw,sh,0,0,c.width,c.height);
    save(c);
  }
  function snap(){
    if(!V.currentSrc||!V.videoWidth){toast('Play a video to save a snapshot.');return;}
    if(window.PPNative&&PPNative.videoActive()){ snapNative().catch(()=>toast('Snapshot failed.')); return; }
    try{ snapWeb(); }catch(e){toast('This video source blocks snapshots.');}
  }
  window.ppVisiblePicture=visiblePicture;   // for tests
  if(pip&&pip.parentNode){
    const b=pip.cloneNode(false); b.id='snap-btn'; b.type='button'; b.title='Save snapshot (S)'; b.setAttribute('aria-label','Save snapshot');
    b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';
    b.addEventListener('click',snap); pip.parentNode.insertBefore(b,pip.nextSibling);
  }
  document.addEventListener('keydown',e=>{
    const t=e.target&&e.target.tagName; if(t==='INPUT'||t==='TEXTAREA'||t==='SELECT'||e.ctrlKey||e.metaKey||e.altKey) return;
    if(e.key==='s'||e.key==='S'){e.preventDefault(); snap();}
  });
})();
