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
let suspended=false;
function show(...nodes){
  content.replaceChildren(...nodes);
  dialog.showModal();
}
$('dismiss').onclick=()=>dialog.close();
dialog.onclick=e=>{if(e.target===dialog)dialog.close()};
$('tips').onclick=()=>show(tag('h2','自由漫游'),tag('p','拖动环顾，滚轮前后移动。按住 Shift 拖动可以平移。键盘 WASD 行走，Q / E 下降或上升。'),tag('p','手机单指环顾，双指捏合前后移动，双指同向拖动平移。点播放键继续漫游，点回转箭头回到起点。'));
const get=async path=>{
  const res=await fetch(path,{cache:'no-cache'});
  if(!res.ok)throw new Error('Missing: '+path);
  return res.json();
};
async function mount(){
  const slugs=await get('scenes/index.json');
  const requested=new URLSearchParams(location.search).get('scene');
  const slug=slugs.includes(requested)?requested:slugs[0];
  const dir='scenes/'+slug+'/';
  const item=await get(dir+'scene.json');
  const image=(file,alt)=>Object.assign(tag('img'),{src:dir+file,alt});
  const date=item.created.slice(0,10).replaceAll('-','.');
  const serial=n=>'Nº '+String(n).padStart(3,'0');
  document.title=item.name+' · '+item.title+' — Daily Scene Atlas';
  $('cover').src=dir+item.poster;
  $('cover').alt=item.name+' · Blender 彩色渲染';
  set('ordinal',serial(item.number));
  set('date',date);set('created','创建于 '+date+'  '+item.created.slice(11,16)+'  (UTC+8)');
  for(const k of ['title','location','name','subtitle','note'])set(k,item[k]);
  set('description',item.text);
  if(item.reading)$('reading').append(link(item.reading.text+' ↗',item.reading.url));
  $('archive').onclick=async()=>{
    const list=tag('div');
    show(tag('h2','场景索引'),list);
    for(const key of slugs) {
      const dest=tag('a',null,'issue');
      dest.href='?scene='+encodeURIComponent(key);
      const label=tag('div');
      label.append(tag('small',key.slice(0,10)));dest.append(label);list.append(dest);
      get('scenes/'+key+'/scene.json').then(data=>{
        dest.prepend(Object.assign(tag('img'),{loading:'lazy',src:'scenes/'+key+'/'+data.poster,alt:''}));
        label.append(tag('b',data.title),tag('span',serial(data.number)+'  ·  '+data.name));
      }).catch(()=>{label.append(tag('span','  暂时无法载入'))});
    }
  };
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
  for(const [i,still] of item.stills.entries()){
    const tab=tag('button',still.label);
    tab.onclick=()=>{
      $('print').src=dir+still.file;$('print').alt=still.alt;
      $('printView').onclick=()=>show(image(still.file,still.alt),tag('p',still.alt));
      for(const btn of $('tabs').children)btn.setAttribute('aria-pressed',String(btn===tab));
    };
    $('tabs').append(tab);
    if(!i)tab.click();
  }
  if(requested&&requested!==slug)show(tag('h2','未找到这一期'),tag('p','当前显示最新场景。可从右上角的场景索引重新选择。'));
  const stage=$('stage');
  function fullscreenState(){
    const full=!!document.fullscreenElement||stage.classList.contains('immersive');
    $('full').querySelector('use').setAttribute('href',full?'#exit':'#expand');
    $('full').setAttribute('aria-label',$('full').title=full?'退出全屏':'全屏');
  }
  $('full').onclick=async()=>{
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
  await start(item,dir);
}
mount().catch(error=>{
  console.error(error);
  set('status',$('cover').src?'3D 不可用 · 静帧预览':'加载失败，请刷新重试');
  $('hint').hidden=true;
  $('controls').hidden=true;
  $('stage').classList.remove('ready');
  $('world').style.touchAction='auto';
});
