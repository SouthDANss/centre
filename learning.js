(() => {
  'use strict';
  const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date=s=>s?.split('-').reverse().join('.')||'—';
  const letters='АБВГД';
  const button=(text,cmd,id='',style='')=>`<button type="button" class="${style}" data-go="${cmd}" data-value="${h(id)}">${h(text)}</button>`;
  const option=(v,label,selected)=>`<option value="${h(v)}" ${selected===v?'selected':''}>${h(label)}</option>`;
  const pill=(label,done=false)=>`<span class="lr-pill ${done?'lr-ok':''}">${h(label)}</span>`;
  const rule=q=>q.threshold?'Прохідний бал — '+q.threshold+'%':'Достатньо відповісти на всі запитання';
  const limit=q=>q.max?'Спроби — '+q.used+' з '+q.max:'Необмежено спроб';
  const result=q=>q.used?`${q.correct} з ${q.total} · ${q.score}% · ${date(q.when)}`:'Ще немає спроб';
  function download(data,name){
    const bytes=Uint8Array.from(atob(data.pdf),c=>c.charCodeAt(0));
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([bytes],{type:'application/pdf'}));
    a.download=name+'.pdf';document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),60000);
  }
  function message(root,error,ok=false){
    const target=root.querySelector('[data-message]');
    if(!target)return;
    target.className=ok?'lr-success':'lr-error';
    target.textContent=error?.message||error||'Не вдалося завантажити дані. Оновіть сторінку.';
    target.scrollIntoView({block:'nearest'});
  }
  const moment=ms=>new Date(ms).toLocaleString('uk-UA',{timeZone:'Europe/Kyiv',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
  const duration=q=>q.minutes?q.minutes+' хв на спробу':'Без таймера';
  const endLabel=q=>q.until?moment(q.until):'Без кінцевого терміну';
  const clock=ms=>{
    const s=Math.max(0,Math.ceil(ms/1000));
    return [Math.floor(s/3600),Math.floor(s%3600/60),s%60].map(n=>String(n).padStart(2,'0')).join(':');
  };
  const history=q=>q.history?.length?`<details class="lr-history"><summary>Історія спроб · ${q.used}</summary>
    ${q.history.map((a,i)=>`<p>№ ${i+1} · ${date(a.when)} · ${a.correct} з ${a.total} · <b>${a.score}%</b> · ${a.passed?'Складено':'Не складено'}${a.expired?' · Час вичерпано':''}</p>`).join('')}</details>`:'';
  function materials(program,item){
    const list=(program.materials||[]).filter(m=>m.kind!=='test');
    const topics=item?.topics||[];
    const links=items=>window.DPU_UI.resources(items).replace('<h3>Матеріали програми</h3>','');
    return `<section class="lr-materials lr-grid"><div class="lr-line"><h3>Матеріали програми</h3>${topics.length?pill('Тем — '+topics.length):''}</div>
      ${links(list)}
      ${topics.map((topic,i)=>`<details class="lr-topic">
        <summary><span>${String(i+1).padStart(2,'0')}</span><strong>${h(topic.title)}</strong></summary>
        <div class="lr-body">${topic.body?'<div class="preserve">'+h(topic.body)+'</div>':''}${links(topic.links)}</div>
      </details>`).join('')}
      ${!topics.length&&!list.length?'<p>Матеріали ще не додано.</p>':''}</section>`;
  }
  async function learner(list,uid,request){
    list.className='lr lr-grid';
    list.innerHTML='<p role="status">Завантажуємо матеріали й тести…</p>';
    let items,programs,canAdmin;
    try{({items,programs,canAdmin}=await request({action:'mine'}));}
    catch{
      if(!list.isConnected)return;
      list.innerHTML='<div class="lr-error">Не вдалося отримати матеріали та тести. '+button('Повторити','retry')+'</div>';
      list.querySelector('button').onclick=()=>learner(list,uid,request);
      return;
    }
    if(!list.isConnected)return;
    const adminLink=document.querySelector('#adminLink');
    if(adminLink)adminLink.hidden=!canAdmin;
    if(!programs?.length){
      list.innerHTML='<div class="lr-box lr-grid"><h3>Ще немає підтверджених зарахувань</h3><p>Програма з’явиться тут, коли Центр підтвердить зарахування. Статус заявки можна перевірити в кабінеті слухача.</p><a class="refresh" href="/portal">До моїх заявок →</a></div>';
      return;
    }
    const groups=programs.map(p=>({p,item:items.find(r=>r.app===p.applicationId)}));
    const dates=({item,p})=>item?date(item.starts)+' — '+date(item.opens):p.dates?date(p.dates.from)+' — '+date(p.dates.to):'Дати уточнюються';
    list.innerHTML=`${groups.length>1?`<nav class="lr-courses" aria-label="Вибрати програму">${groups.map(({p},i)=>
      `<button type="button" data-course="${i}">${h(p.programTitle)}<small>${dates(groups[i])}</small></button>`).join('')}</nav>`:''}
      ${groups.map(({p,item},i)=>`<article data-course-panel="${i}" class="lr-course lr-grid" hidden>
        <header class="lr-course-head"><div>Зараховано · ${dates(groups[i])} ${p.hours?' · '+h(p.hours):''}</div>
          <h2>${h(p.programTitle)}</h2>
          <a href="#test-${i}" data-jump>Підсумкове тестування ↓</a>
          <div class="fx-course-meter" hidden>
            <div><span>Складено тестів</span><span data-fx-count></span></div>
            <span class="fx-track" role="progressbar" aria-label="Складено тестів" aria-valuemin="0"><i></i></span>
          </div></header>
        <div data-materials>${materials(p,item)}</div>
        <section id="test-${i}" class="lr-study" data-study="${h(p.applicationId)}"></section>
      </article>`).join('')}`;
    const panes=[...list.querySelectorAll('[data-course-panel]')],buttons=[...list.querySelectorAll('[data-course]')];
    function activate(i){
      panes.forEach((el,n)=>el.hidden=n!==i);
      buttons.forEach((el,n)=>el.setAttribute('aria-pressed',String(n===i)));
    }
    buttons.forEach((b,i)=>b.onclick=()=>activate(i));
    activate(Math.max(0,groups.findIndex(g=>g.item?.tests.some(q=>q.session))));
    panes.forEach((pane,i)=>{
      const root=pane.querySelector('[data-study]'),{p,item}=groups[i];
      pane.querySelector('[data-jump]').onclick=e=>{e.preventDefault();root.scrollIntoView({block:'start'});};
      if(item)study(root,uid,item,request,updated=>pane.querySelector('[data-materials]').innerHTML=materials(p,updated));
      else root.innerHTML=`<h3>Підсумкове тестування</h3><div class="lr-hint">Відкриття та кінцевий термін ще не визначено. Центр має уточнити набір для заявки № ${h(p.applicationId)}.</div>`;
    });
  }
  function study(root,uid,current,request,updateMaterials){
    let busy=false,feedback,ticker,active=null,savePending,autoRetry;
    const meter=root.closest('[data-course-panel]').querySelector('.fx-course-meter');
    let hadCertificate=!!current.certificate;
    let base=current.now,seen=performance.now();
    const now=()=>base+performance.now()-seen;
    const reset=data=>{current=data;base=data.now;seen=performance.now();};
    const key=q=>['dpu-test',uid,current.app,q.rev,q.used].join(':');
    const saved=q=>{
      if(q.draft)return [...q.draft];
      try{const a=JSON.parse(localStorage.getItem(key(q)));if(Array.isArray(a)&&a.length===q.count)return a;}catch{}
      return Array(q.count).fill(null);
    };
    function schedule(q){
      return `<dl class="lr-times"><div><dt>${q.personal?'Особистий доступ з':'Відкриття'}</dt><dd>${moment(q.from)}</dd></div>
        <div><dt>Кінцевий термін</dt><dd>${endLabel(q)}</dd></div>
        <div><dt>Тривалість</dt><dd>${duration(q)}</dd></div></dl>`;
    }
    function intro(){
      clearInterval(ticker);clearTimeout(autoRetry);active=null;
      const {tests,certificate:c,complete,opens,ready}=current;
      const count=tests.filter(q=>q.passed).length;
      meter.hidden=!tests.length;
      if(tests.length){
        const track=meter.querySelector('[role=progressbar]');
        track.setAttribute('aria-valuemax',tests.length);
        track.setAttribute('aria-valuenow',count);
        track.style.setProperty('--done',count/tests.length);
        meter.querySelector('[data-fx-count]').textContent=count+' із '+tests.length+' · '+Math.round(100*count/tests.length)+'%';
      }
      root.innerHTML=`<div class="lr-line"><h3>Підсумкове тестування</h3>${tests.length?pill(c?'Навчання завершено':'Складено '+count+' з '+tests.length,!!c||complete):''}</div>
        <div class="lr-line"><p>Час указано за Києвом</p>${button('Оновити','refresh','','lr-plain')}</div>
        <div data-message role="status"></div>
        ${feedback?`<section class="lr-box ${feedback.passed?'lr-done':''}"><b>${feedback.passed?'Тест складено':'Спробу завершено'} · ${feedback.score}%</b>
          <p>${feedback.expired?'Час вичерпано. Оцінено збережені відповіді. ':''}Правильних відповідей — ${feedback.correct} із ${feedback.total}.</p>
          ${feedback.notes?.length?`<details><summary>Переглянути відповіді</summary>${feedback.notes.map((v,i)=>`<p>${i+1}. ${h(v.prompt)}<br><b>${v.correct?'✓ Вірно':'Правильна відповідь'} · ${h(v.right)}</b>${v.note?'<br>'+h(v.note):''}</p>`).join('')}</details>`:''}</section>`:''}
        ${c?`<div class="lr-banner"><div><strong>Ваш сертифікат</strong><div>${h(c.number)} · ${date(c.date)}</div></div>${button('Завантажити PDF','pdf',c.id,'lr-gold')}</div>`:
          complete?`<div class="lr-hint">Усі тести складено. ${ready?button('Отримати сертифікат','issue'):'Сертифікат з’явиться тут після налаштування видачі Центром.'}</div>`:
          !tests.length?`<div class="lr-hint">Для вас ще немає опублікованого тесту. Стандартна дата відкриття — ${date(opens)} о 00:00. Кінцевий термін не встановлено.</div>`:
          count===tests.length?`<p>Сертифікат можна отримати з ${date(opens)} після ввімкнення видачі Центром.</p>`:''}
        ${tests.map((q,i)=>`<section class="lr-box lr-grid">
          <div class="lr-line"><strong>${h(q.title)}</strong>${q.passed?pill('✓ Складено',true):c?'':q.open?pill(q.expires?'Спроба триває':'Доступно',true):pill(q.from>now()?'Очікує відкриття':'Термін минув')}</div>
          ${schedule(q)}
          <div class="lr-line"><div><p>Запитань — ${q.count} · ${limit(q)}</p><p>${rule(q)}</p>
          ${q.used?`<p><b>${result(q)}</b></p>`:''}</div>
          ${c||q.passed?'':q.blocked?'<p>Спроби вичерпано. Зверніться до Центру по додаткову спробу.</p>':!q.open?'':button(q.session||saved(q).some(v=>v!=null)?'Продовжити':q.used?'Спробувати ще':'Розпочати тест','start',i,'lr-main')}</div>
          ${q.expires?`<div class="lr-clock" data-until="${q.expires}"></div>`:!q.passed&&!c&&q.open&&(q.minutes||q.until)?'<p>Відлік починається після натискання кнопки. Коли час спливе, система оцінить збережені відповіді. Для складання дайте відповідь на кожне запитання.</p>':''}
          ${history(q)}</section>`).join('')}`;
      if(c&&!hadCertificate){
        hadCertificate=true;
        const banner=root.querySelector('.lr-banner');
        Promise.resolve(window.DPU_PAGE_READY).then(()=>{
          if(banner?.isConnected)window.DPU_EFFECTS?.celebrate(banner);
        });
      }
      const changes=[current.finalDay,...tests.flatMap(q=>[q.from,q.until,q.expires])].filter(ms=>ms>current.now);
      if(!changes.length)return;
      const at=Math.min(...changes);
      const tick=()=>{
        if(!root.isConnected)return clearInterval(ticker);
        root.querySelectorAll('[data-until]').forEach(el=>el.textContent='Залишилось '+clock(+el.dataset.until-now()));
        if(now()>=at&&!busy){clearInterval(ticker);run(reload);}
      };
      ticker=setInterval(tick,500);tick();
    }
    function start(q){
      clearInterval(ticker);
      active=q;
      const answers=saved(q);
      const payload=()=>({app:current.app,quiz:q.quiz,rev:q.rev,used:q.used,session:q.session,answers:[...answers]});
      root.innerHTML=`<div class="lr-line"><strong>${h(q.title)}</strong>${button('Повернутися','back')}</div>
        ${schedule(q)}<p>За київським часом · ${rule(q)} · ${limit(q)}</p>
        <div class="lr-progress"><span></span><progress aria-label="Відповіді на запитання" class="fx-native" max="${q.count}"></progress><span class="fx-track" aria-hidden="true"><i></i></span>${q.expires?'<b class="lr-clock" role="timer"></b>':''}<small data-draft role="status"></small></div>
        <form>${q.questions.map((v,i)=>`<fieldset class="lr-box"><legend>${i+1}. ${h(v.prompt)}</legend>
          ${v.options.map((o,j)=>`<label class="lr-option"><input type="radio" required name="q${i}" value="${j}" ${answers[i]===j?'checked':''}>
            <span>${letters[j]}</span>${h(o)}</label>`).join('')}</fieldset>`).join('')}
        <div data-message role="status"></div>
        <div class="lr-actions"><button type="submit" class="lr-main">Надіслати відповіді</button>${button(q.expires?'Вийти без зупинки часу':'Завершити пізніше','back')}</div></form>`;
      const form=root.querySelector('form'),note=root.querySelector('[data-draft]');
      let pending=false,saving,debounce;
      function count(){
        const n=answers.filter(v=>v!=null).length;
        root.querySelector('progress').value=n;
        root.querySelector('.lr-progress .fx-track').style.setProperty('--done',n/Math.max(q.count,1));
        root.querySelector('.lr-progress span').textContent='Відповіли на '+n+' із '+q.count;
      }
      count();
      async function flush(){
        clearTimeout(debounce);
        if(saving)await saving;
        if(!pending||!root.isConnected||active!==q||now()>=q.expires)return;
        pending=false;
        saving=request({action:'draft',...payload()}).then(()=>{
          if(!pending)note.textContent='Відповіді збережено';
        }).catch(()=>{
          note.textContent='Немає підтвердження збереження. Перевірте з’єднання.';
          pending=true;
          if(active===q&&now()<q.expires)debounce=setTimeout(flush,4500);
        }).finally(()=>{saving=null;});
        await saving;
      }
      savePending=flush;
      form.onchange=e=>{
        answers[+e.target.name.slice(1)]=+e.target.value;count();
        if(q.session){
          pending=true;note.textContent='Зберігаємо…';clearTimeout(debounce);
          debounce=setTimeout(flush,q.expires-now()<5000?0:350);
        }else{
          try{localStorage.setItem(key(q),JSON.stringify(answers));note.textContent='Чернетку збережено в цьому браузері.';}
          catch{note.textContent='Не закривайте сторінку до надсилання.';}
        }
      };
      form.onsubmit=e=>{
        e.preventDefault();e.stopPropagation();
        run(async()=>{
          const data=await request({action:'answer',...payload()});
          try{localStorage.removeItem(key(q));}catch{}
          reset(data);feedback=current.result;intro();
          root.scrollIntoView({block:'start'});
          if(current.ready)await issue();
        });
      };
      if(q.expires){
        const timer=root.querySelector('[role=timer]');
        const tick=()=>{
          if(!root.isConnected||active!==q)return clearInterval(ticker);
          const ms=q.expires-now();
          timer.textContent='Залишилось '+clock(ms);
          timer.classList.toggle('lr-urgent',ms<60000);
          if(ms<=0&&!busy){
            form.inert=true;clearInterval(ticker);
            note.textContent='Час вичерпано. Отримуємо результат…';
            run(async()=>{
              try{await reload(q);}
              catch(e){autoRetry=setTimeout(tick,6000);throw e;}
            });
          }
        };
        ticker=setInterval(tick,250);tick();
      }
      root.scrollIntoView({block:'start'});
    }
    async function issue(){
      root.querySelector('[data-message]').textContent='Формуємо сертифікат…';
      reset(await request({action:'issue',app:current.app}));intro();
    }
    async function reload(expired){
      const {items}=await request({action:'mine'});
      const next=items.find(i=>i.app===current.app);
      if(!next){
        root.closest('[data-course-panel]').innerHTML='<div class="lr-hint">Доступ до програми змінився. Оновіть програми.</div>';return;
      }
      reset(next);
      const q=expired&&next.tests.find(t=>t.quiz===expired.quiz);
      feedback=q?.history[expired.used];
      if(q?.session===expired?.session&&q?.session)return start(q);
      updateMaterials(current);intro();
      if(expired)root.scrollIntoView({block:'start'});
      if(current.ready)await issue();
    }
    async function run(fn){
      if(busy)return;
      busy=root.inert=true;
      try{await fn();}catch(e){message(root,e?.message||'Перевірте з’єднання й оновіть програми.');}finally{busy=root.inert=false;}
    }
    root.onclick=e=>{
      const b=e.target.closest('[data-go]');if(!b)return;
      const {go,value}=b.dataset;
      if(go==='start')run(async()=>{
        const q=current.tests[+value];
        feedback=null;
        reset(await request({action:'start',app:current.app,quiz:q.quiz,rev:q.rev,used:q.used}));
        const fresh=current.tests.find(t=>t.quiz===q.quiz);
        if(fresh?.questions)start(fresh);else intro();
      });
      if(go==='back')run(async()=>{
        const q=active;
        await savePending();
        if(q.session)return reload();
        intro();
      });
      if(go==='pdf')run(async()=>download(await request({action:'pdf',id:value}),'Certificate-'+current.certificate.number.replace(/[^\d-]/g,'')));
      if(go==='refresh')run(reload);
      if(go==='issue')run(issue);
    };
    intro();if(current.ready)run(issue);
  }

  const blankQuestion=()=>({prompt:'',options:['','','',''],key:0,note:''});
  const field=(label,key,v,attrs='')=>`<label>${label}<input name="${key}" value="${h(v)}" ${attrs}></label>`;
  const num=(label,key,v,min,max)=>field(label,key,v,`type="number" min="${min}" max="${max}" required`);
  function editor(q,scope){
    return `<form id="lr-editor" class="lr-box lr-grid">
      <div class="lr-line"><h2>${q.quiz?'Редагування тесту':'Новий тест'}</h2>${button('Закрити','cancel')}</div>
      ${field('Назва тесту','title',q.title,'maxlength="160" required')}
      <div class="lr-cols">
        <label>Кількість спроб<select name="limit">${option('0','Без обмежень',String(q.limit))}${Array.from({length:100},(_,i)=>option(i+1,i+1,q.limit)).join('')}</select></label>
        ${num('Прохідний бал, %','threshold',q.threshold,0,100)}
      </div>
      ${controls(q,scope)}
      <p>За 0% достатньо відповісти на всі запитання. Після редагування попередні результати зберігаються. Розпочаті спроби з таймером завершаться на попередніх умовах.</p>
      <div class="lr-grid" data-questions>${q.questions.map((v,i)=>`<section class="lr-question lr-grid">
        <div class="lr-line"><strong>Запитання ${i+1}</strong>${q.questions.length>1?button('Видалити запитання','remove',i,'lr-link'):''}</div>
        <label>Текст запитання<textarea name="p${i}" required maxlength="1500" rows="2">${h(v.prompt)}</textarea></label>
        <p>Позначте одну правильну відповідь кружечком ліворуч.</p>
        ${v.options.map((o,j)=>`<div class="lr-choice"><label><input type="radio" name="k${i}" value="${j}" ${v.key===j?'checked':''} required aria-label="Правильна відповідь ${letters[j]}">${letters[j]}</label>
          <input aria-label="Варіант ${letters[j]}" name="o${i}-${j}" required maxlength="600" value="${h(o)}">
          ${v.options.length>2?button('×','drop',i+'-'+j,'lr-link'):''}</div>`).join('')}
        ${v.options.length<5?`<div>${button('＋ Варіант відповіді','option',i)}</div>`:''}
        ${field('Пояснення після успішного складання (за бажанням)','n'+i,v.note,'maxlength="700"')}
      </section>`).join('')}</div>
      <div>${button('＋ Запитання','add')}</div>
      <div class="lr-actions"><button type="submit" value="published" class="lr-main">${q.state==='published'?'Зберегти зміни':'Опублікувати тест'}</button>
      <button type="submit" value="draft">${q.state==='published'?'Зняти з публікації':'Зберегти чернетку'}</button></div>
      <div data-message role="status"></div></form>`;
  }
  function capture(form,q){
    const f=new FormData(form),get=k=>f.get(k);
    return {...q,title:get('title'),threshold:get('threshold')===''?'':+get('threshold'),limit:+get('limit'),
      audience:get('audience'),opens:get('opens')||'',closes:get('closes')||'',minutes:+get('minutes')||0,
      questions:q.questions.map((v,i)=>({prompt:get('p'+i),options:v.options.map((_,j)=>get('o'+i+'-'+j)),key:+get('k'+i),note:get('n'+i)}))};
  }
  function controls(q,scope){
    const opt=(name,label,key,title,value,attrs)=>`<div class="lr-grid"><label class="lr-check"><input type="checkbox" name="${name}" ${value?'checked':''} data-controls="${key}">${label}</label>
      <label ${value?'':'hidden'}>${title}<input name="${key}" value="${h(value||(key==='minutes'?30:''))}" ${attrs} required ${value?'':'disabled'}></label></div>`;
    const time='type="datetime-local" min="2000-01-01T00:00" max="2099-12-31T23:59"';
    return `<section class="lr-question lr-grid"><h3>Доступ і час</h3>
      <label>Кому доступний тест<select name="audience">${option('all','Усьому набору за графіком',q.audience||'all')}${option('assigned','Лише призначеним слухачам',q.audience)}</select></label>
      <p>За графіком тест відкриється ${date(scope.to)} о 00:00 за Києвом. Призначити окремим слухачам можна після публікації у вкладці «Доступ і результати».</p>
      <div class="lr-cols lr-schedule">
      ${opt('manualStart','Змінити час відкриття','opens','Відкриття за Києвом',q.opens,time)}
      ${opt('withEnd','Встановити кінцевий термін','closes','Закриття за Києвом',q.closes,time)}
      ${opt('timed','Обмежити час на спробу','minutes','Тривалість у хвилинах',q.minutes,'type="number" min="1" max="1440"')}
      </div><p>Без позначок тест не закривається й таймера немає. Відлік починається при старті спроби. Якщо є обидва обмеження, спроба закінчується за першим із них.</p></section>`;
  }
  const localDate=s=>date(s.split('T')[0])+' о '+s.split('T')[1];
  function testList(d,scope){
    if(!scope)return '<div class="lr-hint">У розділі «Програми» вкажіть дати навчання. Тоді зможете додати тест для цього набору.</div>';
    return `<div class="lr-banner"><div><strong>Підсумкове тестування</strong>
      <div>Стандартне відкриття ${date(scope.to)} о 00:00 за Києвом. Тест з’явиться під матеріалами у «Моїх програмах».</div></div>${button('＋ Створити тест','new','','lr-gold')}</div>
      ${d.unassigned.length?`<div class="lr-hint">Зараховано без прив’язки до набору — ${d.unassigned.length}. ${button('Вибрати слухачів','tab','results')}</div>`:''}
      ${d.tests.map((t,i)=>`<section class="lr-box lr-line"><div>${t.state==='published'?pill('Опубліковано',true):pill('Чернетка')}
        <h3>${h(t.title)}</h3><p>Запитань — ${t.questions.length} · ${rule(t)} · ${t.limit?'Спроб — '+t.limit:'Необмежено спроб'}</p>
        <p>${t.audience==='assigned'?'Лише за призначенням':'З '+(t.opens?localDate(t.opens):date(scope.to)+' о 00:00')+(t.closes?' до '+localDate(t.closes):' · Без кінцевого терміну')} · ${duration(t)}</p></div>
        <div class="lr-actions">${button('Редагувати','edit',i)}${button('Копія','copy',i)}${t.state==='published'?button('Доступ','tab','results'):''}</div></section>`).join('')||
        '<div class="lr-box"><h3>У цьому наборі ще немає тестів</h3><p>Додайте запитання й позначте правильні відповіді. Чернетки побачать лише адміністратори.</p></div>'}
      <p>Для сертифіката потрібен хоча б один тест. Слухач має скласти всі доступні йому опубліковані тести. ${d.template?.active?'Автовидачу ввімкнено. Наступний номер — '+h(d.next):'Автовидачу вимкнено. Додайте бланк і перевірте нумерацію у вкладці «Шаблон».'}</p>`;
  }
  function results(d,scope){
    if(!scope)return '<div class="lr-hint">Спочатку вкажіть дати навчання в розділі «Програми».</div>';
    return `<div class="lr-line"><h3>Зараховано — ${d.students.length} · Сертифікатів — ${d.registry.length}</h3>${button('Оновити','reload')}</div>
      <p>Особистий доступ відкриває тест відразу й без кінцевого терміну. Таймер і ліміт спроб залишаються. Для решти групи діє звичайний графік.</p>
      <label>Знайти слухача<input type="search" data-find placeholder="ПІБ або номер заявки"></label>
      ${d.unassigned.length?`<aside class="lr-hint lr-grid"><strong>Зараховані без набору</strong>
        <p>Перевірте дати перед прив’язкою. Це надасть слухачеві доступ до тем і тестів обраного набору.</p>
        ${d.unassigned.map((p,i)=>`<div class="lr-line" data-person="${h(p.name+' '+p.app)}">${h(p.name)} · № ${h(p.app)}${button('Додати до набору','bind',i)}</div>`).join('')}</aside>`:''}
      ${d.students.map((p,i)=>`<section class="lr-box lr-grid" data-person="${h(p.name+' '+p.app)}"><div class="lr-line"><strong>${h(p.name)} · № ${h(p.app)}</strong>${p.number?pill(p.number,true):''}</div>
        ${p.tests.map((s,j)=>{
          const q=d.tests[j],draft=q.state!=='published',access=s.personal?(q.audience==='assigned'?'Скасувати призначення':'Повернути графік'):q.audience==='assigned'?'Призначити тест':'Відкрити зараз';
          const label=draft?'Чернетка':s.passed?'✓ Складено':s.session?'До '+moment(s.expires):s.personal?'Особистий доступ':!s.visible?'Не призначено':s.open?'За графіком':s.until&&s.until<=Date.now()?'Термін минув':'З '+moment(s.from);
          return `<div class="lr-line lr-row"><div><b>${h(q.title)}</b> ${pill(label,s.passed||s.personal)}
          <p>${result(s)} · ${limit(s)}</p>${history(s)}</div>
          ${draft||s.passed||p.number||s.session?'':`<div class="lr-actions">${s.blocked?button('＋ Дати спробу','extra',i+'-'+j):''}${button(access,'access',i+'-'+j)}</div>`}</div>`;
        }).join('')||'<p>Тест ще не створено.</p>'}</section>`).join('')||'<p>У цьому наборі ще немає зарахованих слухачів.</p>'}`;
  }
  function topicEditor(root,data,scope,send,refresh,dirty,use){
    if(!scope){root.innerHTML='<div class="lr-hint">Спочатку додайте дати навчання до програми.</div>';return;}
    let topics=structuredClone(data.topics),drag;
    const move=(arr,i,k)=>arr.splice(k,0,arr.splice(i,1)[0]);
    const arrows=(i,n,cmd,tag)=>`${i?button('↑ Вище',cmd+'up',tag):''}${i<n-1?button('↓ Нижче',cmd+'down',tag):''}${button('Прибрати',cmd+'del',tag,'lr-link')}`;
    function draw(focus){
      root.innerHTML=`<form class="lr-grid"><div class="lr-banner"><div><strong>Теми програми</strong>
        <div>Перетягуйте теми за позначку ⠿ або використовуйте стрілки. Підсумковий тест завжди буде в кінці.</div></div>${button('＋ Додати тему','addTopic','','lr-gold')}</div>
        ${topics.map((t,i)=>`<section class="lr-box lr-grid" data-topic="${i}">
          <div class="lr-line"><strong draggable="true" class="lr-drag">⠿　Тема ${i+1}</strong><div class="lr-actions">${arrows(i,topics.length,'topic',i)}</div></div>
          ${field('Назва теми','topic'+i,t.title,'maxlength="180" required')}
          <label>Опис, конспект або завдання<textarea name="body${i}" maxlength="8000" rows="4">${h(t.body)}</textarea></label>
          ${t.links.map((m,j)=>{
            const tag=i+'-'+j;
            return `<div class="lr-question lr-grid">
              <div class="lr-cols"><label>Матеріал<select name="kind${tag}">${option('link','Файл або посилання',m.kind)}${option('video','Відео',m.kind)}</select></label>
              ${field('Назва','caption'+tag,m.title,'required maxlength="180"')}</div>
              ${field('Посилання','url'+tag,m.url,'type="url" required placeholder="https://" maxlength="2000"')}
              <div class="lr-line">${topics.length>1?`<label>Перенести до теми<select data-move="${tag}">${topics.map((v,k)=>option(k,(k+1)+'. '+(v.title||'Тема'),i)).join('')}</select></label>`:''}
              <div class="lr-actions">${arrows(j,t.links.length,'link',tag)}</div></div></div>`;
          }).join('')}
          <div>${button('＋ Матеріал','addLink',i)}</div></section>`).join('')||'<p>Додайте першу тему з текстом, відео або посиланням. Спільні матеріали всіх наборів редагуються в розділі «Програми».</p>'}
        <div class="lr-hint">Підсумкове тестування · Опубліковано тестів — ${data.tests.filter(t=>t.state==='published').length}</div>
        <div class="lr-actions"><button type="submit" class="lr-main">Зберегти теми</button>${topics.length?button('＋ Додати тему','addTopic'):''}</div>
        <div data-message role="status"></div></form>`;
      const form=root.querySelector('form');
      if(focus)form.elements.namedItem(focus)?.focus();
      function captureTopics(){
        const f=new FormData(form);
        topics=topics.map((t,i)=>({title:f.get('topic'+i),body:f.get('body'+i),links:t.links.map((m,j)=>{
          const tag=i+'-'+j;return {kind:f.get('kind'+tag),title:f.get('caption'+tag),url:f.get('url'+tag)};
        })}));
      }
      form.oninput=dirty;
      form.ondragstart=e=>{
        if(!e.target.matches('.lr-drag'))return;
        drag=+e.target.closest('[data-topic]').dataset.topic;
        e.dataTransfer.setData('text/plain',String(drag));e.dataTransfer.effectAllowed='move';
      };
      form.ondragend=()=>{drag=null;};
      form.ondragover=e=>{if(drag!=null&&e.target.closest('[data-topic]'))e.preventDefault();};
      form.ondrop=e=>{
        const target=e.target.closest('[data-topic]');
        if(drag==null||!target)return;
        e.preventDefault();captureTopics();move(topics,drag,+target.dataset.topic);drag=null;dirty();draw();
      };
      form.onchange=e=>{
        if(!e.target.dataset.move)return;
        const [i,j]=e.target.dataset.move.split('-').map(Number);
        captureTopics();topics[+e.target.value].links.push(topics[i].links.splice(j,1)[0]);dirty();draw();
      };
      form.onclick=e=>{
        const b=e.target.closest('[data-go]');if(!b)return;
        e.stopPropagation();captureTopics();
        const {go,value}=b.dataset,[i,j]=value.split('-').map(Number);
        let next;
        if(go==='addTopic'){next='topic'+topics.length;topics.push({title:'',body:'',links:[]});}
        else if(go==='addLink'){next='caption'+i+'-'+topics[i].links.length;topics[i].links.push({kind:'link',title:'',url:''});}
        else{
          const [items,k]=go.startsWith('topic')?[topics,i]:[topics[i].links,j];
          if(go.endsWith('del')){
            if(!confirm('Прибрати цей блок? Зміни набудуть чинності після збереження.'))return;
            items.splice(k,1);
          }else move(items,k,k+(go.endsWith('up')?-1:1));
        }
        dirty();draw(next);
      };
      form.onsubmit=e=>{
        e.preventDefault();captureTopics();
        use(async()=>{await send({action:'topics',topics,rev:data.topicRev});await refresh('Теми збережено. Слухачі побачать їх у «Моїх програмах».');});
      };
    }
    draw();
  }
  function registry(d){
    return `<div class="lr-line"><h3>Видано — ${d.registry.length}</h3>${button('Оновити','reload')}</div>
      ${d.registry.slice().reverse().map(c=>`<div class="lr-box lr-line"><div><strong>${h(c.name)}</strong><p>${h(c.number)} · ${date(c.date)}</p>
      <p>Тести складено ${date(c.passed)}</p></div>${button('Завантажити PDF','adminPdf',c.id)}</div>`).join('')||
      '<p>Тут з’являться сертифікати цього набору після успішного тестування.</p>'}`;
  }
  async function admin(root,courses,id,select,request){
    root.className='lr lr-grid';
    const $=s=>root.querySelector(s);
    if(!courses.length){root.innerHTML='<p>Спочатку додайте навчальну програму.</p>';return;}
    let course=courses.find(c=>c.id===id)||courses.find(c=>c.intake)||courses[0];
    let scope=course.intake,tab='tests',data,edit,busy=false;
    const tabs={topics:'Теми',tests:'Тести',results:'Доступ і результати',template:'Шаблон',registry:'Реєстр сертифікатів'};
    const send=async body=>{
      const res=await request({...body,course:course.id,intake:scope?.id});
      if(!root.isConnected)throw Error();
      return res;
    };
    const scopes=()=>course.intake?[course.intake,...(course.intake.previousIntakes||[]).slice().reverse()]:[];
    const leave=()=>root.dataset.dirty!=='yes'||confirm('Вийти без збереження змін?');
    const dirty=()=>{root.dataset.dirty='yes';};
    async function use(fn){
      if(busy)return;
      busy=root.inert=true;
      try{await fn();}
      catch(e){
        if(!$('[data-message]'))root.insertAdjacentHTML('afterbegin','<div data-message role="alert"></div>');
        message(root,e);
      }finally{busy=root.inert=false;}
    }
    async function refresh(notice){
      const fresh=await send({action:'dashboard'});
      if(!root.isConnected)return;
      data=fresh;edit=null;delete root.dataset.dirty;
      root.innerHTML=`<div class="lr-cols lr-picker">
        <label>Навчальна програма<select id="lr-course">${courses.map(c=>option(c.id,c.title,course.id)).join('')}</select></label>
        <label>Набір<select id="lr-scope">${scopes().map((s,i)=>option(s.id,date(s.from)+' — '+date(s.to)+(i?'':' · поточний'),scope.id)).join('')||'<option>Дати не встановлено</option>'}</select></label>
        </div><div class="lr-tabs">${Object.entries(tabs).map(([k,v])=>button(v,'tab',k,k===tab?'lr-selected':'')).join('')}</div>
        <div id="lr-content" class="lr-grid"></div>`;
      $('#lr-course').onchange=e=>{
        if(!leave()){e.target.value=course.id;return;}
        course=courses.find(c=>c.id===e.target.value);select(course.id);scope=course.intake;load();
      };
      $('#lr-scope').onchange=e=>{
        if(!leave()){e.target.value=scope.id;return;}
        scope=scopes().find(s=>s.id===e.target.value);load();
      };
      const content=$('#lr-content');
      if(tab==='topics'){
        topicEditor(content,data,scope,send,refresh,dirty,use);
      }else if(tab==='template'){
        content.innerHTML='<p>Завантажуємо бланк…</p>';
        const jpg=data.template?(await send({action:'background'})).jpg:'';
        templateEditor(content,data,scope,jpg,send,refresh,dirty,use);
      }else{
        content.innerHTML='<div data-message role="status"></div>'+({tests:testList,results,registry})[tab](data,scope);
      }
      const search=$('[data-find]');
      if(search)search.oninput=()=>{
        const term=search.value.trim().toLowerCase();
        for(const row of root.querySelectorAll('[data-person]'))row.hidden=!row.dataset.person.toLowerCase().includes(term);
      };
      if(notice)message(root,notice,true);
    }
    function load(){
      root.innerHTML='<p>Завантажуємо дані…</p>';
      use(()=>refresh());
    }
    function showEditor(){
      const content=$('#lr-content');
      content.innerHTML=editor(edit,scope);
      const form=$('#lr-editor');
      form.oninput=dirty;
      form.onchange=e=>{
        const name=e.target.dataset.controls;
        if(!name)return;
        const input=form.elements.namedItem(name);
        input.closest('label').hidden=input.disabled=!e.target.checked;
      };
      form.onsubmit=e=>{
        e.preventDefault();
        const state=e.submitter?.value||edit.state;
        if(state==='draft'&&edit.state==='published'&&!confirm('Цей тест більше не буде обов’язковим для набору. Зняти з публікації?'))return;
        use(async()=>{
          const q=capture(form,edit);
          await send({action:'quiz',...q,rev:q.id,state});
          delete root.dataset.dirty;
          await refresh(state==='published'?'Тест опубліковано.':'Чернетку збережено.');
        });
      };
    }
    root.onclick=e=>{
      const b=e.target.closest('[data-go]');if(!b||busy)return;
      const {go,value}=b.dataset;
      const [i,j]=value.split('-').map(Number);
      if(go==='tab'||go==='cancel'||go==='reload'){
        if(!leave())return;
        if(go==='tab')tab=value;
        load();return;
      }
      if(go==='bind'){
        const p=data.unassigned[i];
        if(!confirm('Надати доступ до набору '+date(scope.from)+' — '+date(scope.to)+'?\n'+p.name+' · № '+p.app+'\nПеревірте групу перед збереженням.'))return;
        return use(async()=>{
          await send({action:'bind',app:p.app,binding:p.binding});
          await refresh('Слухача додано до набору.');
        });
      }
      if(go==='access'){
        const p=data.students[i],q=data.tests[j],s=p.tests[j],enabled=!s.personal;
        if(!confirm((enabled?'Відкрити тест зараз без кінцевого терміну? Таймер і кількість спроб зберігаються.':'Скасувати персональний доступ і повернути загальні умови?')+'\n'+p.name+' · '+q.title))return;
        return use(async()=>{
          await send({action:'access',app:p.app,quiz:q.quiz,rev:q.id,accessRev:s.accessRev,enabled});
          await refresh(enabled?'Тест відкрито для слухача.':'Відновлено загальні умови.');
        });
      }
      if(go==='extra')return use(async()=>{
        const p=data.students[i],q=data.tests[j];
        await send({action:'extra',app:p.app,quiz:q.quiz,rev:q.id,extra:p.tests[j].extra});await refresh('Додаткову спробу надано.');
      });
      if(go==='adminPdf')return use(async()=>download(await send({action:'adminPdf',id:value}),'Certificate-'+value));
      if(['new','edit','copy'].includes(go)){
        edit=go==='new'?{title:'Підсумковий тест',limit:3,threshold:0,state:'draft',questions:[blankQuestion()]}:structuredClone(data.tests[i]);
        if(go==='copy'){edit.quiz=edit.id='';edit.title+=' (копія)';edit.state='draft';}
        showEditor();return;
      }
      if(!edit)return;
      edit=capture($('#lr-editor'),edit);
      const list=edit.questions,v=list[i];
      if(go==='add')list.push(blankQuestion());
      if(go==='remove')list.splice(i,1);
      if(go==='option')v.options.push('');
      if(go==='drop'){v.options.splice(j,1);if(v.key===j)v.key=0;else if(v.key>j)v.key--;}
      dirty();showEditor();
      if(go==='add')$('[name="p'+(list.length-1)+'"]').focus();
      if(go==='option')$('[name="o'+i+'-'+(v.options.length-1)+'"]').focus();
    };
    load();
  }

  async function compress(file){
    if(!file||!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>16000000)throw Error('Виберіть PNG, JPG або WebP до 16 МБ.');
    const img=await createImageBitmap(file);
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    try{
      for(const edge of [3000,2400,1800,1400]){
        const scale=Math.min(1,edge/Math.max(img.width,img.height));
        canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);
        ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(img,0,0,canvas.width,canvas.height);
        const jpg=canvas.toDataURL('image/jpeg',.91).split(',')[1];
        if(jpg.length<=1584000)return jpg;
      }
      throw Error('Спробуйте зменшити роздільність зображення.');
    }finally{img.close();}
  }
  function templateEditor(root,d,scope,original,send,refresh,dirty,use){
    const names={name:'ПІБ',number:'Номер',date:'Дата'};
    const certificateDate=window.DPUCertificateDate;
    const base=(x,y,size)=>({x,y,size,color:'#102b55'});
    const t=structuredClone(d.template||{fields:{name:base(50,48,26),number:base(30,86,14),date:base(72,86,14)},
      prefix:'ПК 44550814',first:1,suffix:'-{рік}',basis:'pass',active:false});
    const $=s=>root.querySelector(s);
    let jpg='',image,selected='name';
    root.innerHTML=`<form id="lr-template" class="lr-grid">
      <div class="lr-hint">Один бланк для всіх наборів цієї програми. Зміни застосовуються лише до майбутніх сертифікатів. Раніше видані документи залишаться в реєстрі.</div>
      <div class="lr-box lr-grid">
        <label>Бланк без ПІБ, номера та дати · PNG, JPG або WebP<input type="file" accept="image/png,image/jpeg,image/webp"></label>
        <div class="lr-canvas"><canvas aria-label="Розміщення тексту на бланку" width="960" height="680"></canvas></div>
        <p>Виберіть поле й натисніть на бланк у місці, де має бути центр напису. Для вирівнювання посередині вкажіть 50% по горизонталі.</p>
        <div class="lr-fields"><label>Поле<select name="part">${Object.entries(names).map(([k,v])=>option(k,v,selected)).join('')}</select></label>
          ${num('По горизонталі, %','x',50,1,99)}${num('По вертикалі, %','y',48,1,99)}${num('Розмір, пт','size',26,6,60)}
          ${field('Колір','color','#102b55','type="color"')}</div>
        <div>${button('По центру','center')}</div>
      </div>
      <div class="lr-box lr-grid">
        <h3>Нумерація та дата</h3>
        <div class="lr-cols">${field('Серія перед знаком /','prefix',t.prefix,'maxlength="60"')}
          ${num('Початковий номер','first',t.first,1,99999999)}
          ${field('Закінчення номера','suffix',t.suffix,'maxlength="30"')}
          <div><p>Приклад номера</p><strong data-sample></strong></div>
          <label>Дата на сертифікаті<select name="basis">${option('pass','День складання всіх тестів',t.basis)}${option('end','Останній день навчання',t.basis)}</select></label>
          <label>Формат дати<select name="dateFormat">${certificateDate.formats.map(style=>
            option(style,certificateDate.format('2026-12-20',style),t.dateFormat??'numeric')).join('')}</select></label>
        </div>
        <p>Позначка {рік} додає дві останні цифри року. Для однакової серії та закінчення нумерація спільна. Перевірте перший вільний номер у вашому реєстрі ДПУ.</p>
        <strong data-date-sample aria-live="polite"></strong>
        <label class="lr-check"><input type="checkbox" name="active" ${t.active?'checked':''}> Автоматично видавати PDF після складання всіх опублікованих тестів</label>
        <div class="lr-actions"><button class="lr-main" type="submit" value="template">Зберегти шаблон</button><button type="submit" value="preview">Завантажити зразок PDF</button></div>
        <div data-message role="status"></div>
      </div></form>`;
    const form=$('form'),f=form.elements,canvas=$('canvas'),ctx=canvas.getContext('2d');
    function controls(){
      for(const [k,v] of Object.entries(t.fields[selected]))f[k].value=v;
    }
    function draw(){
      const today=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Kyiv'});
      const when=f.basis.value==='end'&&scope?scope.to:today;
      const prefix=f.prefix.value.trim(),suffix=f.suffix.value.trim();
      const number=prefix===d.template?.prefix&&suffix===d.template?.suffix&&+f.first.value===d.template?.first&&when.slice(0,4)===today.slice(0,4)?
        d.next:(prefix?prefix+'/':'')+f.first.value.padStart(6,'0')+suffix.replaceAll('{рік}',when.slice(2,4));
      const printedDate=certificateDate.format(when,f.dateFormat.value);
      $('[data-sample]').textContent=number;
      $('[data-date-sample]').textContent='Дата на зразку — '+printedDate;
      const values={name:'Прізвище Ім’я По батькові',number,date:printedDate};
      canvas.width=image?.naturalWidth||1200;canvas.height=image?.naturalHeight||850;
      const w=canvas.width,y=canvas.height;
      if(image)ctx.drawImage(image,0,0);
      else{
        ctx.fillStyle='#ffffff';ctx.fillRect(0,0,w,y);ctx.strokeStyle='#d5ad58';ctx.lineWidth=3;ctx.strokeRect(28,28,w-56,y-56);
        ctx.fillStyle='#56708e';ctx.font='32px Arial';ctx.textAlign='center';ctx.fillText('Додайте зображення бланка',w/2,y*.22);
      }
      for(const [key,part] of Object.entries(t.fields)){
        const cx=w*part.x/100,cy=y*part.y/100;
        ctx.font=`${part.size*Math.max(w,y)/841.89}px "DejaVu Sans", Arial`;
        ctx.fillStyle=part.color;ctx.textAlign='center';ctx.textBaseline='middle';
        ctx.fillText(values[key],cx,cy,Math.min(cx,w-cx)*1.94);
        if(key===selected){
          ctx.strokeStyle='#207bce';ctx.lineWidth=w/680;ctx.setLineDash([w/220,w/240]);
          ctx.beginPath();ctx.moveTo(cx,0);ctx.lineTo(cx,y);ctx.stroke();
        }
      }
    }
    async function display(src){
      const im=new Image();
      im.src='data:image/jpeg;base64,'+src;await im.decode();
      image=im;draw();
    }
    controls();draw();
    if(original)display(original).catch(()=>message(root,'Не вдалося показати бланк.'));
    $('input[type=file]').onchange=e=>{
      const file=e.target.files[0];if(!file)return;
      use(async()=>{
        const next=await compress(file);await display(next);jpg=next;dirty();
        $('[data-message]').textContent='';
      });
    };
    f.part.onchange=()=>{selected=f.part.value;controls();draw();};
    form.oninput=e=>{
      const k=e.target.name;
      if(!k||k==='part')return;
      dirty();
      if(['x','y','size','color'].includes(k)&&e.target.validity.valid)t.fields[selected][k]=k==='color'?e.target.value:+e.target.value;
      draw();
    };
    canvas.onclick=e=>{
      const rect=canvas.getBoundingClientRect(),pct=n=>Math.max(1,Math.min(99,Math.round(100*n)));
      Object.assign(t.fields[selected],{x:pct((e.clientX-rect.left)/rect.width),y:pct((e.clientY-rect.top)/rect.height)});
      controls();draw();dirty();
    };
    $('[data-go=center]').onclick=()=>{t.fields[selected].x=50;controls();draw();dirty();};
    form.onsubmit=e=>{
      e.preventDefault();
      const action=e.submitter?.value||'preview';
      if(action==='template'&&f.active.checked&&!confirm('Перевірили бланк і вільний номер? Видача діятиме для всіх наборів цієї програми після складання опублікованих тестів.'))return;
      use(async()=>{
        const response=await send({action,fields:t.fields,rev:t.id||'',prefix:f.prefix.value,first:+f.first.value,
          suffix:f.suffix.value,basis:f.basis.value,dateFormat:f.dateFormat.value,active:f.active.checked,jpg});
        if(action==='preview')return download(response,'Certificate-preview');
        await refresh('Шаблон збережено. '+(f.active.checked?'Автовидачу ввімкнено.':'Автовидачу вимкнено.'));
      });
    };
  }
  window.DPULearn={learner,admin};
})();
