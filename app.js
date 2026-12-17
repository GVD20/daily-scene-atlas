const $=id=>document.getElementById(id);
const tag=(type,text,cls)=>{const el=document.createElement(type);if(text)el.textContent=text;if(cls)el.className=cls;return el};
const set=(id,value)=>{$(id).textContent=value};
const icon=id=>{
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),use=document.createElementNS('http://www.w3.org/2000/svg','use');
  svg.setAttribute('aria-hidden','true');use.setAttribute('href','#'+id);svg.append(use);return svg;
};
const link=(text,url,glyph='arrow-3d')=>{
  const a=Object.assign(tag('a',text,'text-link'),{href:url,target:'_blank',rel:'noopener noreferrer'});
  a.append(icon(glyph));return a;
};
const get=async path=>{const res=await fetch(path,{cache:'no-cache'});if(!res.ok)throw new Error('Missing: '+path);return res.json()};
const pad=i=>String(i).padStart(2,'0');
const dialog=$('dialog'), content=$('content'),albums=new Map(),mediaPlayers=[];
let active=null,origin=null,storedScroll=0,lightSwipe=null;
function showDialog(trigger){
  if(dialog.open)return;
  origin=trigger||document.activeElement;storedScroll=scrollY;
  $('stage').dispatchEvent(new Event('atlas:release-control'));
  for(const v of mediaPlayers)v.pause();
  dialog.showModal();$('dismiss').focus({preventScroll:true});
}
function closeDialog(navigate=true){
  if(!dialog.open)return;
  dialog.close();
  if(navigate&&history.state?.atlasOverlay)history.back();
}
$('dismiss').onclick=()=>closeDialog();
dialog.addEventListener('cancel',e=>{e.preventDefault();closeDialog()});
dialog.addEventListener('click',e=>{if(e.target===dialog&&!dialog.classList.contains('lightbox'))closeDialog()});
dialog.addEventListener('close',()=>{
  active=null;lightSwipe=null;
  const trigger=origin,y=storedScroll;origin=null;
  if(trigger?.isConnected)requestAnimationFrame(()=>{if(!dialog.open){scrollTo(0,y);trigger.focus({preventScroll:true})}});
});
window.addEventListener('popstate',e=>{
  const saved=e.state?.atlasOverlay;
  if(saved&&albums.has(saved.group))openPhoto(saved.group,saved.index,null,false);
  else closeDialog(false);
});
function credit(ref){
  const copy=tag('p',null,'credit-note');
  const open=(text,href)=>Object.assign(tag('a',text),{href,target:'_blank',rel:'noopener noreferrer'});
  copy.append(ref.creator,' · ',ref.licenseURL?open(ref.license,ref.licenseURL):ref.license);
  if(ref.source)copy.append(' · ',open(ref.title,ref.source));
  copy.append(tag('small',ref.changes));return copy;
}
function image(url,alt,shape,lazy=true){
  const im=tag('img');im.alt=alt;im.draggable=false;im.decoding='async';if(lazy)im.loading='lazy';
  if(shape.width&&shape.height){im.width=shape.width;im.height=shape.height}
  im.src=url;return im;
}
function openPhoto(group,index,trigger,historyEnabled=true){
  const album=albums.get(group);
  index=Math.max(0,Math.min(album.entries.length-1,index));
  const entry=album.entries[index],dir=album.dir,initial=!dialog.open;
  active={group,index};dialog.classList.add('lightbox');
  $('lightnav').hidden=album.entries.length<2;
  set('dialogTitle',entry.label||entry.name);set('imagePosition',pad(index+1)+' / '+pad(album.entries.length));
  const photo=tag('figure',null,'light-photo'),meta=tag('div',null,'light-meta');
  const alt=entry.alt||entry.name;
  const preview=image(dir+(entry.preview||entry.file),alt,entry,false);
  photo.append(preview);
  if(entry.preview){
    // Paint the already loaded thumbnail first. Swap only after decoding the
    // large image; leave the useful preview in place on network/decode failure.
    const original=image(dir+entry.file,alt,entry,false);
    original.decode().then(()=>{if(preview.isConnected)preview.replaceWith(original)}).catch(()=>{});
  }
  meta.append(entry.creator?credit(entry):tag('span',entry.alt||entry.label),link('查看原图',dir+entry.file));
  content.replaceChildren(photo,meta);
  $('previousImage').disabled=index===0;$('nextImage').disabled=index===album.entries.length-1;
  if(!initial&&document.activeElement?.disabled)$('dismiss').focus({preventScroll:true});
  if(historyEnabled){
    const state={...history.state,atlasOverlay:{group,index}};
    if(initial)history.pushState(state,'',location.href);else history.replaceState(state,'',location.href);
  }
  showDialog(trigger);
}
function turn(step){
  if(!active)return;
  const {group,index}=active,next=index+step;
  if(next>=0&&next<albums.get(group).entries.length)openPhoto(group,next);
}
$('previousImage').onclick=()=>turn(-1);$('nextImage').onclick=()=>turn(1);
dialog.addEventListener('keydown',e=>{
  if(active&&!e.altKey&&!e.metaKey&&!e.ctrlKey&&['ArrowLeft','ArrowRight'].includes(e.key)){
    e.preventDefault();turn(e.key==='ArrowLeft'?-1:1);
  }
});
dialog.addEventListener('pointerdown',e=>{
  if(e.pointerType==='touch'&&e.isPrimary&&e.target.closest('.light-photo'))lightSwipe={x:e.clientX,y:e.clientY,id:e.pointerId};
  if(!e.isPrimary)lightSwipe=null;
});
dialog.addEventListener('pointercancel',()=>{lightSwipe=null});
dialog.addEventListener('pointerup',e=>{
  if(e.pointerId!==lightSwipe?.id)return;
  const x=e.clientX-lightSwipe.x,y=e.clientY-lightSwipe.y;lightSwipe=null;
  if(Math.abs(x)>48&&Math.abs(x)>2*Math.abs(y))turn(x>0?-1:1);
});
function showHelp([heading,desktop,touch]){
  active=null;dialog.classList.remove('lightbox');$('lightnav').hidden=true;
  set('dialogTitle',heading);
  content.replaceChildren(tag('p',desktop),tag('p',touch),tag('p','按 Esc 或点「退出操控」返回。'));
  showDialog($('tips'));
}
function mountAlbum(group,entries,dir,container){
  albums.set(group,{entries,dir});
  for(const [i,tile] of entries.entries()){
    const figure=tag('figure',null,'media-tile'),btn=tag('button',null,'media-zoom');
    btn.type='button';btn.setAttribute('aria-label','放大'+(tile.label||tile.name));
    const zoom=tag('span',null,'zoom-mark');zoom.append(icon('plus'));zoom.setAttribute('aria-hidden','true');
    btn.append(image(dir+(tile.preview||tile.file),tile.alt||tile.name,tile),zoom);btn.onclick=()=>openPhoto(group,i,btn);
    const caption=tag('figcaption');caption.append(tag('b',tile.label||tile.name));
    caption.append(tile.creator?credit(tile):tag('span',pad(i+1),'catalogue'));
    figure.append(btn,caption);container.append(figure);
  }
}
function chapter(id,enable){
  $(id).hidden=!enable;$('chapters').querySelector('a[href="#'+id+'"]').hidden=!enable;
}
function mountStory(story){
  const hasStory=typeof story?.title==='string'&&Array.isArray(story.paragraphs)&&story.paragraphs.length>0;
  chapter('story',hasStory);
  if(!hasStory)return;
  set('story-title',story.title);
  $('story-prose').replaceChildren(...story.paragraphs.map(text=>tag('p',text)));
}
function mountFilms(videos,dir){
  chapter('films',videos.length>0);
  if(!videos.length)return;
  const visibility=new IntersectionObserver(entries=>{for(const e of entries)if(!e.isIntersecting)e.target.pause()});
  for(const v of videos){
    const figure=tag('figure'),frame=tag('div',null,'video-frame'),video=tag('video');
    if(v.height>v.width)frame.dataset.portrait='';
    video.preload='none';video.playsInline=true;video.poster=dir+v.poster;
    video.width=v.width;video.height=v.height;video.style.aspectRatio=v.width+'/'+v.height;
    video.setAttribute('aria-label',v.label);
    const play=tag('button',null,'film-start');play.type='button';
    play.setAttribute('aria-label','播放'+v.label);
    const disc=tag('span',null,'film-disc');disc.append(icon('play'));play.append(disc);
    play.onclick=()=>{
      video.src=dir+v.file;video.controls=true;play.hidden=true;
      video.tabIndex=0;video.focus({preventScroll:true});video.play().catch(()=>{});
    };
    video.addEventListener('play',()=>{for(const other of mediaPlayers)if(other!==video)other.pause()});
    const caption=tag('figcaption',null,'film-copy'),copy=tag('div'),captionNote=tag('p',v.description);
    video.addEventListener('error',()=>{captionNote.textContent='无法播放，可直接打开 MP4。'});
    mediaPlayers.push(video);visibility.observe(video);
    copy.append(tag('h3',v.label),captionNote);caption.append(copy,link('打开 MP4',dir+v.file));
    frame.append(video,play);figure.append(frame,caption);$('players').append(figure);
  }
  document.addEventListener('visibilitychange',()=>{if(document.hidden)for(const v of mediaPlayers)v.pause()});
}
const releaseSource=/^https:\/\/github\.com\/GVD20\/daily-scene-atlas\/releases\/download\/[a-zA-Z0-9][a-zA-Z0-9._-]*\/[a-zA-Z0-9][a-zA-Z0-9._-]*\.(?:blend|zip)$/;
function mountSourceProject(source){
  if(!source||typeof source.url!=='string'||!releaseSource.test(source.url)||!Number.isSafeInteger(source.bytes)||source.bytes<=0)return;
  const archive=source.url.endsWith('.zip');
  const unit=source.bytes>=1e9?'GB':source.bytes>=1e6?'MB':source.bytes>=1e3?'KB':'B';
  const scale={GB:1e9,MB:1e6,KB:1e3,B:1}[unit];
  const amount=source.bytes/scale;
  const number=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:amount>=100?0:1});
  const name=source.variant?source.variant+' Blender 工程':'Blender 源工程';
  set('sourceProjectTitle',name);
  set('sourceFilename',source.filename);
  set('sourceVersion','Blender '+source.blender);
  set('sourceSize',number.format(amount)+' '+unit+(archive?' · ZIP':''));
  $('sourceSize').title=source.bytes.toLocaleString('zh-CN')+' 字节';
  if(source.contents){set('sourceContents',source.contents);$('sourceContents').hidden=false}
  const download=$('sourceDownload');
  download.href=source.url;
  download.setAttribute('aria-label','下载'+name+' '+source.filename+(archive?'（ZIP）':''));
  $('source-project').hidden=false;
}
const dateLabel=item=>item.created.slice(0,10).replaceAll('-','.');
function mountStage(item,dir){
  const stage=$('stage'),world=$('world');
  const kind=item.camera.controls?.mode??'map';
  set('cameraLabel',item.cinema?'自动飞行 · 可切换视角':({walk:'步行探索',orbit:'环绕观赏',look:'定点观赏',map:'地图式探索'}[kind])+(item.inside?' · 可进入室内':''));
  stage.dataset.tour=item.cinema?'film':'guided';
  stage.style.setProperty('--stage-focus',item.stageFocus||item.galleryFocus||'50% 50%');
  $('cover').src=dir+item.poster;
  $('cover').alt=item.stills.find(s=>s.file===item.poster)?.alt??item.name+' · Blender 渲染';
  let started=false;
  async function start(){
    if(started)return;started=true;set('status','正在载入场景…');
    try{const viewer=await import('./viewer.js');await viewer.start(item,dir,showHelp);world.tabIndex=0}
    catch(e){
      console.warn('Atlas 3D fallback:',e);set('status','3D 不可用 · 静帧预览');
      $('controls').hidden=true;$('status').hidden=false;$('stageHint').hidden=true;stage.classList.remove('ready','controlling');world.tabIndex=-1;
    }
  }
  const observe=new IntersectionObserver(([e])=>{if(e.isIntersecting){observe.disconnect();start()}},{rootMargin:'100px 0px'});
  observe.observe(stage);
  function fullscreenState(){
    const full=document.fullscreenElement===stage||stage.classList.contains('immersive');
    $('full').querySelector('use').setAttribute('href',full?'#exit':'#expand');
    $('full').setAttribute('aria-label',$('full').title=full?'退出全屏':'全屏');
  }
  $('full').onclick=async()=>{
    stage.dispatchEvent(new Event('atlas:release-control'));
    if(document.fullscreenElement===stage)await document.exitFullscreen();
    else if(stage.classList.contains('immersive'))stage.classList.remove('immersive');
    else {try{await stage.requestFullscreen()}catch{stage.classList.add('immersive')}}
    fullscreenState();
  };
  document.addEventListener('fullscreenchange',fullscreenState);
  window.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!dialog.open&&stage.classList.contains('immersive')){
      stage.classList.remove('immersive');fullscreenState();$('full').focus({preventScroll:true});
    }
  });
}
async function mount(){
  const slugs=await get('scenes/index.json'),requested=new URLSearchParams(location.search).get('scene');
  if(!slugs.includes(requested)){const {gallery}=await import('./gallery.js');await gallery(slugs,get,!!requested);return}
  const dir='scenes/'+requested+'/',item=await get(dir+'scene.json');
  document.title=item.name+' · '+item.title+' — Daily Scene Atlas';
  $('exhibit').hidden=false;$('viewIndex').hidden=true;$('backGallery').hidden=false;
  set('issue','场景 '+pad(item.number));set('title',item.title);set('name',item.name);set('location',item.location);
  set('description',item.text);set('note',item.note);set('subtitle',item.subtitle);
  const day=tag('time',dateLabel(item));day.dateTime=item.created;$('date').replaceChildren(day);
  if(item.reading){$('reading').hidden=false;$('reading').append(link(item.reading.text,item.reading.url))}
  mountSourceProject(item.blendSource);
  mountStory(item.story);
  mountFilms(item.videos??[],dir);mountAlbum('images',item.stills,dir,$('prints'));set('imageCount',item.stills.length+' 幅');
  const posters=item.posters??[];
  chapter('posters',posters.length>0);
  if(posters.length)mountAlbum('posters',posters,dir,$('postermats'));
  if(item.posterPDF)$('posterLinks').append(link('打开双页 PDF',dir+item.posterPDF,'download'));
  chapter('sources',item.references.length>0||!!item.reading);
  if(item.references.length)mountAlbum('sources',item.references,dir,$('credits'));
  mountStage(item,dir);
  if(slugs.length>1){
    const next=slugs[(slugs.indexOf(requested)+1)%slugs.length];
    get('scenes/'+next+'/scene.json').then(s=>{
      $('adjacent').hidden=false;$('next-exhibit').href='?scene='+encodeURIComponent(next);
      $('next-exhibit').append(tag('span','下一件'),tag('b',s.name),icon('right'));
    }).catch(()=>{});
  }
  if(/^#(?:theatre|source-project|story|notes|films|images|posters|sources)$/.test(location.hash)){
    const target=$(location.hash.slice(1));
    if(!target.hidden)requestAnimationFrame(()=>target.scrollIntoView());
  }
}
mount().catch(e=>{
  console.warn('Atlas failed to load:',e);$('gallery').hidden=false;
  const err=tag('p','图集暂时无法载入，请刷新重试。','not-found');err.setAttribute('role','status');$('works').append(err);
});
