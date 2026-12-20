'use strict';
(() => {
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const diff=(a,b)=>Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]),Math.abs(a[2]-b[2]));
  const med=a=>{let s=a.slice().sort((x,y)=>x-y);return s[Math.floor(s.length/2)]};
  // Conservative rectangular edge detection, adapted from the local implementation.
  function detectBorders(data,w,h){
    const sides=[0,1,2,3].map(side=>{
      const horizontal=side===0||side===2,n=horizontal?h:w,m=horizontal?w:h;
      const sample=(i,j)=>{let x,y;if(side===0){x=j;y=i}else if(side===1){x=w-1-i;y=j}else if(side===2){x=j;y=h-1-i}else{x=i;y=j}let k=(y*w+x)*4;return [data[k],data[k+1],data[k+2]]};
      const margin=Math.floor(m*.12), limit=Math.floor(n*.28), step=Math.max(1,Math.floor(m/90));
      if(limit<3||m<10)return 0;
      const lines=[];
      for(let i=0;i<Math.min(n,limit+Math.ceil(n*.06)+5);i++){
        const pixels=[];for(let j=margin;j<m-margin;j+=step)pixels.push(sample(i,j));
        let rgb=[0,1,2].map(c=>med(pixels.map(x=>x[c])));
        const uniform=pixels.filter(p=>diff(p,rgb)<18).length/pixels.length;
        const gold=pixels.filter(p=>p[0]>100&&p[0]>p[1]*1.025&&p[1]>p[2]*1.13&&p[0]-p[2]>37).length/pixels.length;
        lines.push({rgb,uniform,gold,pixels});
      }
      const base=lines[0].rgb;let k=0;
      while(k<limit&&lines[k].uniform>=.94&&diff(lines[k].rgb,base)<=16)k++;
      let solid=0;
      if(k>=Math.max(3,n*.012)&&k<limit){
        const inside=lines.slice(k,k+Math.max(5,Math.floor(n*.06))).flatMap(l=>l.pixels);
        if(inside.filter(p=>diff(p,base)>24).length/inside.length>=.30)solid=k;
      }
      // Long nearly uniform golden lines close to the edge. Only use with corroboration.
      let gold=0;for(let i=0;i<Math.min(limit,Math.ceil(n*.14));i++){
        if(lines[i].gold>=.86&&lines[i].uniform>=.82){let end=i;while(end+1<lines.length&&lines[end+1].gold>=.67&&end-i<Math.ceil(n*.025))end++;if(end-i+1<=Math.max(3,n*.025))gold=Math.max(gold,end+1);}
      }
      return {solid:100*solid/n,gold:100*gold/n};
    }).map(x=>typeof x==='number'?{solid:0,gold:0}:x);
    const corroborated=sides.filter(x=>x.gold>0).length>=2;
    return sides.map(x=>Math.round(Math.max(x.solid,corroborated?x.gold:0)*100)/100);
  }
  function geometry(w,h,crop){
    const [t,r,b,l]=crop.map(x=>clamp(Number(x)||0,0,45));
    if(t+b>=75||r+l>=75)throw Error('مساحة القص كبيرة جدًا');
    const x=Math.round(w*l/100),y=Math.round(h*t/100);
    return {x,y,w:Math.max(1,w-x-Math.round(w*r/100)),h:Math.max(1,h-y-Math.round(h*b/100))};
  }
  if(typeof module!=='undefined'){module.exports={detectBorders,geometry};return;}
  const $=id=>document.getElementById(id), fields=['top','right','bottom','left'].map($);
  let items=[],active=null,source=null,url=null,loadId=0,busy=false,currentExport=null,raf=0,ctxAudio=null;
  const crop=()=>fields.map(x=>clamp(Number(x.value)||0,0,45));
  const setCrop=a=>{fields.forEach((f,i)=>f.value=a[i]);if(active)active.crop=a.slice();draw()};
  const msg=s=>$('status').textContent=s;
  const hasVideo=()=>source instanceof HTMLVideoElement;
  const dims=()=>hasVideo()?[source.videoWidth,source.videoHeight]:[source.naturalWidth,source.naturalHeight];
  function refresh(){
    const ready=!!source;for(let x of [...fields,$('auto'),$('reset'),$('save'),$('play'),$('seek'),$('format'),$('enhance'),$('audio')])x.disabled=!ready||busy;
    $('clear').disabled=busy||!items.length;$('files').disabled=busy;
    $('timeline').hidden=!ready||!hasVideo();$('audioLabel').hidden=!ready||!hasVideo();$('format').disabled=!ready||busy||hasVideo();
    $('cancel').hidden=!currentExport;$('progress').hidden=!currentExport;
    $('exportHint').textContent=ready&&hasVideo()?'تصدير الفيديو يستغرق مدة تشغيله تقريبًا. اترك الصفحة مفتوحة. يدعم MP4 أو WebM حسب متصفحك.':'الملفات المصدّرة تحمل اسمًا جديدًا.';
    $('list').querySelectorAll('button').forEach(b=>b.disabled=busy);
  }
  function draw(){
    if(!source)return;
    try{
      const [w,h]=dims();if(!w||!h)return;
      const g=geometry(w,h,crop()), show=(canvas,sw,sh)=>{const k=Math.min(1,1000/Math.max(sw,sh));canvas.width=Math.max(1,Math.round(sw*k));canvas.height=Math.max(1,Math.round(sh*k));return canvas.getContext('2d')};
      let a=$('original'),b=$('result'),c=show(a,w,h);c.drawImage(source,0,0,a.width,a.height);
      c.fillStyle='rgba(2,6,13,.50)';let sx=a.width/w,sy=a.height/h;
      const x=g.x*sx,y=g.y*sy,cw=g.w*sx,ch=g.h*sy;
      c.fillRect(0,0,a.width,y);c.fillRect(0,y,x,ch);c.fillRect(x+cw,y,a.width-x-cw,ch);c.fillRect(0,y+ch,a.width,a.height-y-ch);
      c.strokeStyle='#e7c87d';c.lineWidth=1.5;c.strokeRect(x+.75,y+.75,Math.max(0,cw-1.5),Math.max(0,ch-1.5));
      c=show(b,g.w,g.h);if($('enhance').checked)c.filter='contrast(1.07) saturate(1.03)';c.drawImage(source,g.x,g.y,g.w,g.h,0,0,b.width,b.height);c.filter='none';
      $('originalSize').textContent=w+' × '+h;$('outputSize').textContent=g.w+' × '+g.h;
      for(let id of ['original','result'])$(id).hidden=false;
      for(let id of ['emptyA','emptyB'])$(id).hidden=true;
      if(hasVideo()){$('seek').value=source.currentTime;$('time').textContent=source.currentTime.toFixed(1)+' / '+source.duration.toFixed(1)+' ث';$('play').textContent=source.paused?'تشغيل':'إيقاف مؤقت'}
    }catch(e){msg(e.message)}
  }
  function stopSource(){
    cancelAnimationFrame(raf);if(hasVideo()){source.pause();source.removeAttribute('src');source.load()}
    if(url)URL.revokeObjectURL(url);source=null;url=null;
    for(let id of ['original','result'])$(id).hidden=true;for(let id of ['emptyA','emptyB'])$(id).hidden=false;
    for(let id of ['originalSize','outputSize','meta'])$(id).textContent='';
  }
  function list(){let el=$('list');el.replaceChildren();for(let item of items){let b=document.createElement('button');b.className='file'+(active===item?' active':'');b.textContent=item.file.name;b.disabled=busy;b.onclick=()=>select(item);el.append(b)}}
  function waitEvent(el,name,action,timeout=12000){
    return new Promise((resolve,reject)=>{let timer;const clean=()=>{clearTimeout(timer);el.removeEventListener(name,ok);el.removeEventListener('error',bad)};const ok=()=>{clean();resolve()};const bad=()=>{clean();reject(Error('تعذر قراءة الملف أو أن الصيغة غير مدعومة'))};el.addEventListener(name,ok,{once:true});el.addEventListener('error',bad,{once:true});timer=setTimeout(bad,timeout);try{action()}catch(e){clean();reject(e)}});
  }
  async function select(item){
    if(busy)return;let id=++loadId;stopSource();active=item;list();msg('جاري قراءة الملف…');refresh();
    try{
      const f=item.file,video=f.type.startsWith('video/')||/\.(mp4|mov|webm|m4v|avi|mkv)$/i.test(f.name);url=URL.createObjectURL(f);
      let el=video?document.createElement('video'):new Image();if(video){el.preload='auto';el.playsInline=true;el.muted=true}
      await waitEvent(el,video?'loadeddata':'load',()=>{el.src=url;if(video)el.load()});
      if(id!==loadId)return;
      source=el;if(video){if(!Number.isFinite(el.duration)||el.duration<=0)throw Error('مدة الفيديو غير صالحة');$('seek').max=el.duration;el.addEventListener('seeked',draw);el.addEventListener('pause',draw);el.addEventListener('ended',draw);}
      $('meta').textContent=f.name;setCrop(item.crop||[0,0,0,0]);refresh();msg('الملف جاهز. استخدم الاكتشاف التلقائي أو اضبط الحواف يدويًا.');
    }catch(e){if(id===loadId){stopSource();msg(e.message);refresh()}}
  }
  function addFiles(files){if(busy)return;let clean=[...files].filter(f=>f.type.startsWith('image/')||f.type.startsWith('video/')||/\.(jpg|jpeg|png|webp|bmp|gif|mp4|mov|webm|m4v|avi|mkv)$/i.test(f.name));if(!clean.length){msg('لم يتم اختيار صور أو فيديوهات مدعومة');return}let added=clean.map(file=>({file,crop:[0,0,0,0]}));items.push(...added);list();select(added[0]);}
  $('files').onchange=e=>{addFiles(e.target.files);e.target.value=''};
  $('drop').ondragover=e=>e.preventDefault();$('drop').ondrop=e=>{e.preventDefault();addFiles(e.dataTransfer.files)};
  $('clear').onclick=()=>{loadId++;stopSource();items=[];active=null;list();refresh();msg('تم تفريغ القائمة؛ لم تُحذف الملفات الأصلية.')};
  fields.forEach(f=>f.oninput=()=>{if(!active)return;active.crop=crop();draw()});
  $('reset').onclick=()=>{setCrop([0,0,0,0]);msg('أُلغي القص')};$('enhance').onchange=draw;
  const seek=async(el,t)=>{if(Math.abs(el.currentTime-t)<.015)return;await waitEvent(el,'seeked',()=>el.currentTime=t)};
  function scan(el){let [w,h]=dims(),s=Math.min(1,480/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*s));c.height=Math.max(1,Math.round(h*s));let x=c.getContext('2d',{willReadFrequently:true});x.drawImage(el,0,0,c.width,c.height);return detectBorders(x.getImageData(0,0,c.width,c.height).data,c.width,c.height)}
  $('auto').onclick=async()=>{if(!source||busy)return;busy=true;refresh();msg('جاري فحص الحواف…');try{
    let values=[];if(hasVideo()){let el=source,t=el.currentTime;el.pause();try{for(let f of [.05,.35,.65,.9]){await seek(el,Math.min(el.duration-.01,Math.max(0,el.duration*f)));values.push(scan(el))}}finally{await seek(el,t)}}else values.push(scan(source));
    let proposed=[0,1,2,3].map(i=>{let a=values.map(x=>x[i]);return Math.max(...a)-Math.min(...a)<=2&&Math.min(...a)>0?med(a):0});
    setCrop(proposed);msg(proposed.some(Boolean)?'تم اقتراح القص. راجع المحتوى قبل التصدير.':'لم نجد حدودًا مستطيلة مؤكدة؛ يمكنك ضبط القص يدويًا.');
  }catch(e){msg(e.message)}finally{busy=false;refresh()}};
  function animate(){draw();if(hasVideo()&&!source.paused)raf=requestAnimationFrame(animate)}
  $('play').onclick=async()=>{if(!hasVideo()||busy)return;try{if(source.paused){await source.play();animate()}else source.pause()}catch(e){msg(e.message)}};
  $('seek').oninput=()=>{if(hasVideo()&&!busy)source.currentTime=Number($('seek').value)};
  function download(blob,ext){if(!blob||!blob.size)throw Error('فشل إنشاء ملف التصدير');let name=active.file.name.replace(/\.[^.]+$/,'')+'-restored.'+ext,u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),60000)}
  function render(canvas,el,g,enhance){let c=canvas.getContext('2d');c.filter=enhance?'contrast(1.07) saturate(1.03)':'none';c.drawImage(el,g.x,g.y,g.w,g.h,0,0,canvas.width,canvas.height);c.filter='none'}
  async function exportVideo(g){
    if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream)throw Error('المتصفح لا يدعم تصدير الفيديو. جرب Chrome أو Edge.');
    let el=source,restore=el.currentTime;el.pause();let canvas=document.createElement('canvas');canvas.width=g.w;canvas.height=g.h;
    const opts=['video/mp4;codecs=avc1.42001E,mp4a.40.2','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/mp4','video/webm'];let mime=opts.find(x=>MediaRecorder.isTypeSupported(x));if(!mime)throw Error('لا توجد صيغة فيديو مدعومة للتصدير');
    // Ensure the source is at its first frame before starting the recorder.
    await seek(el,0);render(canvas,el,g,$('enhance').checked);
    const stream=canvas.captureStream(30);let audioContext=null,recordEl=null,recordUrl=null,audioOut=null,rec=null,frame=0,aborted=false,chunks=[];
    const enhance=$('enhance').checked;
    try{
      // Use a fresh media element for sound; it uses the same local file and playback clock.
      if($('audio').checked){
        const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error('الصوت غير مدعوم في هذا المتصفح. يمكنك إلغاء تضمين الصوت للتصدير الصامت.');
        audioContext=new AC();await audioContext.resume();recordEl=document.createElement('video');recordEl.preload='auto';recordEl.playsInline=true;
        recordUrl=URL.createObjectURL(active.file);await waitEvent(recordEl,'loadeddata',()=>{recordEl.src=recordUrl;recordEl.load()});
        const node=audioContext.createMediaElementSource(recordEl);audioOut=audioContext.createMediaStreamDestination();node.connect(audioOut);audioOut.stream.getAudioTracks().forEach(t=>stream.addTrack(t));el=recordEl;
      }
      rec=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:Math.min(10000000,Math.max(1800000,g.w*g.h*4)),audioBitsPerSecond:128000});
      const stopped=new Promise((resolve,reject)=>{rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};rec.onerror=e=>reject(e.error||Error('فشل تسجيل الفيديو'));rec.onstop=resolve});
      currentExport={cancel:()=>{aborted=true;el.pause();if(rec.state!=='inactive')rec.stop()}};refresh();$('progress').value=0;
      const end=()=>{render(canvas,el,g,enhance);if(rec.state!=='inactive')rec.stop()};
      el.addEventListener('ended',end,{once:true});
      rec.start(500);await el.play();
      function tick(){if(aborted||rec.state==='inactive')return;render(canvas,el,g,enhance);$('progress').value=el.currentTime/el.duration;frame=requestAnimationFrame(tick)}
      tick();await stopped;
      if(aborted){msg('تم إلغاء الفيديو؛ لم يتم تنزيل ملف جزئي.');return}
      let actual=rec.mimeType||mime,ext=actual.includes('mp4')?'mp4':'webm';
      download(new Blob(chunks,{type:actual}),ext);msg('تم تصدير الفيديو بصيغة '+ext.toUpperCase()+'.');
    }finally{cancelAnimationFrame(frame);if(rec&&rec.state!=='inactive')rec.stop();stream.getTracks().forEach(t=>t.stop());if(recordEl){recordEl.pause();recordEl.removeAttribute('src');recordEl.load()}if(recordUrl)URL.revokeObjectURL(recordUrl);if(audioContext)await audioContext.close().catch(()=>{});currentExport=null;source.pause();await seek(source,restore).catch(()=>{});draw()}
  }
  $('cancel').onclick=()=>currentExport?.cancel();
  $('save').onclick=async()=>{if(!source||busy)return;busy=true;refresh();try{let [w,h]=dims(),g=geometry(w,h,crop());if(hasVideo()){msg('جاري تصدير الفيديو… أبقِ الصفحة في المقدمة.');await exportVideo(g)}else{if(g.w*g.h>50000000)throw Error('الصورة كبيرة جدًا لحد التصدير الآمن (50 ميجابكسل)');let c=document.createElement('canvas');c.width=g.w;c.height=g.h;render(c,source,g,$('enhance').checked);let type=$('format').value,b=await new Promise(r=>c.toBlob(r,type,.95));download(b,type==='image/png'?'png':'jpg');msg('تم تجهيز الصورة المعدلة للتحميل.')}}catch(e){msg('تعذر التصدير: '+e.message)}finally{busy=false;refresh()}};
  refresh();
})();
