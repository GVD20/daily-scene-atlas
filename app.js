const $=id=>document.getElementById(id);
const set=(id,value)=>$(id).textContent=value;
const tag=(name,text,cls)=>{
  const el=document.createElement(name);
  if(text)el.textContent=text;
  if(cls)el.className=cls;
  return el;
};
const link=(text,url)=>Object.assign(tag('a',text),{href:url,target:'_blank',rel:'noopener noreferrer'});
const dialog=$('dialog'), content=$('content');
function show(...nodes){
  content.replaceChildren(...nodes);
  dialog.showModal();
}
$('dismiss').onclick=()=>dialog.close();
dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
const get=async path=>{
  const res=await fetch(path,{cache:'no-cache'});
  if(!res.ok)throw new Error('Missing: '+path);
  return res.json();
};
async function mount(){
  const slugs=await get('scenes/index.json');
  const requested=new URLSearchParams(location.search).get('scene');
  if(!slugs.includes(requested)){
    const {gallery}=await import('./gallery.js');
    await gallery(slugs,get,!!requested);
    return;
  }
  const slug=requested;
  $('exhibit').hidden=false;
  const dir='scenes/'+slug+'/';
  const item=await get(dir+'scene.json');
  const image=(file,alt)=>Object.assign(tag('img'),{src:dir+file,alt});
  const date=item.created.slice(0,10).replaceAll('-','.');
  document.title=item.name+' · '+item.title+' — Daily Scene Atlas';
  $('cover').src=dir+item.poster;
  $('cover').alt=item.name+' · Blender 彩色渲染';
  const day=tag('time',date);day.dateTime=item.created;$('date').replaceChildren(day);
  set('created','创建于 '+date+'  '+item.created.slice(11,16)+'  (UTC+8)');
  for(const k of ['title','location','name','subtitle','note'])set(k,item[k]);
  set('description',item.text);
  if(item.reading)$('reading').append(link(item.reading.text+' ↗',item.reading.url));
  $('sources').hidden=!item.references.length;
  for(const [i,ref] of item.references.entries()){
    const credit=()=>{
      const node=tag('div',null,'info');
      node.append(tag('b',ref.name),ref.creator+' · ');
      if(ref.source)node.append(link(ref.title+' ↗',ref.source));
      if(ref.licenseURL)node.append(' · ',link(ref.license,ref.licenseURL));
      else node.append(ref.license);
      node.append(tag('small',ref.changes));
      return node;
    };
    const photo=()=>{
      const btn=tag('button');
      btn.setAttribute('aria-label','查看参考：'+ref.name+' · '+ref.creator+' · '+ref.license);
      btn.append(image(ref.file,ref.name));
      btn.onclick=()=>show(image(ref.file,ref.title),credit());
      return btn;
    };
    if(i<2){
      const snap=photo();snap.className='scrap';$('scraps').append(snap);
    }
    const row=tag('div',null,'credit');row.append(photo(),credit());$('credits').append(row);
  }
  if(item.stills.length>4)$('prints').classList.add('extended');
  for(const [i,still] of item.stills.entries()){
    const tab=tag('button',still.label);
    tab.title=still.alt;
    tab.onclick=()=>{
      $('print').src=dir+still.file;$('print').alt=still.alt;
      $('printView').onclick=()=>show(image(still.file,still.alt),tag('p',still.alt),link('打开原图 ↗',dir+still.file));
      for(const btn of $('tabs').children)btn.setAttribute('aria-pressed',String(btn===tab));
    };
    $('tabs').append(tab);
    if(!i)tab.click();
  }
  if(item.videos?.length){
    $('films').hidden=false;
    for(const v of item.videos){
      const figure=tag('figure'),video=tag('video'),caption=tag('figcaption');
      video.controls=true;video.preload='none';video.playsInline=true;
      video.poster=dir+v.poster;video.width=v.width;video.height=v.height;
      video.setAttribute('aria-label',v.label);video.src=dir+v.file;
      video.append(link('打开影片 ↗',dir+v.file));
      const copy=tag('div');
      copy.append(tag('b',v.label),tag('p',v.description));
      caption.append(copy,link('打开影片 ↗',dir+v.file));
      figure.append(video,caption);$('players').append(figure);
    }
  }
  const stage=$('stage');
  function fullscreenState(){
    const full=!!document.fullscreenElement||stage.classList.contains('immersive');
    $('full').querySelector('use').setAttribute('href',full?'#exit':'#expand');
    $('full').setAttribute('aria-label',$('full').title=full?'退出全屏':'全屏');
  }
  $('full').onclick=async()=>{
    stage.dispatchEvent(new Event('atlas:release-control'));
    if(document.fullscreenElement)await document.exitFullscreen();
    else if(stage.classList.contains('immersive'))stage.classList.remove('immersive');
    else {
      try{await stage.requestFullscreen()}
      catch{stage.classList.add('immersive')}
    }
    fullscreenState();
  };
  document.addEventListener('fullscreenchange',fullscreenState);
  window.addEventListener('keydown',e=>{if(e.key==='Escape'){stage.classList.remove('immersive');fullscreenState()}});
  const {start}=await import('./viewer.js');
  await start(item,dir,([heading,desktop,touch])=>show(tag('h2',heading),tag('p',desktop),tag('p',touch)));
}
mount().catch(error=>{
  console.error(error);
  set('status',$('cover').src?'3D 不可用 · 静帧预览':'加载失败，请刷新重试');
  $('controls').hidden=true;
  $('stage').classList.remove('ready');
  $('world').style.touchAction='auto';
  if(!$('gallery').hidden||$('exhibit').hidden){
    $('gallery').hidden=false;
    const error=document.createElement('p');error.textContent='图集暂时无法载入，请刷新重试。';
    $('wall').append(error);
  }
});
