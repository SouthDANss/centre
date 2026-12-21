(() => {
  const specs={
    header:['Верхня панель і назва',[
      ['browser','Назва вкладки браузера','title'],['institution','Університет','.topline-inner span:first-child'],
      ['strap','Підпис праворуч','.topline-right'],['brand','Назва центру','.brand-copy strong'],
      ['subtitle','Підпис під назвою','.brand-copy small']]],
    hero:['Головний банер',[
      ['eyebrow','Надзаголовок','.eyebrow','main'],['headline','Заголовок','.hero h1','main'],
      ['highlight','Другий рядок','.hero h1 em'],['intro','Опис','.hero-lead'],
      ['primaryCta','Основна кнопка','.hero-actions .button','main'],['primaryUrl','Посилання кнопки','.hero-actions .button','href'],
      ['secondaryCta','Друге посилання','.hero-actions .text-link','main'],['secondaryUrl','Адреса другого посилання','.hero-actions .text-link','href'],
      ['note','Примітка','.hero-note','main'],['deco','Декоративний напис','.deco-label','main'],['decoMark','Позначка','.deco-label span'],['cross','Символ','.deco-cross']]],
    stats:['Показники',[
      ['count','Підпис до кількості програм','.stat:first-child span'],['formats','Показник 2','.stat:nth-child(2) strong'],
      ['formatsNote','Підпис 2','.stat:nth-child(2) span'],['practice','Показник 3','.stat:nth-child(3) strong'],
      ['practiceNote','Підпис 3','.stat:nth-child(3) span'],['slogan','Гасло','.stat-caption span'],['initials','Скорочення','.stat-caption b']]],
    news:['Оголошення',[['newsNote','Надзаголовок','#news .section-kicker'],['newsTitle','Заголовок','#news h2']]],
    about:['Про Центр',[
      ['aboutNote','Надзаголовок','#about .section-kicker'],['aboutTitle','Заголовок','#about h2','main'],['aboutEm','Виділений текст','#about h2 em'],
      ['aboutFirst','Перший абзац','.about-copy p:first-of-type'],['aboutSecond','Другий абзац','.about-copy p:nth-of-type(2)'],
      ['aboutButton','Кнопка','.about-copy a','main'],['aboutUrl','Посилання','.about-copy a','href']]],
    catalog:['Навчальні програми',[
      ['catalogNote','Надзаголовок','#catalog .section-kicker'],['catalogTitle','Заголовок','#catalog h2','main'],['catalogEm','Виділений текст','#catalog h2 em'],
      ['catalogBody','Пояснення','#catalogIntro'],['amountNote','Підпис лічильника','#catalogCount span'],['search','Підказка для пошуку','#searchInput','placeholder'],
      ['emptyName','Без набору · заголовок','','fixed','Набір наразі закрито'],
      ['emptyText','Без набору · пояснення','','fixed','Тут з’являться програми, коли Центр відкриє реєстрацію. Якщо ви вже подали заявку, перевірте її у своєму кабінеті.'],
      ['emptyCta','Без набору · кнопка','','fixed','Кабінет слухача'],['allFormats','Всі формати','','fixed','Усі формати'],
      ['allPrograms','Всі категорії','','fixed','Усі програми'],['cardMore','Кнопка картки','','fixed','Детальніше'],
      ['recommended','Рекомендована програма','','fixed','РЕКОМЕНДОВАНО'],
      ['register','Кнопка реєстрації','','fixed','Зареєструватися →'],['closed','Закрита реєстрація','','fixed','Реєстрація закрита'],
      ['descTitle','Назва опису','.modal-body > h3'],['audienceTitle','Для кого','#modalAudienceWrap h3'],['outcomesTitle','Результати','#modalResultsWrap h3'],
      ['formNote','Підпис до форми','.modal-hint'],['formTitle','Заголовок форми','#registrationTitle'],
      ['formLink','Відкрити форму','#externalFormLink']]],
    how:['Як долучитися',[
      ['howNote','Надзаголовок','#how .section-kicker'],['howTitle','Заголовок','#how h2','main'],['howEm','Виділений текст','#how h2 em'],
      ...[1,2,3].flatMap(i=>[['No','Номер','.step-number'],['Icon','Символ','.step-icon'],['Title','Заголовок','h3'],['Body','Текст','p']]
      .map(([key,label,path])=>['step'+i+key,'Крок '+i+' · '+label,'.step-card:nth-child('+i+') '+path]))]],
    contacts:['Заклик до дії',[
      ['contactNote','Надзаголовок','#contacts .section-kicker'],['contactTitle','Заголовок','#contacts h2','main'],
      ['contactEm','Виділений текст','#contacts h2 em'],['contactAction','Кнопка','#contacts a','main'],['contactUrl','Посилання','#contacts a','href']]],
    footer:['Контакти й нижня панель',[
      ['footerName','Назва','.footer-brand strong'],['footerSub','Підпис','.footer-brand small'],['footerUni','Університет','.footer-address strong'],
      ['address','Поштова адреса','.footer-address span'],['contactLabel','Контакти','.footer-contact strong'],
      ['email','Видимий текст пошти','.footer-contact a:first-of-type'],['emailUrl','Посилання для пошти','.footer-contact a:first-of-type','href'],
      ['website','Текст другого посилання','.footer-contact a:last-of-type'],['websiteUrl','Адреса другого посилання','.footer-contact a:last-of-type','href'],
      ['copyright','Підпис після року','.footer-bottom>span','after'],['adminTitle','Підпис входу адміністратора','.footer-bottom>a']]],
    portal:['Кабінет слухача',[
      ['portalTab','Вкладка браузера','','fixed','Кабінет слухача | ДПУ'],['portalName','Заголовок','','fixed','Кабінет слухача'],
      ['portalNote','Пояснення','','fixed','Переглядайте свої заявки, рахунки та статус оплати.'],
      ['portalLogin','Вкладка входу','','fixed','Вхід'],['portalReset','Вкладка відновлення','','fixed','Відновити пароль'],
      ['portalButton','Кнопка входу','','fixed','Увійти до кабінету →'],['portalHelp','Перший вхід','','fixed','Перший вхід'],
      ['portalRefresh','Кнопка оновлення','','fixed','Оновити заявки'],['portalHome','На головну','','fixed','На головну'],
      ['portalLogout','Вийти','','fixed','Вийти'],['portalCourses','Заголовок після входу','','fixed','Мої навчальні програми'],
      ['portalPayment','Нагадування про оплату','','fixed','Якщо ви здійснили оплату, але статус ще не оновився, зверніться до Центру. Статус змінюється після перевірки надходження коштів.']]]
  };
  const slots=['hero','stats','news','about','catalog','how','contacts'];
  const entries=Object.values(specs).flatMap(s=>s[1]);
  const special=(el,mode)=>Array.from(el.childNodes).filter(n=>mode==='after'?n===el.lastChild:mode==='main'?n.nodeType===3||n.nodeName==='BR':true);
  function value(el,mode){
    if(mode==='href'||mode==='placeholder')return el.getAttribute(mode)||'';
    return special(el,mode).map(n=>n.nodeName==='BR'?'\n':n.textContent).join('').trim();
  }
  function defaults(doc){
    const fields={};
    for(const [key,,sel,mode,pre] of entries)fields[key]=mode==='fixed'?pre:value(doc.querySelector(sel),mode);
    const menu=Array.from(doc.querySelectorAll('#mainNav a')).map(a=>({label:value(a,'main'),href:a.getAttribute('href'),button:a.classList.contains('nav-cta')}));
    return {fields,menu,blocks:slots.map(id=>({id})),footerLogo:'',headerLogo:''};
  }
  // Published layouts predating the separate classroom have no entry for it.
  function menuFor(page){
    const menu=page.menu.map(m=>m.href==='/portal#programs'?{...m,href:'/my-programs'}:{...m});
    if(page.fields?.programsMenuVersion||menu.some(m=>m.href==='/my-programs'))return menu;
    const catalog=menu.findIndex(m=>m.href==='#catalog'&&!m.button);
    const cta=menu.findIndex(m=>m.button);
    menu.splice(catalog>=0?catalog+1:cta>=0?cta:menu.length,0,{href:'/my-programs',label:'Мої програми',button:false});
    return menu;
  }
  function target(v){
    if(/^(#[-\w]+|\/(?:portal|admin|oferta|my-programs)?(?:#[\w-]+)?|mailto:[\w.+-]+@[\w.-]+\.[a-z]{2,}|tel:\+?[\d -]{6,30})$/i.test(v))return v;
    try{const u=new URL(v);if(u.protocol==='https:'&&!u.username&&!u.password)return u.href;}catch{}
    return '#';
  }
  function write(el,val,mode){
    if(mode==='href'){el.setAttribute('href',target(val));return;}
    if(mode==='placeholder'){el.setAttribute('placeholder',val);return;}
    if(value(el,mode)===val)return;
    const nodes=special(el,mode);
    if(nodes.length&&['after','main'].includes(mode)){
      const suffix=el.querySelector('em,span')?' ':'';
      nodes[0].replaceWith(document.createTextNode((mode==='after'?' ':'')+val+suffix));
      nodes.slice(1).forEach(n=>n.remove());
    }else el.textContent=val;
    el.style.whiteSpace='pre-line';
  }
  function mark(where,src){
    const holder=document.querySelector(where);
    if(!holder||!/^data:image\/(webp|png|jpeg);base64,/.test(src))return;
    const img=new Image();img.alt='Емблема';img.src=src;holder.classList.add('custom');holder.replaceChildren(img);
  }
  function render(p,config){
    if(!p){window.DPU_BANNER?.mount(document.querySelector('.hero'),{});return;}
    const f=p.fields;
    mark('header .brand-mark',p.headerLogo);
    if(document.body.classList.contains('portal-page')){
      const map={browserPortal:'title',portalTab:'title',brand:'.brand-copy strong',subtitle:'.brand-copy small',institution:'.portal-main .section-kicker',portalName:'h1',portalNote:'.portal-lead',portalLogin:'[data-tab=login]',portalReset:'[data-tab=reset]',portalButton:'#signInButton',portalHelp:'#firstVisit h2',portalRefresh:'#refreshAccount',portalHome:'.portal-nav a[href="/"]',portalLogout:'#logoutBtn',portalPayment:'.portal-note',adminTitle:'.footer-bottom>a'};
      if(document.querySelector('#programPane')){
        for(const k of ['browserPortal','portalTab','portalName','portalNote','portalButton','portalHelp','portalRefresh'])delete map[k];
      }
      for(const [key,selector] of Object.entries(map)){
        const el=document.querySelector(selector);
        if(el&&f[key])write(el,f[key]);
      }
      return;
    }
    if(!document.querySelector('#mainNav'))return;
    for(const [k,,path,mode] of entries){
      if(mode==='fixed'||typeof f[k]!=='string')continue;
      const el=document.querySelector(path);if(el)write(el,f[k],mode);
    }
    mark('footer .brand-mark',p.footerLogo);
    document.querySelector('.topline').hidden=p.hideTop;
    document.querySelector('.site-footer').hidden=p.hideFooter;
    document.querySelector('.hero-decoration').hidden=p.hideDecoration;
    const nav=document.querySelector('#mainNav');
    nav.replaceChildren();
    for(const item of menuFor(p)){
      const a=document.createElement('a');a.href=target(item.href);a.textContent=item.label;
      if(item.button){a.className='nav-cta';a.append(' ↗');}
      nav.append(a);
    }
    if(!nav.querySelector('a[href="/oferta"]')){const a=document.createElement("a");a.href="/oferta";a.textContent="Оферта";nav.insertBefore(a,nav.querySelector(".nav-cta"));}
    const checkWidth=()=>{
      const spacious=innerWidth>680;
      const bar=nav.closest('header');
      bar.classList.remove('compact-menu');
      if(spacious&&(nav.scrollWidth+bar.querySelector('.brand').scrollWidth+24>nav.parentElement.clientWidth||nav.offsetHeight>78))bar.classList.add('compact-menu');
    };
    checkWidth();document.fonts?.ready.then(checkWidth);window.addEventListener('resize',checkWidth);
    const main=document.querySelector('main');
    for(const b of p.blocks){
      const standard=slots.includes(b.id);
      const section=standard?document.querySelector(b.id==='hero'?'.hero':b.id==='stats'?'.stats-section':'#'+b.id):document.createElement('section');
      if(!section)continue;
      section.id=b.id;section.hidden=b.hidden||(b.id==='news'&&!config.news?.length);
      if(!standard){
        section.className='section story';
        const box=document.createElement('div');box.className='container story-grid '+b.position;
        const copy=document.createElement('div');
        if(b.title){const title=document.createElement('h2');title.textContent=b.title;copy.append(title);}
        if(b.text){const body=document.createElement('p');body.className='preserve';body.textContent=b.text;copy.append(body);}
        if(b.label&&b.href){const cta=document.createElement('a');cta.href=target(b.href);cta.className='button button-primary';cta.textContent=b.label;copy.append(cta);}
        box.append(copy);section.append(box);
        if(!b.title&&!b.text&&!b.label)box.classList.add('only-photo');
      }
      const isFilm=b.id==='hero'&&b.media!=='photo'&&window.DPU_BANNER;
      if(!isFilm&&b.photo&&/^data:image\/(webp|png|jpeg);base64,/.test(b.photo)){
        const img=new Image();img.className='site-photo';img.alt=b.alt||'';img.src=b.photo;img.loading=b.id==='hero'?'eager':'lazy';
        if(b.id==='hero'&&b.position!=='wide'){
          section.querySelector('.hero-decoration').hidden=true;
          const copy=section.querySelector('.hero-content'),wrap=document.createElement('div');
          wrap.className='container hero-with-photo '+b.position;copy.classList.remove('container');wrap.append(copy,img);section.append(wrap);
        }else if(!standard)section.firstElementChild.append(img);
        else{
          const wrap=document.createElement('div');wrap.className='container photo-strip';wrap.append(img);
          if(b.position==='left')section.prepend(wrap);else section.append(wrap);
        }
      }
      if(b.background){section.style.background=b.background;section.classList.add('tinted');}
      if(b.ink){section.style.setProperty('--block-ink',b.ink);section.classList.add('with-ink');}
      main.append(section);
    }
    const banner=p.blocks.find(b=>b.id==='hero');
    if(banner)window.DPU_BANNER?.mount(document.querySelector('.hero'),banner);
    if(location.hash)document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }
  window.DPU_LAYOUT={specs,slots,defaults,menuFor};
  if(!document.querySelector('#mainNav,.portal-page'))return;
  const preview=location.search==='?preview=1'&&window.frameElement?.dpuPreview;
  const loading=preview?Promise.resolve(preview):fetch('/api/page',{signal:AbortSignal.timeout(16000)}).then(r=>r.ok?r.json():null).then(r=>r?.page).catch(()=>null);
  window.DPU_PAGE_READY=Promise.all([loading,window.DPU_CONFIG_READY]).then(([p,cfg])=>{
    try{render(p,cfg||{});}catch{console.warn('Не вдалося застосувати всі налаштування сторінки.');}
    window.DPU_COPY=p?.fields||{};
    try{window.DPU_EFFECTS?.start(window.DPU_COPY);}catch{console.warn('Анімації недоступні.');}
    return p;
  });
})();
