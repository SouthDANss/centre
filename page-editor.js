(()=>{
  const {escape:h}=window.DPU_UI;
  const {defaults,specs,slots}=window.DPU_LAYOUT;
  const tools=(key,label,style='')=>`<button type="button" class="${style}" data-edit="${key}">${label}</button>`;
  const tick=(key,title,on)=>`<label class="check"><input data-key="${key}" type="checkbox" ${on?'checked':''}>${title}</label>`;
  const field=(key,label,val='',n=250,large=false)=>`<label>${h(label)}${large?`<textarea data-key="${key}" maxlength="${n}" rows="${n>6000?7:3}">${h(val)}</textarea>`:`<input data-key="${key}" maxlength="${n}" value="${h(val)}">`}</label>`;
  const moves=()=>tools('earlier','↑ Вище')+tools('later','↓ Нижче');
  const title=b=>specs[b.id]?.[0]||b.title||'Новий розділ';
  const file=(k,label,url)=>`<div class="sub"><label>${label}<input type="file" data-file="${k}" accept="image/png,image/jpeg,image/webp"></label>${url?`<div class="line"><img class="thumbnail" src="${h(url)}" alt="">${tools('removeImg','Прибрати зображення','danger')}</div>`:''}</div>`;
  const pair=content=>`<div class="pair">${content}</div>`;
  function combine(def,saved){
    const merged={...structuredClone(def),...structuredClone(saved||{}),fields:{...def.fields,...saved?.fields}};
    const banner=merged.blocks.find(b=>b.id==='hero');
    banner.media ||= 'campus';
    banner.clip ||= '';
    const menu=window.DPU_LAYOUT.menuFor(merged);
    if(menu.length<=18){
      merged.menu=menu;
      merged.fields.programsMenuVersion='1';
    }
    return merged;
  }
  async function picture(f,small){
    if(!['image/png','image/jpeg','image/webp'].includes(f.type)||f.size>12000000)throw Error('Оберіть PNG, JPEG або WebP до 12 МБ.');
    const img=await createImageBitmap(f);
    try{
      const c=document.createElement('canvas');
      for(const w of small?[400,300,200,120]:[1600,1280,1080,880,650,480,300]){
        const factor=Math.min(1,w/img.width,w/img.height);
        c.width=Math.max(1,Math.round(factor*img.width));c.height=Math.max(1,Math.round(factor*img.height));
        c.getContext('2d').drawImage(img,0,0,c.width,c.height);
        for(const q of [.86,.73,.59]){
          const data=c.toDataURL('image/webp',q);
          if(data.length<(small?46000:260000))return data;
        }
      }
      throw Error('Зменште розмір зображення.');
    }finally{img.close();}
  }
  window.startPageEditor=async(root,api,valid,authorizeError)=>{
    const here=()=>root.isConnected&&valid();
    const $=s=>root.querySelector(s);
    root.innerHTML='<div class="note">Завантажуємо сторінку та останню чернетку…</div>';
    let state,base;
    try{
      const [saved,html]=await Promise.all([api(),fetch('/',{signal:AbortSignal.timeout(12000)}).then(r=>r.text())]);
      base=defaults(new DOMParser().parseFromString(html,'text/html'));state=saved;
    }catch(e){
      if(here()){authorizeError(e);root.textContent='Не вдалося завантажити редактор. Оновіть дані.';}
      return;
    }
    if(!here())return;
    let model=combine(base,state.draft||state.published),pending=false,dirty=false,active='header';
    const size=()=>new TextEncoder().encode(JSON.stringify(model)).length;
    root.innerHTML=`<div class="studio">
      <div class="studio-bar box"><div class="actions">${tools('preview','Переглянути')+tools('saveDraft','Зберегти чернетку')+tools('publish','Опублікувати','primary')}</div>
      <div id="editStatus" role="status"></div><small id="used"></small></div>
      <div class="studio-body"><aside id="sections" class="box"></aside><div class="box pad stack" id="properties"></div></div>
      <div class="actions">${tools('restore','Повернути опубліковану версію')+tools('default','Початковий макет')+tools('discard','Видалити чернетку','danger')}</div>
      <dialog class="preview"><div class="cap line"><b>Попередній перегляд</b><div class="actions">${tools('phone','Телефон / комп’ютер')+tools('finish','Закрити')}</div></div></dialog></div>`;
    const status=(s,err=false)=>{$('#editStatus').textContent=s;$('#editStatus').classList.toggle('error',err);};
    const meter=()=>{$('#used').textContent='Обсяг сторінки — '+Math.ceil(size()/1000)+' з 1 350 КБ';};
    function mark(){
      dirty=true;root.dataset.dirty='yes';meter();
      status(size()>1350000?'Зменште кількість або розмір фото.':'Є незбережені зміни',size()>1350000);
    }
    const target=()=>model.blocks.find(b=>b.id===active);
    const tab=(id,text,note='')=>`<button type="button" data-part="${h(id)}" class="${id===active?'selected':''}">${h(text)}${note?'<small>'+note+'</small>':''}</button>`;
    function sidebar(){
      $('#sections').innerHTML=tab('header','Верхня панель')+tab('menu','Вкладки меню')+tab('effects','Анімації')+'<small>ГОЛОВНА СТОРІНКА</small>'+
        model.blocks.map(b=>tab(b.id,title(b),b.hidden?'Приховано':'')).join('')+tools('addBlock','＋ Новий розділ','link')+
        tab('footer','Контакти та підвал')+tab('portal','Кабінет слухача');
    }
    function menuHTML(){
      const links=[...model.blocks.filter(b=>!b.hidden).map(b=>[title(b),'#'+b.id]),['Мої програми','/my-programs'],['Кабінет слухача','/portal'],['Головна','/']];
      return `<h2>Вкладки меню</h2><p>Виберіть розділ або вставте повну адресу HTTPS. Порядок кнопок можна змінювати. Нові розділи сторінки доступні у списку.</p>
        ${model.menu.map((m,i)=>`<div class="module" data-menu="${i}">${pair(field('label','Назва',m.label,72)+field('href','Адреса вкладки',m.href,1000))}
        <label>Прив’язати до розділу<select data-dest><option value="">Обрати розділ…</option>${links.map(([name,key])=>`<option value="${h(key)}">${h(name)}</option>`).join('')}</select></label>
        <div class="line">${tick('button','Виділити кнопкою',m.button)}<div class="actions">${moves()+tools('removeTab','Прибрати','danger')}</div></div></div>`).join('')}
        <div>${tools('addTab','＋ Додати вкладку')}</div>`;
    }
    function colours(b){
      return pair([['background','Фон'],['ink','Текст']].map(([key,label])=>`<div><label>${label}<input data-key="${key}" type="color" value="${h(b[key]||(key==='ink'?'#102b55':'#ffffff'))}"></label>${tools(key==='ink'?'resetInk':'resetBg',b[key]?'Повернути стандартний':'За замовчуванням','link')}</div>`).join(''));
    }
    function bannerOptions(b){
      const items=[['campus','Заставка ДПУ','12 секунд · без звуку'],['photo','Статичне фото','Зображення з комп’ютера'],
        ['video','Своє відео','За посиланням'],['none','Без заставки','Лише текст і кнопки']];
      const description=b.media==='campus'?'Відео повторюється автоматично. Щоб повернутися до фото, виберіть «Статичне фото».':
        b.media==='video'?'Відео має бути доступним без входу. Вставте пряму адресу файла MP4 або WebM. Посилання на сторінку YouTube не підійде.':
        b.media==='photo'?'Виберіть фото або залиште збережене. Положення можна змінити нижче.':'Зображення та відео залишаться в редакторі.';
      return `<fieldset class="banner-options"><legend>Заставка на головній</legend><div class="banner-choices">
        ${items.map(([v,label,hint])=>`<label><input type="radio" name="hero-media" data-key="media" value="${v}" ${b.media===v?'checked':''}><span>${label}<small>${hint}</small></span></label>`).join('')}
        </div><p>${description}</p>
        ${b.media==='video'?`<label>Пряме посилання на відео<input type="url" inputmode="url" data-key="clip" maxlength="2000" value="${h(b.clip)}" placeholder="https://example.org/video.mp4"></label>
          <small>Файл і посилання будуть публічними. Не вставляйте приватні ключі. У разі помилки відобразиться збережене фото.</small>`:''}
        ${b.media==='campus'?'<img class="campus-thumb" src="/assets/dpu-campus.webp" alt="Корпус ДПУ з українським прапором">':''}
        <div class="actions">${tools('preview','Переглянути заставку')}${b.clip?tools('clearClip','Прибрати посилання','link'):''}</div>
      </fieldset>`;
    }
    function ready(){
      const hero=model.blocks.find(b=>b.id==='hero');
      if(hero.media==='photo'&&!hero.photo){status('Додайте фото в розділі «Головний банер» або виберіть інший режим.',true);return false;}
      if(hero.media==='video'&&!window.DPU_BANNER.address(hero.clip)){
        status('Укажіть пряме HTTPS-посилання на відеофайл MP4 або WebM у розділі «Головний банер».',true);return false;
      }
      return true;
    }
    function motionHTML(){
      const {list,enabled}=window.DPU_EFFECTS;
      const group=(title,keys)=>`<fieldset class="motion-group"><legend>${title}</legend>
        ${keys.map(k=>{
          const [key,name,note]=list.find(([id])=>id===k);
          return `<label class="motion-row"><span>${name}<small>${note}</small></span>
            <input role="switch" type="checkbox" data-effect="${key}" aria-label="${name}" ${enabled(model.fields,key)?'checked':''}></label>`;
        }).join('')}</fieldset>`;
      return `<div class="line"><h2>Анімації</h2><span id="effectsCount" role="status"></span></div>
        <p>Виберіть ефекти й натисніть «Опублікувати». Для перевірки змін на головній скористайтеся кнопкою «Переглянути».</p>
        ${group('Головна сторінка',['Numbers','Cards','Sections','Enrollment'])}
        ${group('Мої програми',['Progress','Award'])}
        <div class="motion-sample"><div class="line"><small>Приклад для слухача</small>${tools('tryStudy','Повторити приклад','link')}</div>
          <div data-motion-sample></div></div>
        ${group('Оформлення сторінок',['Sides'])}
        <small>Відеозаставка налаштовується окремо в розділі «Головний банер». Якщо на пристрої ввімкнено зменшення руху, ефекти не відтворюються.</small>`;
    }
    function sampleMotion(){
      const {medal,enabled}=window.DPU_EFFECTS;
      const has=key=>enabled(model.fields,key);
      const count=window.DPU_EFFECTS.list.filter(([key])=>has(key)).length;
      $('#effectsCount').textContent='Увімкнено '+count+' з 7';
      $('[data-motion-sample]').innerHTML=`<div class="motion-scene ${has('Progress')?'fxProgress':''} ${has('Award')?'fxAward':''}">
        <div class="fx-course-meter"><div><span>Складено тестів</span><span>3 із 3 · 100%</span></div>
          <span class="fx-track" style="--done:1"><i></i></span></div>
        <div class="motion-result fx-earned">${has('Award')?'<span class="fx-medallion">'+medal+'</span>':''}
          <span><strong>Ваш сертифікат</strong><small>Зразок · Навчання завершено</small></span></div></div>`;
    }
    function paint(){
      sidebar();meter();
      const panel=$('#properties');
      if(active==='menu'){panel.innerHTML=menuHTML();return;}
      if(active==='effects'){panel.innerHTML=motionHTML();sampleMotion();return;}
      const b=target(),custom=b&&!slots.includes(b.id);
      const pre=active==='header'?tick('hideTop','Сховати верхню смугу',model.hideTop)+file('headerLogo','Окрема емблема шапки',model.headerLogo):
        active==='footer'?tick('hideFooter','Приховати підвал',model.hideFooter)+file('footerLogo','Окрема емблема підвалу',model.footerLogo):
        active==='hero'?bannerOptions(b):'';
      const settings=b?`<div class="line">${tick('hidden','Приховати розділ',b.hidden)}<div class="actions">${moves()}${custom?tools('removeBlock','Видалити','danger'):''}</div></div>
        ${active!=='hero'||['photo','video'].includes(b.media)?file('photo',b.media==='video'?'Фото, якщо відео недоступне':'Зображення з комп’ютера',b.photo):''}
        ${active==='hero'&&b.media==='photo'?tick('hideDecoration','Приховати декоративні елементи',model.hideDecoration):''}
        ${b.photo&&(!b.media||b.media==='photo')?pair(field('alt','Опис для озвучування',b.alt)+`<label>Положення<select data-key="position">${[['right',custom||b.id==='hero'?'Праворуч':'Після тексту'],['left',custom||b.id==='hero'?'Ліворуч':'Перед текстом'],['wide','На всю ширину']].map(([k,t])=>`<option value="${k}" ${b.position===k?'selected':''}>${t}</option>`).join('')}</select></label>`):''}
        ${colours(b)}`:'';
      const inputs=custom?field('title','Заголовок',b.title,220)+field('text','Текст',b.text,16000,true)+pair(field('label','Підпис кнопки',b.label,90)+field('href','Адреса кнопки',b.href,1000))+tools('pin','Додати вкладку для цього розділу'):
        specs[active][1].map(([k,label])=>field(k,label,model.fields[k],k.endsWith('Url')?1000:6000,(model.fields[k]||'').length>64||model.fields[k]?.includes('\n'))).join('');
      panel.innerHTML=`<h2>${h(custom?'Власний розділ':specs[active][0])}</h2>${pre}${settings}
        ${active==='news'?'<small>Тексти новин редагуються в меню «Оголошення». Блок з’явиться за наявності публікацій.</small>':''}
        ${active==='catalog'?'<small>Склад програм і вартість змінюються в меню «Програми».</small>':''}
        ${inputs}`;
    }
    root.oninput=e=>{
      const el=e.target,k=el.dataset.key,row=el.closest('[data-menu]');
      if(el.dataset.effect){
        model.fields['effect'+el.dataset.effect]=el.checked?'on':'off';
        sampleMotion();mark();return;
      }
      if(!k)return;
      const obj=row?model.menu[+row.dataset.menu]:['hideDecoration','hideTop','hideFooter'].includes(k)?model:
        ['hidden','alt','position','background','ink','title','text','label','href','media','clip'].includes(k)?target():model.fields;
      obj[k]=el.type==='checkbox'?el.checked:el.value;
      if(k==='media'){
        if(!window.DPU_BANNER.address(obj.clip))obj.clip='';
        paint();$('[data-key=media]:checked').focus({preventScroll:true});
      }
      if(k==='title'||k==='hidden')sidebar();
      if(el.type==='color')el.parentElement.nextElementSibling.textContent='Повернути стандартний';
      mark();
    };
    root.onchange=async e=>{
      const el=e.target,k=el.dataset.file;
      if(el.hasAttribute('data-dest')&&el.value){
        const address=el.closest('[data-menu]').querySelector('[data-key=href]');
        address.value=el.value;address.dispatchEvent(new Event('input',{bubbles:true}));return;
      }
      if(!k||!el.files[0]||pending)return;
      const obj=k==='photo'?target():model;
      pending=true;root.inert=true;status('Опрацьовуємо файл…');
      try{
        const data=await picture(el.files[0],k!=='photo');
        if(!here())return;
        obj[k]=data;paint();mark();
      }catch(err){status(err.message||'Не вдалося відкрити файл.',true);}
      finally{pending=false;root.inert=false;}
    };
    function preview(){
      const d=$('dialog'),frame=document.createElement('iframe');
      frame.title='Вигляд сторінки';frame.dpuPreview=structuredClone(model);
      frame.src=active==='portal'?'/portal?preview=1':'/?preview=1';
      d.append(frame);d.showModal();d.onclose=()=>frame.remove();
    }
    async function store(stateName){
      const discard=stateName==='discard',publish=stateName==='publish';
      if(!discard&&!ready())return;
      if(!discard&&size()>1350000){status('Зменште обсяг фотографій перед збереженням.',true);return;}
      if(!discard&&model.menu.some(m=>!m.label.trim()||!m.href.trim())){status('Укажіть назву та адресу кожної вкладки.',true);return;}
      if(publish&&model.menu.some(m=>m.href.startsWith('#')&&!model.blocks.some(b=>'#'+b.id===m.href&&!b.hidden))){
        status('У меню є посилання на прихований або відсутній розділ. Перевірте вкладки.',true);return;
      }
      if(discard&&!confirm('Видалити чернетку й повернутися до опублікованої сторінки?'))return;
      if(publish&&!confirm('Сторінку, фото й посилання на відео бачитимуть усі відвідувачі. Опублікувати зараз?'))return;
      pending=true;root.inert=true;status('Записуємо та перевіряємо дані…');
      try{
        const result=await api({action:'page',state:stateName,version:state.version,page:discard?undefined:model});
        if(!here())return;
        state.version=result.version;
        if(discard)model=combine(base,state.published);
        if(publish)state.published=structuredClone(model);
        state.draft=discard||publish?null:structuredClone(model);
        dirty=false;delete root.dataset.dirty;paint();
        status(discard?'Чернетку видалено.':publish?'Опубліковано. Зміни буде видно на сайті після оновлення кешу.':'Чернетку збережено та перевірено. Її бачать лише адміністратори.');
      }catch(err){if(here()){authorizeError(err);status(err.status?err.message:'Немає підтвердження запису. Оновіть дані перед повторною спробою.',true);}}
      finally{root.inert=false;pending=false;}
    }
    root.onclick=e=>{
      const button=e.target.closest('button');if(!button||pending)return;
      const {edit,part}=button.dataset;
      if(part){active=part;paint();if(innerWidth<1000)$('#properties').scrollIntoView({block:'start'});return;}
      const el=button.closest('[data-menu]'),b=target();
      const list=el?model.menu:model.blocks,idx=el?Number(el.dataset.menu):list.indexOf(b);
      switch(edit){
        case 'preview':if(ready())preview();return;
        case 'tryStudy':sampleMotion();return;
        case 'clearClip':b.clip='';break;
        case 'finish':$('dialog').close();return;
        case 'phone':$('iframe').classList.toggle('narrow');return;
        case 'saveDraft':return store('draft');
        case 'publish':return store('publish');
        case 'discard':active='header';return store('discard');
        case 'restore':case 'default':
          if(dirty&&!confirm('Відкинути локальні зміни?'))return;
          model=combine(base,edit==='restore'?state.published:null);active='header';break;
        case 'removeTab':model.menu.splice(idx,1);break;
        case 'addTab':case 'pin':
          if(model.menu.length>=18){status('Можна додати до 18 вкладок.',true);return;}
          model.menu.push({label:edit==='pin'?title(b).slice(0,72):'',href:edit==='pin'?'#'+b.id:''});active='menu';break;
        case 'addBlock':
          if(model.blocks.length>=30){status('Додано 30 розділів.',true);return;}
          active='section-'+crypto.randomUUID();model.blocks.push({id:active});break;
        case 'removeBlock':
          if(!confirm('Прибрати розділ і пов’язані вкладки?'))return;
          model.blocks.splice(idx,1);model.menu=model.menu.filter(m=>m.href!=='#'+active);active='menu';break;
        case 'earlier':case 'later':{
          const at=idx+(edit==='earlier'?-1:1);
          if(at<0||at>=list.length)return;
          [list[idx],list[at]]=[list[at],list[idx]];break;
        }
        case 'resetInk':b.ink='';break;
        case 'resetBg':b.background='';break;
        case 'removeImg':if(b)b.photo='';else model[active+'Logo']='';break;
        default:return;
      }
      paint();mark();
      if(['addTab','pin'].includes(edit))$('#properties [data-menu]:last-of-type input')?.focus();
    };
    paint();status(state.draft?'Завантажено спільну чернетку.':'Відкрито поточну версію сайту.');
  };
})();
