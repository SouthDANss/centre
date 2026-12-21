(() => {
  const clipPattern=/\.(mp4|webm)$/i;
  function address(raw){
    try{
      const u=new URL(raw);
      if(u.protocol==='https:'&&u.hostname.includes('.')&&!u.username&&!u.password&&clipPattern.test(u.pathname))return u.href;
    }catch{}
    return '';
  }
  function mount(section,b){
    if(!section||section.hidden)return;
    const mode=b.media||'campus';
    if(mode==='photo')return;
    section.querySelector('.hero-decoration').hidden=true;
    if(mode==='none')return;

    const custom=mode==='video';
    const url=custom?address(b.clip):'/assets/dpu-campus.mp4';
    const poster=custom&&/^data:image\/(webp|jpeg|png);base64,/.test(b.photo)?b.photo:'/assets/dpu-campus.webp';
    section.classList.add('hero-film');
    if(b.background)section.style.setProperty('--film-bg',b.background);
    const box=document.createElement('div');
    box.className='campus-scene';
    box.setAttribute('aria-hidden','true');
    const still=new Image();
    still.src=poster;still.alt='';still.fetchPriority='high';
    box.append(still);section.prepend(box);
    const preview=location.search==='?preview=1'&&window.frameElement?.dpuPreview;
    function warn(){
      if(!preview)return;
      const note=document.createElement('p');
      note.className='film-warning';note.role='alert';
      note.textContent='Не вдалося відтворити відео. Перевірте посилання та доступ до файла. Поки що показуємо фото.';
      section.append(note);
    }
    if(!url){warn();return;}
    const movie=document.createElement('video');
    movie.muted=true;movie.defaultMuted=true;movie.playsInline=true;
    movie.loop=true;movie.preload='none';movie.tabIndex=-1;
    movie.disablePictureInPicture=true;movie.disableRemotePlayback=true;
    box.append(movie);
    const button=document.createElement('button');
    button.type='button';button.className='film-toggle';
    section.append(button);
    const motion=window.matchMedia?.('(prefers-reduced-motion: reduce)');
    let enabled=!motion?.matches&&!navigator.connection?.saveData;
    let visible=true,failed=false;
    const onscreen=()=>{
      const rect=section.getBoundingClientRect();
      return rect.bottom>0&&rect.top<window.innerHeight;
    };
    function display(playing){
      button.dataset.playing=String(playing);
      button.title=playing?'Призупинити заставку':'Відтворити заставку';
      button.setAttribute('aria-label',button.title);
    }
    display(false);
    function fail(){
      if(failed)return;
      failed=true;enabled=false;
      still.hidden=false;movie.remove();button.remove();warn();
    }
    function sync(){
      if(failed)return;
      if(!enabled||!visible||document.hidden){if(movie.hasAttribute('src'))movie.pause();return;}
      if(!movie.hasAttribute('src'))movie.src=url;
      // Explicit play handles both silent autoplay and a user gesture after a browser veto.
      movie.play()?.catch(err=>{
        if(err.name==='AbortError')return;
        if(err.name==='NotAllowedError'){enabled=false;display(false);}
        else fail();
      });
    }
    movie.addEventListener('error',fail);
    movie.addEventListener('playing',()=>{still.hidden=true;movie.classList.add('playing');display(true);});
    movie.addEventListener('pause',()=>display(false));
    button.addEventListener('click',()=>{enabled=movie.paused;visible=onscreen();sync();});
    motion?.addEventListener?.('change',e=>{if(e.matches){enabled=false;sync();}});
    document.addEventListener('visibilitychange',sync);
    if(window.IntersectionObserver){
      visible=onscreen();sync();
      const observer=new IntersectionObserver(entries=>{
        // Layout changes may deliver both exit and enter records together.
        const next=entries[entries.length-1].isIntersecting;
        if(next!==visible){visible=next;sync();}
        if(failed)observer.disconnect();
      });
      observer.observe(section);
    }else if(window.matchMedia)sync();
  }
  window.DPU_BANNER={mount,address};
})();
