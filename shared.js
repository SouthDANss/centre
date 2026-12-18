(() => {
  const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const safeUrl=s=>{try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}};
  const date=s=>/^\d{4}-\d\d-\d\dT/.test(s)&&Number.isFinite(Date.parse(s))?
    new Date(s).toLocaleDateString('uk-UA',{timeZone:'Europe/Kyiv'}):s||'';
  const money=s=>s==null||s===''?'':Number(s)===0?'Безоплатно':Number.isFinite(Number(s))?
    Number(s).toLocaleString('uk-UA',{maximumFractionDigits:2})+' грн':String(s);
  const external=(url,label)=>safeUrl(url)?`<a class="outside" href="${escape(safeUrl(url))}" target="_blank" rel="noopener noreferrer">${escape(label)} ↗</a>`:'';
  function media(kind,href,title){
    const u=new URL(href), host=u.hostname.replace(/^www\./,'');
    let src='', test=kind==='test';
    if(test&&host==='docs.google.com'&&/^\/forms\/(?:u\/\d+\/)?d\/(?:e\/)?[\w-]+\/viewform\/?$/.test(u.pathname)){
      u.searchParams.set('embedded','true');src=u.href;
    }else if(kind==='video'){
      const yt=host==='youtu.be'?u.pathname.slice(1):['youtube.com','m.youtube.com','youtube-nocookie.com'].includes(host)?
        (u.searchParams.get('v')||u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]+)/)?.[1]):'';
      const drive=host==='drive.google.com'&&u.pathname.match(/^\/file\/d\/([\w-]+)/);
      const vimeo=host==='vimeo.com'&&u.pathname.match(/^\/(\d+)\/?$/);
      if(yt&&/^[\w-]{11}$/.test(yt))src='https://www.youtube-nocookie.com/embed/'+yt;
      else if(drive)src='https://drive.google.com/file/d/'+drive[1]+'/preview';
      else if(vimeo)src='https://player.vimeo.com/video/'+vimeo[1];
      else if(/\.(mp4|webm)$/i.test(u.pathname))return `<video preload="none" controls playsinline src="${escape(href)}"></video>`;
    }
    return src?`<iframe loading="lazy" class="${test?'quiz':'movie'}" src="${escape(src)}" title="${escape(title)}" allowfullscreen></iframe>`:'';
  }
  function resources(items){
    if(!items?.length)return '';
    const types={text:'Текст',video:'Відео',test:'Тест',link:'Матеріал'};
    return '<div class="learning"><h3>Матеріали програми</h3>'+items.map(item=>{
      const href=safeUrl(item.url);
      const content=href?media(item.kind,href,item.title)+external(href,'Відкрити окремо'):`<div class="preserve">${escape(item.text)}</div>`;
      return `<details><summary><small>${escape(types[item.kind])}</small> ${escape(item.title)}</summary>${content}</details>`;
    }).join('')+'</div>';
  }
  function bill(a){
    const i=a.invoice;
    if(!i)return '';
    return `<details class="receipt"><summary>Рахунок для друку</summary><section class="bill">
      <small>Державний податковий університет</small><h2>Рахунок № ${escape(a.number??a.invoiceNumber)}</h2><p>від ${escape(date(i.date))}</p>
      <p><b>Платник</b><br>${escape(i.payer)}</p><p><b>Навчальна програма</b><br>${escape(a.course??a.programTitle)}</p>
      <p class="preserve">${escape(i.details)}</p><h3>До сплати · ${escape(a.amount)}</h3></section>
      <button type="button" class="outside" data-print>Друкувати або зберегти PDF</button></details>`;
  }
  document.addEventListener('click',e=>{
    const btn=e.target.closest('[data-print]');
    if(!btn)return;
    const parent=btn.closest('dialog')||document.body;
    const block=btn.previousElementSibling.cloneNode(true);
    block.id='printTarget';parent.append(block);
    document.body.classList.add('printing');
    try{window.print();}finally{block.remove();document.body.classList.remove('printing');}
  });
  function luminance(hex){
    const c=hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4);
    return .2126*c[0]+.7152*c[1]+.0722*c[2];
  }
  function applyTheme(t={},root=document.documentElement){
    const p=/^#[\da-f]{6}$/i.test(t.primary)?t.primary:'#102b55',a=/^#[\da-f]{6}$/i.test(t.accent)?t.accent:'#d5ad58';
    const navy=luminance(p)>.175?`color-mix(in srgb, ${p} 43%, #071323)`:p;
    for(const [k,v] of Object.entries({primary:p,navy,navy2:`color-mix(in srgb, ${navy} 86%, white)`,blue:navy,gold:a,
      accentInk:luminance(a)>.19?'#080f1a':'#ffffff',highlight:luminance(a)>.38?a:`color-mix(in srgb, ${a} 32%, white)`})){
      root.style.setProperty('--'+k,v);
    }
    root.querySelectorAll('.brand-mark').forEach(el=>{
      const hasLogo=/^data:image\/(?:webp|png|jpeg);base64,[A-Za-z\d+/]+=*$/.test(t.logo);
      el.classList.toggle('custom',hasLogo);
      el.innerHTML=hasLogo?`<img alt="Емблема" src="${escape(t.logo)}">`:'<span>Д</span><i></i>';
    });
    if(root===document.documentElement){
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content',p);
      const favicon=document.querySelector('link[rel="icon"]');
      if(favicon){favicon.href=t.logo||'/assets/favicon.svg';favicon.removeAttribute('type');}
    }
  }
  function cover(src,alt=''){
    return /^data:image\/(webp|png|jpeg);base64,[a-zA-Z0-9+/]+=*$/.test(src)?`<img class="cover" loading="lazy" alt="${escape(alt)}" src="${escape(src)}">`:'';
  }
  function news(rows){
    const box=document.querySelector('#news');
    if(!box||!rows?.length)return;
    box.hidden=false;
    box.querySelector('.feed').innerHTML=rows.map(n=>`<article><time>${escape(date(n.created))}</time><div>${cover(n.cover,n.title)}<h3>${escape(n.title)}</h3><p class="preserve">${escape(n.body)}</p>${external(n.link,'Докладніше')}</div></article>`).join('');
  }
  window.DPU_UI={cover,resources,escape,money,date,applyTheme,bill,external,news};
  window.DPU_CONFIG_READY?.then(cfg=>{if(cfg?.theme)applyTheme(cfg.theme);news(cfg?.news);});
})();
