(() => {
  const h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const when=s=>new Date(s).toLocaleString('uk-UA',{timeZone:'Europe/Kyiv'});
  const btn=(label,cmd,primary=false)=>`<button type="button" data-do="${cmd}" class="${primary?'strong':''}">${label}</button>`;
  const action=(label,cmd)=>`<button data-submit="${cmd}" class="strong">${label}</button>`;
  const chk=(key,label,required=true)=>`<label><input type="checkbox" name="${key}" ${required?'required':''}>${label}</label>`;
  const field=(key,title,type='text',defaultValue='')=>`<label>${title}<input type="${type}" name="${key}" value="${h(defaultValue)}" required></label>`;
  function invite(data,docs,draft){
    const apps=data.applications.filter(a=>!a.invoice&&!a.number&&!a.url&&!/^(Оплачено|Безоплатно|Сплачено)$/i.test(a.payment)&&a.status!=='Відхилено'&&
      !docs.some(d=>d.terms.application===a.id&&!d.cancelled&&!!d.draft===draft)&&data.courses.some(c=>c.id===a.courseId&&!c.intake?.self&&(c.status.toLowerCase()==='active'||c.status==='closed')&&Number(String(c.price).replace(/\s/g,'').replace(',','.'))>0));
    return `<details class="boxdoc"><summary>${draft?'Підготувати попередню заяву':'Оформити заяву для фізичної особи'}</summary>
      ${!apps.length?'<p>Немає заявок для ручного оформлення. Для наборів з автоматичним оформленням заява відразу доступна слухачу.</p>':`<form data-process="invite">
      ${draft?'<p>Вкажіть погоджені зі слухачем дати. Попередня заява не є договором. Рахунок і запит на оплату не формуються.</p>':''}
      <label>Заявка на навчання<select name="application" required><option value="">Виберіть заявку</option>
      ${apps.map(a=>`<option value="${h(a.id)}">${h(a.name)} · ${h(a.course)} · ${h(a.amount)} · ${h(a.id)}</option>`).join('')}</select></label>
      <div class="cols">${field('from','Початок навчання','date')}${field('to','Завершення','date')}${field('until','Відповісти до','date')}${draft?'':field('due','Сплатити до','date')}</div>
      ${field('location','Адреса або спосіб доступу')}${field('conditions','Умови участі, оцінювання та успішного завершення')}
      ${field('certificate','Документ і строк видачі')}${draft?'':`<label>Одержувач, ЄДРПОУ, IBAN та банк<textarea name="details" required maxlength="3500" rows="4">${h(data.brand.invoiceTemplate)}</textarea></label>
      ${field('purpose','Призначення платежу')}`}${chk('individual','Перевірено умови. Слухач платить за себе як фізична особа.')}
      ${action('Відкрити заяву в кабінеті слухача','invite')}</form>`}
      </details>`;
  }
  function earlyField(d){
    if(!d.early)return '';
    return `<div class="early-block">
      <strong>До навчання менше 14 днів</strong>
      <p>${h(d.timing.notice)}</p>
      ${chk('early',h(d.timing.request))}
      <p>Вибір добровільний. Якщо дата не підходить, попросіть Центр запропонувати іншу. За наявності оплати можна звернутися щодо повернення коштів.</p>
      ${btn('Запросити іншу дату','later')}
    </div>`;
  }
  function receipt(c,preliminary){
    if(!c)return '';
    const title=c.status==='later'?'Запитано іншу дату':c.required?
      (preliminary?'Вибір у попередній заяві':'Прохання про ранній початок'):'Окрема згода не запитувалася';
    return `<div class="early-record"><strong>${title}</strong> · ${when(c.at)} за Києвом
      ${c.request?`<p>${h(c.request)} ${h(c.notice)}</p>`:''}</div>`;
  }
  function card(d,admin,enabled,preliminary){
    const t=d.terms,s=d.signed,available=!s&&!d.cancelled&&!d.expired&&!d.disabled,
      canSign=available&&!d.draft&&!d.preference&&(d.demo||enabled&&!admin),
      canSave=available&&d.draft&&preliminary&&!admin,
      state=d.cancelled?'Скасовано':s?'Підписано':d.expired?'Строк минув':d.disabled?'Недоступна для змін':d.preference?.status==='later'?'Інша дата':
        d.draft?(d.preference?'Вибір збережено':'Проєкт'):d.expires>Date.now()?'Код надіслано':'Очікує підписання';
    const code=d.expires>Date.now();
    return `<article class="boxdoc" data-doc="${h(d.id)}">
      <div class="topdoc"><small>${d.demo?'ТЕСТ • ':d.draft?'ПРОЄКТ • ':''}${s?'№ '+h(s.number):'Заява '+h(t.application)} · ${when(s?.at||d.created)}</small>
      <span class="flag ${s?'ok':''}">${state}</span></div>
      <h3>${h(t.course)}</h3><p>${h(t.name)} · ${h(t.email)} · ${h(t.phone)}</p>
      <b>${h(t.amount)} грн</b> · ${h(t.from)} — ${h(t.to)} · ${h(t.format)} · ${h(t.hours)}
      ${d.draft?'<p>Попередня заява для узгодження дати. Договір не укладається. Не сплачуйте кошти за проєктом. Після затвердження оферти буде потрібне нове підтвердження.</p>':''}
      ${d.updated&&!s&&!d.preference&&!d.pending?'<p>Центр змінив умови набору. Перевірте їх і підтвердьте свій вибір ще раз.</p>':''}
      ${receipt(s?.choice||d.preference||d.pending,d.draft||!s)}
      ${s&&!d.demo?`<p>Оплата – ${h(d.payment)}</p>`:''}
      <details ${canSign&&!code?'open':''}><summary>Умови та реквізити</summary>
        <p>${h(t.edition.label)} · Відповісти до ${h(t.until)}${d.draft?'':' · Передоплата до '+h(t.due)}</p>
        <p>${h(t.location)}</p><p>${h(t.conditions)}</p><p>${h(t.certificate)}</p>
        ${d.draft?'':`<p class="docline">${h(t.details)}</p><p>Призначення платежу – ${h(t.purpose)}</p>`}
        ${s?`<p>Заява ${h(s.nonce)} · ${h(s.method)} · ${when(s.at)} за Києвом</p>`:''}
      </details>
      <div class="bar">${btn(d.demo?'Умови тесту (PDF)':d.draft?'Проєкт оферти (PDF)':'Оферта (PDF)','file-offer')}${d.demo||d.draft?'':btn('КЕП Університету','file-p7s')}
        ${btn(s?'Заява (PDF)':'Переглянути заяву (PDF)','file-statement')}${btn(s?'Договір (PDF)':d.draft?'Проєкт договору (PDF)':'Усі умови (PDF)','file-contract')}${s?btn('Рахунок (PDF)','file-invoice'):''}</div>
      ${d.inbox?`<div class="mailbox"><strong>Тестова скринька · ${when(d.inbox.at)}</strong>
        <p><b>${h(d.inbox.subject)}</b></p><p>${h(d.inbox.text)}</p>
        ${d.inbox.files?`<small>Вкладення доступні вище · ${d.inbox.files.map(h).join(' · ')}</small>`:''}</div>`:''}
      ${s?`<p>${d.delivery==='sandbox'?'Документи в тестовій скриньці.':d.delivery==='sent'?'Сервіс прийняв лист із документами.':d.delivery==='failed'?'Лист не надіслано. Заяву збережено, документи можна завантажити.':'Заяву збережено. Надсилання ще не підтверджено.'}</p>
        ${admin?btn('Надіслати документи повторно','resend'):''}`:''}
      ${canSave?`<form class="legend" data-process="preference">
          ${chk('individual','Планую оплатити власне навчання.')}
          ${earlyField(d)}
          ${action(d.preference?'Оновити вибір у проєкті':'Зберегти попередню заяву','preference')}
        </form>`:''}
      ${canSign?`<div class="legend">
        ${code?`<form data-process="accept"><label>Одноразовий код до ${when(d.expires)} за Києвом<br>
        <input required name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" placeholder="000000"></label>
        ${action(d.demo?'Підписати тестову заяву':'Підписати заяву й укласти договір','accept')}</form>`:''}
        <details ${!code?'open':''}><summary>${code?'Запитати новий код':'Підтвердити умови'}</summary><form data-process="code">
        ${chk('individual','Замовляю навчання для себе за власні кошти.')}
        ${chk('accept','Приймаю зазначену в заяві редакцію оферти й умови обраного набору. Перевірено дані, вартість, порядок відмови, обробки персональних даних і повернення коштів.')}
        ${earlyField(d)}
        ${action(d.demo?'Отримати тестовий код':'Надіслати код на мою пошту','code')}</form></details></div>`:''}
      ${admin&&!s&&!d.cancelled?btn('Скасувати заяву','cancel'):''}
      <div role="status"></div></article>`;
  }
  window.DPUContracts=async(root,user,data)=>{
    const admin=!!data;
    root.className='ct';
    let model,busy=false;
    const live=()=>root.isConnected&&window.firebase.auth().currentUser?.uid===user.uid;
    async function call(payload){
      const token=await user.getIdToken();
      if(!live())throw Error('Сеанс завершено.');
      const res=await fetch('/api/contracts',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify({...payload,admin}),cache:'no-store',signal:AbortSignal.timeout(50000)});
      if(res.ok&&payload.action==='file')return res.blob();
      const r=await res.json();if(!res.ok)throw Object.assign(Error(r.error||'Спробуйте оновити дані.'),{status:res.status});return r;
    }
    function draw(){
      if(!live())return;
      if(!admin&&!model.docs.length){root.innerHTML='<p><a href="/oferta">Публічна оферта для фізичних осіб</a></p>';return;}
      root.innerHTML=`<section class="boxdoc"><div class="topdoc"><h3>${admin?'Реєстр договорів':'Мої договори'} · ${model.docs.length}</h3><a href="/oferta" target="_blank" rel="noopener">Оферта й архів</a></div>
        ${admin?`<p>${model.enabled?'Доступна редакція '+h(model.version):model.preliminary?'Дати та автоматичне оформлення можна налаштувати в розділі «Програми». Тут з’являються попередні заяви, які слухачі зберегли. Підписання й оплату за ним вимкнено.':'Підписання реальних договорів вимкнене. Перевірте весь процес із вигаданим слухачем. Листи залишаться у тестовій скриньці.'}</p>
        <div class="bar">${btn('Тест • за 7 днів','example-soon',true)}${btn('Тест • за 14 днів','example-boundary')}${btn('Тест • за 21 день','example')}${btn('Оновити','refresh')}</div>`:btn('Оновити','refresh')}
        ${model.docs.length>1?'<label>Знайти в реєстрі<input type="search" placeholder="ПІБ, програма, номер або статус"></label>':''}
        <div role="status"></div></section>${admin&&(model.enabled||model.preliminary)?invite(data,model.docs,model.preliminary):''}
        ${model.docs.map(d=>card(d,admin,model.enabled,model.preliminary)).join('')}`;
    }
    root.onchange=e=>{
      if(e.target.name!=='application'||!admin)return;
      const a=data.applications.find(x=>x.id===e.target.value);
      const s=data.courses.find(c=>c.id===a?.courseId)?.intake;
      const fields=e.target.form.elements;
      for(const k of ['from','to','until','due','location','conditions','certificate','purpose','details']){
        if(fields[k])fields[k].value=k==='details'?s?.details||data.brand.invoiceTemplate||'':k==='until'?s?.due||'':s?.[k]||'';
      }
    };
    root.oninput=e=>{
      if(e.target.type==='search')root.querySelectorAll('article').forEach(a=>a.hidden=!a.textContent.toLowerCase().includes(e.target.value.trim().toLowerCase()));
    };
    async function run(node,cmd,form){
      if(busy||!live())return;
      if(cmd==='later'&&!confirm('Повідомити Центр, що вам потрібна інша дата? Поточний запит на код буде скасовано.'))return;
      if(cmd==='cancel'&&!confirm('Скасувати цю непідписану заяву?'))return;
      const box=node.closest('article'),id=box?.dataset.doc;
      const msg=(box||root).querySelector('[role=status]');
      msg.className='';msg.textContent='Виконуємо запит…';
      busy=true;root.inert=true;
      try{
        if(cmd==='refresh'){
          model=await call({action:admin?'registry':'list'});draw();return;
        }
        if(cmd.startsWith('file-')){
          const kind=cmd.slice(5),blob=await call({action:'file',id,kind,termsHash:model.docs.find(x=>x.id===id)?.termsHash});
          if(!live())return;
          const a=document.createElement('a');a.href=URL.createObjectURL(blob);
          a.download=(kind==='p7s'?'offer-'+id+'.pdf.p7s':kind+'-'+id+'.pdf');a.click();
          setTimeout(()=>URL.revokeObjectURL(a.href),60000);msg.textContent='';return;
        }
        const payload=form?Object.fromEntries(new FormData(form)):{};
        for(const key of ['early','individual','accept'])payload[key]=payload[key]==='on';
        const doc=model.docs.find(d=>d.id===id);
        if(cmd==='invite'&&model.preliminary){payload.preliminary=true;payload.due=payload.until;}
        if(cmd==='example-soon'||cmd==='example-boundary'){payload.days=cmd==='example-soon'?7:14;cmd='example';}
        if(cmd==='later'){cmd='preference';payload.later=true;}
        const r=await call({...payload,id,action:cmd,termsHash:doc?.termsHash,windowRequired:doc?.timing?.required,policy:doc?.timing?.policy});
        if(!live())return;
        model.docs=[r,...model.docs.filter(d=>d.id!==r.id)];draw();
        root.querySelector('article')?.scrollIntoView({block:'nearest'});
        if(cmd==='code')root.querySelector('[name=code]')?.focus();
      }catch(e){
        if([409,410].includes(e.status)&&['code','preference','accept'].includes(cmd)){
          try{model=await call({action:admin?'registry':'list'});draw();}catch{}
        }
        const errorArea=msg.isConnected?msg:root.querySelector('[role=status]');
        errorArea.className='problem';errorArea.textContent=e.message||'Спробуйте ще раз.';errorArea.scrollIntoView({block:'nearest'});
      }finally{busy=false;root.inert=false;}
    }
    root.onclick=e=>{const b=e.target.closest('[data-do]');if(b)run(b,b.dataset.do);};
    root.onsubmit=e=>{e.preventDefault();run(e.target,e.target.dataset.process,e.target);};
    root.innerHTML='<div role="status"></div>'+btn('Повторити завантаження','refresh');
    await run(root,'refresh');
  };
})();
