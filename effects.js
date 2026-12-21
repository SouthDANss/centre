(() => {
  'use strict';
  // The published page and its private draft already carry a versioned map of fields.
  const list=[
    ['Numbers','Показники Центру','Числа під заставкою зростають від нуля до фактичних значень.'],
    ['Cards','Картки програм','Картка трохи піднімається при наведенні або виборі з клавіатури.'],
    ['Sections','Поява розділів','Під час прокручування розділи плавно з’являються один раз.'],
    ['Progress','Навчальний прогрес','У «Моїх програмах» плавно заповнюються шкали складених тестів і відповідей.'],
    ['Award','Отримання сертифіката','Коли сертифікат видано, з’являється золота відзнака з коротким сяйвом.'],
    ['Enrollment','Відкрита реєстрація','М’яке підсвічування позначки відкритого набору в каталозі.'],
    ['Sides','Бічна анімація Центру','Знак ЦПР і хвилі по краях сторінок. Під час тесту рух призупиняється.']
  ];
  const enabled=(fields,key)=>fields?.['effect'+key]!=='off';
  const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  function active(key){
    return !reduced?.matches&&document.documentElement.classList.contains('fx'+key);
  }
  function onView(elements,run){
    if(!window.IntersectionObserver){elements.forEach(run);return;}
    const observer=new IntersectionObserver(entries=>{
      for(const e of entries)if(e.isIntersecting){observer.unobserve(e.target);run(e.target);}
    },{rootMargin:'0px 0px -3% 0px'});
    elements.forEach(el=>observer.observe(el));
  }
  function count(el){
    const text=el.textContent;
    const parts=/^(\d[\d\u00a0\u202f ]*)(?:([,.])(\d+))?(\s*[%+])?$/.exec(text);
    if(!parts||!active('Numbers')||!window.requestAnimationFrame)return;
    const n=Number(parts[1].replace(/\s/g,'')+'.'+(parts[3]||'0'));
    if(!Number.isFinite(n)||n<=0||n>1e10||parts[3]?.length>4)return;
    const begin=performance.now();
    el.setAttribute('aria-label',text);
    function frame(now){
      const t=Math.min(1,Math.max(0,(now-begin)/1150));
      if(t===1||!active('Numbers')||!el.isConnected){
        el.textContent=text;el.removeAttribute('aria-label');return;
      }
      const value=n<10?t:1-(1-t)**2;
      const digits=(n*value).toFixed(parts[3]?.length||0).replace('.',parts[2]||'.');
      el.textContent=digits+(parts[4]||'');
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  function numbers(){
    if(active('Numbers'))onView(document.querySelectorAll('.stats-section:not([hidden]) .stat strong'),count);
  }

  // Fine engraved lines and the open book with a rising chart are drawn locally.
  function waves(){
    const lines=[];
    for(let i=0;i<13;i++){
      const k=i/12;
      const d='M '+(8+67*k)+' -2 C '+(173-234*k)+' 91 '+(-80+240*k)+' 167 50 300 S '+(146-210*k)+' 504 '+(93-81*k)+' 602';
      lines.push('<path d="'+d+'" stroke="'+(i%4===0?'var(--gold,#d6ae58)':'currentColor')+'"/>');
      if(i===4||i===9)lines.push('<path class="fx-stream" pathLength="100" d="'+d+'"/>');
    }
    return '<svg class="fx-waves" aria-hidden="true" viewBox="0 0 100 600" preserveAspectRatio="none" fill="none">'+lines.join('')+'</svg>';
  }
  const book=`<svg viewBox="0 0 64 64" aria-hidden="true" fill="none">
    <circle cx="32" cy="32" r="30" fill="#112e53" stroke="#e9c879" stroke-width="1.3"/>
    <circle class="fx-orbit" cx="32" cy="32" r="27" stroke="#efcf85" stroke-width="1.3" stroke-dasharray="2 4 26 55"/>
    <g stroke="#ebc469" stroke-width="3.5">
      <path d="M24 26v-6m8 5V16m8 8V11"/>
    </g>
    <path fill="#fff" d="M15 23q10 0 16 7v10q-6-6-16-7zm34 0q-10 0-16 7v10q6-6 16-7z"/>
    <path stroke="#e9bd61" stroke-width="1.5" d="M12 26v10q10-1 19 6m21-16v10q-10-1-19 6"/>
    <text x="32" y="52" text-anchor="middle" fill="white" font-size="10" font-weight="bold" font-family="Arial,sans-serif" letter-spacing="1">ЦПР</text>
  </svg>`;
  function sides(){
    const holder=document.createElement('div');
    holder.className='fx-gutters';
    for(const side of ['left','right']){
      const rail=document.createElement('div');
      rail.className='fx-edge fx-'+side;
      rail.innerHTML=waves()+'<button type="button" class="fx-seal">'+book+'</button><span class="fx-slim" aria-hidden="true">ЦПР</span>';
      holder.append(rail);
    }
    const buttons=holder.querySelectorAll('button');
    function setPaused(paused){
      holder.classList.toggle('fx-paused',paused);
      buttons.forEach(btn=>{
        btn.title=(paused?'Відтворити':'Призупинити')+' бічну анімацію Центру професійного розвитку';
        btn.setAttribute('aria-label',btn.title);
      });
    }
    buttons.forEach(btn=>btn.onclick=()=>setPaused(!holder.classList.contains('fx-paused')));
    setPaused(false);document.body.append(holder);
  }
  function start(fields){
    for(const [key] of list){
      document.documentElement.classList.toggle('fx'+key,enabled(fields,key));
    }
    if(active('Sections')){
      const blocks=document.querySelectorAll('main > section:not([hidden]):not(.hero):not(.stats-section)');
      onView(blocks,el=>{if(active('Sections'))el.classList.add('fx-arrived');});
    }
    if(active('Enrollment'))onView(document.querySelectorAll('#programGrid'),el=>el.classList.add('fx-seen'));
    if(enabled(fields,'Sides')&&!document.querySelector('.fx-gutters'))sides();
  }
  const medal=`<svg viewBox="0 0 64 76" aria-hidden="true" class="fx-medal">
    <path fill="#b68537" d="M18 36L6 70l12-4 7 10 10-35zm28 0 12 34-12-4-7 10-10-35z"/>
    <path fill="#ffdf8d" d="M20 38L10 66l7-3 6 7 10-31zm24 0 10 28-7-3-6 7-10-31z"/>
    <circle cx="32" cy="29" r="28" fill="#f9d781"/><circle cx="32" cy="29" r="24" fill="#13355d" stroke="#946924" stroke-width="2"/>
    <circle cx="32" cy="29" r="19" fill="none" stroke="#f9d781" stroke-dasharray="1.5 3.5" stroke-width="2"/>
    <path d="M21 29l8 8 14-16" fill="none" stroke="#ffe397" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round" class="fx-tick"/>
  </svg>`;
  function celebrate(banner){
    if(!banner||!active('Award'))return;
    onView([banner],el=>{
      if(!el.isConnected||!active('Award'))return;
      el.classList.add('fx-earned');
      el.insertAdjacentHTML('afterbegin','<span class="fx-medallion" aria-hidden="true">'+medal+'</span>');
    });
  }
  window.DPU_EFFECTS={start,list,enabled,numbers,celebrate,medal};
})();
