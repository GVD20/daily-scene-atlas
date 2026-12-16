const node=(tag,cls,value)=>{
  const e=document.createElement(tag);
  if(cls)e.className=cls;
  if(value)e.textContent=value;
  return e;
};
export async function gallery(slugs,get,missing=false){
  const gallery=document.getElementById('gallery'), wall=document.getElementById('wall');
  gallery.hidden=false;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content','#f5f1e8');
  if(missing){
    const error=node('p','not-found','没有找到这个场景。可以从下面选择作品。');
    error.setAttribute('role','status');
    document.getElementById('works').prepend(error);
  }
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
  if(location.hash==='#works')requestAnimationFrame(()=>document.getElementById('works').scrollIntoView());
}
