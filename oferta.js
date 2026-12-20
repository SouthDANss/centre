(async()=>{
  const main=document.getElementById('current'),previous=document.getElementById('previous');
  const el=(parent,tag,label)=>{const x=document.createElement(tag);x.textContent=label;parent.append(x);return x;};
  function version(parent,v){
    const block=el(parent,'article','');
    el(block,'h3',v.label);
    el(block,'p',v.order+' · з '+new Date(v.effective).toLocaleDateString('uk-UA',{timeZone:'Europe/Kyiv'}));
    for(const [kind,label] of [['pdf','Оферта та додатки (PDF)'],['p7s','Файл підпису (КЕП)']]){
      const a=el(block,'a',label);a.href='/api/offers?id='+encodeURIComponent(v.id)+'&kind='+kind;
    }
  }
  try{
    const r=await fetch('/api/offers',{cache:'no-store'});if(!r.ok)throw Error();
    const {versions,current,enabled,draft,preliminary}=await r.json();
    main.replaceChildren();previous.replaceChildren();
    if(current){
      el(main,'small',enabled?'ЧИННА РЕДАКЦІЯ':'ПІДПИСАННЯ ПРИЗУПИНЕНО');
      version(main,versions.find(v=>v.id===current));
    }else{
      el(main,'small','ПРОЄКТ  •  19 ГРУДНЯ 2026');
      el(main,'h2','Умови навчання для фізичних осіб');
      el(main,'p','Редакція для ознайомлення. Університет ще не затвердив цей текст. Підписання та оплата за проєктом недоступні.');
      if(draft){
        const link=el(main,'a','Переглянути проєкт оферти');
        link.className='of-doc';link.href='/api/offers?id='+encodeURIComponent(draft.id)+'&kind=pdf';
        link.target='_blank';link.rel='noopener';
        el(main,'div','PDF · 2 сторінки · умови повернення в розділі 4').className='of-note';
      }
      if(preliminary){
        const status=el(main,'p','Попереднє оформлення відкрите. ');status.className='of-status';
        el(status,'a','Перейти до кабінету слухача').href='/portal';
      }
      const section=el(main,'div','');section.className='of-dates';
      el(section,'label','Перевірте дату початку навчання').htmlFor='startDate';
      const input=el(section,'input','');input.type='date';input.id='startDate';
      const result=el(section,'output','Виберіть дату, щоб дізнатися, чи потрібна окрема згода. Дата тут не зберігається.');
      result.setAttribute('for','startDate');
      input.addEventListener('change',async()=>{
        const value=input.value;
        if(!value){result.textContent='Виберіть дату початку навчання.';return;}
        result.textContent='Перевіряємо дату…';
        try{
          const res=await fetch('/api/offers?start='+encodeURIComponent(value),{cache:'no-store'});
          if(!res.ok)throw Error();
          const {days,required}=await res.json();
          if(input.value!==value)return;
          result.textContent=days<0?'Ця дата вже минула. Виберіть інший день.':days===0?'Навчання починається сьогодні. Зверніться до Центру.':required?
            'Менше 14 днів. Для цієї дати в заяві з’явиться окрема позначка. Можна також попросити іншу дату.':
            'До навчання щонайменше 14 днів. Сьогодні окрема позначка не потрібна. Під час оформлення дату перевіримо знову.';
        }catch{if(input.value===value)result.textContent='Перевірте дату або повторіть спробу пізніше.';}
      });
    }
    for(const v of versions)if(v.id!==current)version(previous,v);
    if(!previous.children.length)previous.textContent='Попередніх редакцій поки немає.';
  }catch{
    main.textContent='Не вдалося завантажити документи. Оновіть сторінку або зверніться до Центру.';
    previous.textContent='Архів тимчасово недоступний.';
  }
})();
