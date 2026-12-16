const node=(tag,cls,value)=>{
  const e=document.createElement(tag);
  if(cls)e.className=cls;
  if(value)e.textContent=value;
  return e;
};
function clayTransition(config,slugs){
  const block=document.getElementById('clay-pass'),item=config?.transition;
  if(!item||!slugs.includes(item.scene)||!item.file)return;
  const frame=node('figure','clay-frame');
  const img=node('img');
  img.alt=item.alt;img.decoding='async';img.loading='lazy';
  img.src='scenes/'+item.scene+'/'+item.file;
  frame.append(img);block.append(frame);block.hidden=false;
  img.addEventListener('error',()=>{block.hidden=true},{once:true});
  const motion=matchMedia('(prefers-reduced-motion:reduce)');
  let active=false,pending=false;
  function draw(){
    pending=false;
    if(!active||motion.matches)return;
    const rect=block.getBoundingClientRect();
    const t=Math.max(0,Math.min(1,(innerHeight-rect.top)/(innerHeight+rect.height)));
    frame.style.setProperty('--clay-offset',((.5-t)*38).toFixed(2)+'px');
  }
  function refresh(){
    if(!active||pending||motion.matches)return;
    pending=true;requestAnimationFrame(draw);
  }
  new IntersectionObserver(([entry])=>{active=entry.isIntersecting;refresh()}).observe(block);
  window.addEventListener('scroll',refresh,{passive:true});
  window.addEventListener('resize',refresh,{passive:true});
  motion.addEventListener('change',()=>{
    if(motion.matches)frame.style.removeProperty('--clay-offset');
    else refresh();
  });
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
  const transition=get('scenes/gallery.json').then(config=>clayTransition(config,slugs)).catch(()=>{});
  document.getElementById('count').textContent=slugs.length+' 个场景';
  const more=node('button','work-more','更多作品');
  more.hidden=true;
  wall.after(more);
  let shown=0;
  function reveal(){
    const offset=shown;
    for(const [j,slug] of slugs.slice(offset,offset+12).entries()){
      const item=node('article','work');
      const link=node('a','work-link');
      link.href='?scene='+encodeURIComponent(slug);
      item.append(link);wall.append(item);
      get('scenes/'+slug+'/scene.json').then(s=>{
        const cover=node('div','work-cover');
        const img=node('img');
        img.src='scenes/'+slug+'/'+s.poster;
        img.alt=s.stills.find(x=>x.file===s.poster)?.alt??s.name;
        if(j+offset>2)img.loading='lazy';
        img.style.objectPosition=s.galleryFocus||'50% 46%';
        cover.append(img);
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
        label.append(title,date);link.append(cover,label);
      }).catch(()=>{link.append(node('p','not-found',slug+' · 暂时无法载入'))});
    }
    shown=Math.min(slugs.length,shown+12);more.hidden=shown>=slugs.length;
  }
  more.onclick=reveal;reveal();
  if(location.hash==='#works'){await transition;requestAnimationFrame(()=>document.getElementById('works').scrollIntoView())}
}
