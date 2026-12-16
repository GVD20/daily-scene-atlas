const node=(tag,cls,value)=>{
  const e=document.createElement(tag);
  if(cls)e.className=cls;
  if(value)e.textContent=value;
  return e;
};
function installWipes(){
  const motion=matchMedia('(prefers-reduced-motion:reduce)');
  const active=new Set(),mounts=new Set();
  let pending=false;
  function update(){
    pending=false;
    if(motion.matches)return;
    const vp=window.visualViewport,h=vp?.height??innerHeight,top=vp?.offsetTop??0;
    const left=Math.max(0,document.documentElement.scrollHeight-innerHeight-scrollY);
    const measures=[...active].map(cover=>{
      const y=cover.getBoundingClientRect().top-top;
      // Last rows get a complete reveal, even if the document ends before
      // the card can reach the same high position as earlier rows.
      const end=Math.max(h*.13,y-left+8),start=Math.max(h*.37,end+h*.19);
      const t=Math.max(0,Math.min(1,(start-y)/(start-end)));
      return [cover,((t*t*(3-2*t))*100).toFixed(2)+'%'];
    });
    for(const [cover,value] of measures)cover.style.setProperty('--card-reveal',value);
  }
  function request(){
    if(!pending&&!motion.matches&&active.size){pending=true;requestAnimationFrame(update)}
  }
  const observer=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(isIntersecting)active.add(target);
      else active.delete(target);
    }
    request();
  },{rootMargin:'140px 0px'});
  window.addEventListener('scroll',request,{passive:true});
  window.addEventListener('resize',request,{passive:true});
  window.visualViewport?.addEventListener('resize',request,{passive:true});
  motion.addEventListener('change',()=>{
    if(!motion.matches){for(const mount of mounts)mount();request()}
  });
  return function add(cover,color,dir,white){
    if(!white)return;
    function mount(){
      if(cover.dataset.clayMounted)return;
      cover.dataset.clayMounted='true';
      cover.classList.add('paired');
      const clay=node('img','cover-ao');
      clay.alt='';clay.draggable=false;clay.loading=color.loading;clay.decoding='async';
      clay.addEventListener('load',()=>{cover.classList.add('ao-ready');request()},{once:true});
      clay.addEventListener('error',()=>{
        cover.classList.remove('paired','ao-ready');observer.unobserve(cover);active.delete(cover);clay.remove();
      },{once:true});
      color.addEventListener('load',()=>{cover.classList.add('color-ready');request()},{once:true});
      if(color.complete&&color.naturalWidth)cover.classList.add('color-ready');
      color.after(clay);clay.src=dir+white;
      observer.observe(cover);request();
    }
    mounts.add(mount);
    if(!motion.matches)mount();
  };
}
export async function gallery(slugs,get,missing=false){
  const gallery=document.getElementById('gallery'), wall=document.getElementById('wall');
  gallery.hidden=false;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content','#f5f1e8');
  if(missing){
    const error=node('p','not-found','没有找到这个场景。可以从下面选择作品。');
    error.setAttribute('role','status');
    document.getElementById('works').prepend(error);
  }
  const wipes=installWipes();
  document.getElementById('count').textContent=slugs.length+' 个场景';
  const more=node('button','work-more','更多作品');
  more.hidden=true;
  wall.after(more);
  let shown=0;
  function reveal(){
    const offset=shown;
    for(const [j,slug] of slugs.slice(offset,offset+12).entries()){
      const item=node('article','work');
      const link=node('a','work-link'),cover=node('div','work-cover');
      link.href='?scene='+encodeURIComponent(slug);
      link.append(cover);item.append(link);wall.append(item);
      const dir='scenes/'+slug+'/';
      get(dir+'scene.json').then(s=>{
        const color=node('img','cover-color');
        color.alt=s.stills.find(x=>x.file===s.poster)?.alt??s.name;
        color.draggable=false;color.decoding='async';
        if(j+offset>2)color.loading='lazy';
        cover.style.setProperty('--card-focus',s.galleryFocus||'50% 46%');
        cover.append(color);wipes(cover,color,dir,s.galleryAO);
        color.src=dir+s.poster;
        const jump=document.createElementNS('http://www.w3.org/2000/svg','svg');
        const use=document.createElementNS('http://www.w3.org/2000/svg','use');
        use.setAttribute('href','#arrow-3d');jump.append(use);
        jump.setAttribute('aria-hidden','true');
        const verb=node('span','work-verb');verb.append(jump);cover.append(verb);
        const label=node('div','work-label');
        const title=node('div','work-title');
        title.append(node('h3',null,s.name),node('span',null,s.subtitle===s.name?s.title:s.subtitle+' · '+s.title));
        const date=node('time',null,s.created.slice(0,10).replaceAll('-','.'));
        date.dateTime=s.created;
        label.append(title,date);link.append(label);
      }).catch(()=>{cover.remove();link.append(node('p','not-found',slug+' · 暂时无法载入'))});
    }
    shown=Math.min(slugs.length,shown+12);more.hidden=shown>=slugs.length;
  }
  more.onclick=reveal;reveal();
  if(location.hash==='#works')requestAnimationFrame(()=>document.getElementById('works').scrollIntoView());
}
