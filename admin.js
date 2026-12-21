(async()=>{
  'use strict';
  const $=s=>document.querySelector(s), {escape:h,money,date,applyTheme,bill,external}=window.DPU_UI;
  const gate=$('#gate'), desk=$('#desk'), dialog=$('#editor'), login=$('#login'), msg=$('#loginMessage'), panel=$('#panel'), view=$('#view');
  const labels={apps:'Заявки',contracts:'Договори',people:'Слухачі',courses:'Програми',learning:'Тести й сертифікати',posts:'Оголошення',page:'Редактор сайту',brand:'Оформлення',roles:'Адміністратори'};
  let quizCourse='';
  const paths={
    learning:'M4 3h16v12H4z M8 9l3 3 5-6 M9 15v7l3-2 3 2v-7',
    contracts:'M5 2h10l4 4v16H5zM14 2v6h5M8 12h8M8 16h5',
    apps:'M6 4H4v17h16V4h-3M9 2h6v5H9zM8 12h8M8 16h5',
    people:'M16 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M9 3a4 4 0 1 0 0 8 4 4 0 1 0 0-8M16 4a4 4 0 0 1 0 7m2 4a5 5 0 0 1 4 5',
    courses:'M2 4q5-2 10 1 5-3 10-1v15q-5-2-10 1-5-3-10-1zM12 5v15',
    posts:'M3 9h5l12-6v17L8 15H3zM8 9v6M5 15l2 6h4l-2-6',
    page:'M3 4h18v16H3zM3 9h18M9 9v11',
    brand:'M12 2a10 10 0 1 0 0 20c4 0-1-6 4-6 9 0 8-14-4-14zM7 10h1M10 6h1m4 1h1m1 4h1',
    roles:'M12 2 3 6v5q0 7 9 11 9-4 9-11V6zM8 12l3 3 5-6'
  };
  const icon=k=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.7" aria-hidden="true"><path d="${paths[k]}"/></svg>`;
  const cfg=await window.DPU_CONFIG_READY;
  if(!cfg?.firebase?.apiKey||!window.firebase){msg.textContent='Вхід тимчасово недоступний. Оновіть сторінку пізніше.';return;}
  if(!firebase.apps.length)firebase.initializeApp(cfg.firebase);
  const auth=firebase.auth();
  auth.languageCode='uk';
  let user=null,data=null,epoch=0,creating=false,section='apps',busy=false,query='',filter='',pay='',courseFilter='',page=0,logo='',processing=false;
  const field=(name,label,value='',max=160,attrs='')=>`<label>${label}<input name="${name}" maxlength="${max}" value="${h(value)}" ${attrs}></label>`;
  const area=(name,label,value='',n=2000,required=false,rows=3)=>`<label>${label}<textarea name="${name}" rows="${rows}" maxlength="${n}" ${required?'required':''}>${h(value)}</textarea></label>`;
  const options=(pairs,v)=>pairs.map(opt=>{const [value,label]=Array.isArray(opt)?opt:[opt,opt];return `<option value="${h(value)}" ${v===value?'selected':''}>${h(label)}</option>`;}).join('');
  const select=(key,title,items,v)=>`<label>${title}<select name="${key}">${options(items,v)}</select></label>`;
  const button=(title,action,id='',style='')=>`<button type="button" class="${style}" data-act="${action}" data-id="${h(id)}">${title}</button>`;
  const save=(title='Зберегти')=>`<div class="actions bottom"><button type="button" data-close>Скасувати</button><button class="primary">${title}</button></div>`;
  function status(s){
    const style=/^(зараховано|сплачено|оплачено|активна|опубліковано|безоплатно)$/i.test(s)?'good':s==='Відхилено'?'bad':s==='На розгляді'?'pending':'';
    return `<span class="tag ${style}">${h(s||'—')}</span>`;
  }
  const short=s=>s?.split('-').reverse().join('.')||'—';
  const paid=a=>/^(оплачено|сплачено)$/i.test(a.payment);
  const isFree=a=>/^(безоплатно|не потребує оплати)$/i.test(a.payment);
  const byId=(arr,id)=>arr.find(a=>a.id===id);
  const courseOf=a=>data.courses.find(c=>a.courseId?c.id===a.courseId:c.title===a.course);
  const ref=r=>r?{id:r.id,version:r.version}:{};
  const signedIn=()=>user&&auth.currentUser?.uid===user.uid;
  function notice(s,error=false){
    const el=dialog.open?$('#feedback'):data?$('#notice'):msg;
    el.textContent=s;el.classList.toggle('error',error);
  }
  function wipe(){
    data=null;logo='';dialog.close();panel.replaceChildren();view.replaceChildren();
    $('#who').textContent='';$('#menu').replaceChildren();$('#notice').textContent='';
    desk.hidden=true;gate.hidden=false;
  }
  function track(flag){
    busy=flag;desk.inert=flag;panel.inert=flag;$('#retry').disabled=flag;
    desk.setAttribute('aria-busy',String(flag));
  }
  function limit(p,ms=18000){
    let timer;
    const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Час очікування вичерпано. Оновіть дані.')),ms);});
    return Promise.race([p,timeout]).finally(()=>clearTimeout(timer));
  }
  function authError(e){
    return ({'auth/email-already-in-use':'Ця адреса вже зареєстрована. Увійдіть або відновіть пароль.',
      'auth/too-many-requests':'Забагато спроб. Спробуйте пізніше.','auth/invalid-email':'Перевірте електронну адресу.',
      'auth/weak-password':'Введіть надійніший пароль.','auth/network-request-failed':'Немає зв’язку з Firebase. Перевірте інтернет.'})[e.code]||'Не вдалося увійти. Перевірте пошту, пароль та з’єднання.';
  }
  function mode(create){
    creating=create;login.elements.password.autocomplete=create?'new-password':'current-password';
    login.elements.password.minLength=create?8:1;
    $('#enter').innerHTML=(create?'Створити акаунт':'Увійти')+' <span>→</span>';
    $('#create').textContent=create?'Вже є акаунт':'Перший вхід';
    $('#hint').textContent=create?'Якщо вам надали доступ і ви ще не маєте акаунта, створіть його з паролем від 8 символів. Після входу підтвердьте адресу.':'Використовуйте пошту, якій власник надав доступ.';
    msg.textContent='';
  }
  $('#create').onclick=()=>mode(!creating);
  login.onsubmit=async e=>{
    e.preventDefault();if(login.inert)return;
    login.inert=true;msg.textContent=creating?'Створюємо акаунт…':'Виконуємо вхід…';
    try{
      const method=creating?'createUserWithEmailAndPassword':'signInWithEmailAndPassword';
      const result=await limit(auth[method](login.elements.email.value.trim(),login.elements.password.value));
      if(!user&&auth.currentUser?.uid===result.user.uid)session(result.user);
    }catch(err){if(!user)notice(authError(err),true);}
    finally{login.inert=false;}
  };
  $('#reset').onclick=async()=>{
    if(!login.elements.email.reportValidity())return;
    login.inert=true;
    try{await limit(auth.sendPasswordResetEmail(login.elements.email.value.trim()));notice('Якщо акаунт існує, перевірте пошту та папку «Спам».');}
    catch(e){notice(authError(e),true);}finally{login.inert=false;}
  };
  $('#verify').onclick=async e=>{
    const btn=e.currentTarget;btn.disabled=true;
    try{await limit(user.sendEmailVerification());notice('Відкрийте посилання в листі та натисніть «Перевірити доступ».');}
    catch{notice('Не вдалося надіслати лист. Спробуйте пізніше.',true);}finally{btn.disabled=false;}
  };
  $('#retry').onclick=async()=>{
    const u=user;
    try{await limit(u.reload());if(u===user&&signedIn())session(auth.currentUser);}
    catch{notice('Спробуйте повторно увійти до акаунта.',true);}
  };
  document.querySelectorAll('[data-logout]').forEach(b=>b.onclick=async()=>{
    try{await auth.signOut();}catch{notice('Вихід не вдався. Повторіть спробу.',true);}
  });
  function session(u){
    if((u?.uid||'')!==(auth.currentUser?.uid||''))return;
    epoch++;user=u;wipe();track(false);mode(false);resetFilters();section=window.location?.hash==='#learning'?'learning':'apps';
    login.hidden=!!u;$('#signed').hidden=!u;$('#identity').textContent=u?.email||'';
    $('#enter').disabled=false;login.elements.password.value='';
    if(!u)return;
    $('#hint').textContent='Керування доступне лише з підтвердженою поштою.';
    $('#verify').hidden=u.emailVerified;
    if(!u.emailVerified){notice('Підтвердьте адресу пошти для входу.');return;}
    return sync(null,true);
  }
  async function request(body,force,seq,url="/api/admin"){
    const token=await limit(user.getIdToken(force),12000);
    if(!signedIn()||seq!==epoch)throw Error();
    const response=await fetch(url,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:body?JSON.stringify(body):undefined,cache:'no-store',signal:AbortSignal.timeout(33000)});
    const r=await response.json();
    if(!response.ok)throw Object.assign(Error(r.error),{status:response.status});
    return r;
  }
  async function sync(update=null,force=false){
    if(busy||!signedIn())return;
    const seq=epoch;let saved=false;
    track(true);notice(update?'Зберігаємо зміни…':'Завантажуємо дані…');
    try{
      if(update){
        await request(update,false,seq);if(seq!==epoch||!signedIn())return;
        saved=true;dialog.close();panel.replaceChildren();
      }
      const next=await request(null,force,seq);
      if(seq!==epoch||!signedIn())return;
      data=next;gate.hidden=true;desk.hidden=false;
      applyTheme(data.brand);
      render();
      notice(saved?(update.action==='course'&&!data.synced?'Збережено. Google Форма оновиться приблизно за хвилину.':'Зміни збережено в Google Таблиці.'):'');
    }catch(e){
      if(seq!==epoch)return;
      if([401,403].includes(e.status)||saved)wipe();
      notice(saved?'Зміни збережено. Оновіть дані, щоб побачити результат.':e.status?e.message:'Не вдалося отримати відповідь. Оновіть дані перед повторною спробою.',true);
    }finally{if(seq===epoch)track(false);}
  }
  const unsaved=()=>!!$('#studioRoot[data-dirty=yes],#learnRoot[data-dirty=yes]');
  const canLeave=()=>!unsaved()||confirm('Залишити редактор без збереження змін?');
  window.addEventListener('beforeunload',e=>{if(unsaved()){e.preventDefault();e.returnValue='';}});
  $('#reload').onclick=()=>{if(canLeave())sync();};
  dialog.oncancel=e=>{if(busy)e.preventDefault();};
  function resetFilters(){query=filter=pay=courseFilter='';page=0;}
  function render(){
    const owner=data.role==='owner';
    if(!owner&&section==='roles')section='apps';
    $('#who').textContent=data.email;$('#role').textContent=owner?'Власник':'Адміністратор';
    $('#menu').innerHTML=Object.keys(labels).filter(k=>owner||k!=='roles').map(k=>`<button data-section="${k}" ${section===k?'aria-current="page"':''}>${icon(k)}${labels[k]}</button>`).join('');
    $('#title').textContent=labels[section];
    $('#tools').innerHTML=section==='courses'?button('＋ Додати програму','course','','primary'):section==='posts'?button('＋ Створити оголошення','post','','primary'):'';
    if(section==='learning'){
      view.innerHTML='<div id="learnRoot"></div>';
      const seq=epoch;
      return window.DPULearn.admin($('#learnRoot'),data.courses,quizCourse,id=>{quizCourse=id;},body=>request(body,false,seq,'/api/learning'));
    }
    if(section==='contracts'){view.innerHTML='<div id="contractRoot"></div>';return window.DPUContracts($('#contractRoot'),user,data);}
    if(section==='page'){
      view.innerHTML='<div id="studioRoot"></div>';
      const seq=epoch;
      return window.startPageEditor($('#studioRoot'),body=>request(body,false,seq,'/api/admin?view=page'),
        ()=>seq===epoch&&signedIn(),err=>{if([401,403].includes(err.status)){wipe();notice(err.message,true);}});
    }
    if(section==='brand')return settings();
    if(section==='roles')return access();
    const apps=section==='apps',courses=section==='courses';
    const states=apps?['На розгляді','Зараховано','Відхилено']:courses?[['active','Активні'],['closed','Реєстрацію завершено'],['hidden','Приховані']]:[['published','Опубліковані'],['draft','Чернетки']];
    const choices=Array.from(new Set(data.applications.map(a=>a.course))).sort((a,b)=>a.localeCompare(b,'uk'));
    const payments=Array.from(new Set(data.applications.map(a=>a.payment).filter(Boolean)));
    view.innerHTML=(courses?`<p class="note">${!data.synced?'Список програм у Google Формі оновлюється. Натисніть «Оновити» за хвилину.':data.accepting?'Google Форма приймає заявки.':'Реєстрацію закрито. Для відкриття набору опублікуйте програму й перевірте, чи доступна форма.'}</p>`:'')+
      (apps?'<div class="stats" id="stats"></div><div id="reviewQueue"></div>':'')+
      `<div class="box"><div class="filters"><input type="search" id="search" value="${h(query)}" aria-label="Пошук" placeholder="${apps||section==='people'?'ПІБ, пошта, програма, номер…':'Пошук за назвою…'}">
      ${section==='people'?'':`<select id="filter" aria-label="Статус">${options([['','Усі статуси'],...states],filter)}</select>`}
      ${apps?`<select id="pay" aria-label="Оплата">${options([['','Усі оплати'],...payments],pay)}</select><select id="courseFilter" aria-label="Навчальна програма">${options([['','Усі програми'],...choices],courseFilter)}</select>`:''}
      </div><div id="rows"></div></div>`;
    $('#search').oninput=e=>{query=e.target.value;page=0;rows();};
    if($('#filter'))$('#filter').onchange=e=>{filter=e.target.value;page=0;rows();};
    if(apps){
      $('#pay').onchange=e=>{pay=e.target.value;page=0;rows();};
      $('#courseFilter').onchange=e=>{courseFilter=e.target.value;page=0;rows();};
    }
    rows();
  }
  function rows(){
    const apps=data.applications,term=query.trim().toLowerCase();
    const matches=(...s)=>s.join(' ').toLowerCase().includes(term);
    const matchApp=a=>matches(a.name,a.email,a.course,a.org,a.phone,a.number,a.id);
    let list,show;
    if(section==='apps'){
      $('#stats').innerHTML=['','На розгляді','Зараховано','Відхилено'].map(s=>`<button data-act="filter" data-id="${s}" class="${filter===s?'current':''}">${s||'Усього заявок'}<b>${s?apps.filter(a=>a.status===s).length:apps.length}</b></button>`).join('');
      const reviews=apps.filter(a=>a.payment==='На перевірці').length;
      $('#reviewQueue').innerHTML=reviews?`<div class="review-line"><b>Платежі для перевірки · ${reviews}</b>${button(pay==='На перевірці'?'Показати всі заявки':'Переглянути платежі','reviews')}</div>`:'';
      list=apps.filter(a=>matchApp(a)&&(!filter||a.status===filter)&&(!pay||a.payment===pay)&&(!courseFilter||a.course===courseFilter));
      show=a=>`<div class="row app"><div>${button(h(a.name||a.email),'show',a.id,'link')}<small>${h(a.email)}</small></div><div>${h(a.course)}<small>${h(date(a.created))}</small></div>
        <div>${status(a.status)}<small>${a.payment==='На перевірці'?'<b class="review-tag">На перевірці</b>':h(a.payment)} ${h(a.amount)}</small></div><div class="actions">${a.status==='На розгляді'?button('Зарахувати','approve',a.id,'primary'):''}${button('Заявка й рахунок','show',a.id)}</div></div>`;
    }else if(section==='people'){
      const groups=new Map();
      for(const a of apps){const k=a.email.toLowerCase()||a.id;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(a);}
      list=[...groups.values()].filter(group=>group.some(matchApp));
      show=group=>{const a=group[0];return `<div class="row"><div><b>${h(a.name)}</b> · ${h(a.email)}<small>${h([a.org,a.phone].filter(Boolean).join(' · '))}</small><small>Заявок — ${group.length} · Зараховано — ${group.filter(x=>x.status==='Зараховано').length}</small></div>${button('Картка слухача','person',a.id)}</div>`;};
    }else if(section==='courses'){
      list=data.courses.filter(c=>matches(c.title,c.category,c.format)&&(!filter||c.status.toLowerCase()===filter));
      show=c=>`<div class="row"><div>${status(c.status==='hidden'?'Прихована':c.dates?.closed?'Реєстрацію завершено':'Активна')} <b>${h(c.title)}</b>${c.dates?`<small>Реєстрація до ${short(c.dates.close)} включно · навчання ${short(c.dates.from)} — ${short(c.dates.to)}${c.intake.self?' · автоматичні заяви':''}</small>`:''}<small>${h([c.category,c.hours,c.format,money(c.price),'Матеріалів — '+c.materials.length].filter(Boolean).join(' · '))}</small></div><div class="study-actions">${button('Теми й тести','learn',c.id)}${button('Редагувати','course',c.id)}</div></div>`;
    }else{
      list=data.posts.filter(p=>matches(p.title,p.body)&&(!filter||p.state===filter));
      show=p=>`<div class="row"><div>${status(p.state==='published'?'Опубліковано':'Чернетка')} <b>${h(p.title)}</b><small>${h(date(p.created))} · ${h(p.body.slice(0,150))}</small></div>${button('Редагувати','post',p.id)}</div>`;
    }
    const pages=Math.ceil(list.length/30);page=Math.min(page,Math.max(pages-1,0));
    $('#rows').innerHTML=list.length?list.slice(page*30,page*30+30).map(show).join('')+`<div class="counter line">Знайдено — ${list.length}${pages>1?`<div class="actions">${page?button('←','prev'):''} ${page+1} / ${pages} ${page+1<pages?button('→','next'):''}</div>`:''}</div>`:
      `<div class="empty"><h3>${query||filter||pay||courseFilter?'Збігів немає':'Записів поки немає'}</h3>${query||filter||pay||courseFilter?button('Скинути фільтри','clear'):section==='apps'?'Тут з’являться заявки з реєстраційної форми.':''}</div>`;
  }
  function modal(title,html,onSave){
    $('#modalHeading').textContent=title;$('#feedback').textContent='';
    panel.innerHTML=onSave?`<form class="stack">${html}</form>`:html;
    if(onSave)panel.querySelector('form').onsubmit=e=>{
      e.preventDefault();if(!busy)onSave(Object.fromEntries(new FormData(e.target)),e.target);
    };
    if(!dialog.open)dialog.showModal();
    dialog.scrollTop=0;
  }
  function paymentLog(a){
    const r=a.report;
    const labels={report:'Слухач повідомив про оплату',return:'Потрібне уточнення',confirm:'Надходження підтверджено',reset:'Статус оновлено',invoice:'Рахунок виставлено',free:'Безоплатно'};
    return (r?`<div class="sub"><b>Повідомлення слухача</b>
      <span>Дата оплати — ${short(r.paidOn)}${r.reference?' · № операції '+h(r.reference):''}</span>
      <small>Повідомлено ${h(date(r.at))}. Звірте номер, суму й платника з випискою перед підтвердженням.</small></div>`:'')+
      (a.paymentEvents?.length?`<details class="trace"><summary>Історія оплати</summary>${a.paymentEvents.slice().reverse().map(x=>`<p>${h(labels[x.action])} · ${h(date(x.at))}<small>${h(x.by)} · № ${h(x.number)} · ${h(x.amount)} ${h(x.reason||'')}</small></p>`).join('')}</details>`:'');
  }
  function show(a){
    const yes=a.status==='Зараховано',no=a.status==='Відхилено';
    const issued=a.number||a.url||a.invoice;
    modal('Заявка № '+a.id,`<div class="stack">
      <div><h3>${h(a.name)}</h3><p>${h(a.email)} · ${h(a.phone)}</p><small>${h([a.org,a.position].filter(Boolean).join(' · '))}</small>${button('Картка слухача','person',a.id,'link')}</div>
      <div class="sub"><b>${h(a.course)}</b><small>${h(date(a.created))} · ${status(a.status)}</small>
      <div class="actions">${!yes?button('Підтвердити зарахування','approve',a.id,'primary'):''}${!no?button('Відхилити','reject',a.id,'danger'):''}${a.status!=='На розгляді'?button('Повернути на розгляд','reopen',a.id):''}</div>
      <small>Зарахування відкриває навчальні матеріали незалежно від статусу оплати.</small></div>
      <div class="stack"><div class="line"><h3>Рахунок та оплата</h3>${status(a.payment)}</div>
      <div>${a.number?'№ '+h(a.number)+' · ':''}<b>${h(a.amount||money(courseOf(a)?.price)||'Сума не вказана')}</b> ${external(a.url,'Відкрити рахунок')}${bill(a)}</div>
      ${paymentLog(a)}
      <div class="actions">${paid(a)?button('Скасувати позначку про оплату','unpay',a.id):
        (issued&&!isFree(a)&&!no?button('Підтвердити надходження','pay',a.id,'primary'):'')+
        (a.payment==='На перевірці'?button('Повернути на уточнення','return',a.id):
          (/^CPR-/.test(a.number)?'':button(issued?'Змінити рахунок':'Виставити рахунок','invoice',a.id))+
          (!issued&&!isFree(a)?button('Безоплатне навчання','free',a.id):''))}</div></div></div>`);
  }
  function person(a){
    const group=data.applications.filter(x=>a.email?x.email.toLowerCase()===a.email.toLowerCase():x.id===a.id);
    modal('Картка слухача',`<div class="stack"><div><h3>${h(a.name)}</h3><p>${h(a.email)} · ${h(a.phone)}</p><p>${h([a.org,a.position].filter(Boolean).join(' · '))}</p>${button('Редагувати контакти','contact',a.id,'link')}</div>
      <div class="box">${group.map(x=>`<div class="row"><div><b>${h(x.course)}</b><small>${status(x.status)} · ${h(x.payment)}</small></div>${button('Відкрити заявку','show',x.id)}</div>`).join('')}</div></div>`);
  }
  function contact(a){
    modal('Контактні дані',`<p class="note">Зміни застосуються до всіх заявок для ${h(a.email)}. Адреса прив’язана до акаунта.</p>`+
      field('name','ПІБ',a.name,250,'required')+field('org','Установа',a.org,350)+field('position','Посада',a.position,250)+field('phone','Телефон',a.phone,60,'type="tel"')+save(),
      v=>sync({...v,action:'contact',...ref(a)}));
  }
  function invoice(a){
    const amount=(a.amount||courseOf(a)?.price||'').replace(/\s*(грн\.?|₴)$/i,'').replace(',','.').replace(/\s/g,'');
    const s=courseOf(a)?.intake;
    const purpose=(s?.purpose||'За підвищення кваліфікації, {ПІБ}, заявка {номер}').replace(/\{(номер|ПІБ|програма)\}/g,(_,k)=>({'номер':a.id,'ПІБ':a.name,'програма':a.course}[k]));
    const bank=s?.details||data.brand.invoiceTemplate||'';
    const common=bank?bank+'\nПризначення платежу – '+purpose:'';
    modal('Виставити рахунок',`<div><h3>${h(a.name)}</h3><p>${h(a.course)}</p></div>
      <div class="pair">${field('number','Номер рахунку',a.number||a.id,100,'required')}${field('amount','Сума, грн',amount,12,'type="number" step="0.01" min="0.01" required')}</div>
      ${field('payer','Платник',a.invoice?.payer||a.name,300)}
      ${area('details','Реквізити та призначення платежу для друку',a.invoice?.details??(a.url?'':common),4500,false,6)}
      ${field('url','Посилання на готовий рахунок',a.url,2000,'type="url" placeholder="https://"')}
      <p class="note">Укажіть реквізити для друку або посилання на документ з доступом для цього слухача. Після збереження рахунок з’явиться в його кабінеті зі статусом «Очікує оплати».</p>${save('Виставити рахунок')}`,
      v=>{if(confirm('Виставити рахунок № '+v.number+' на '+money(v.amount)+' для '+a.email+'?'))sync({...v,action:'invoice',...ref(a)});});
  }
  function change(a,act){
    const moves={approve:['Зараховано','Зарахувати слухача й відкрити матеріали?'],reject:['Відхилено','Відхилити заявку й закрити доступ за нею?'],reopen:['На розгляді','Повернути на розгляд і тимчасово закрити доступ за заявкою?']};
    const payments={pay:['Оплачено','Підтвердити надходження '+a.amount+' за рахунком № '+a.number+'? Перевірте зарахування коштів.'],unpay:['Очікує оплати','Скасувати позначку про оплату?'],free:['Безоплатно','Позначити навчання як безоплатне й установити нульову вартість?']};
    const [value,question]=moves[act]||payments[act];
    if(!confirm(question+'\n'+a.name+' · '+a.email+'\n'+a.course))return;
    return sync({...ref(a),...(moves[act]?{action:'enrollment',status:value}:{action:'payment',payment:value})});
  }
  function moduleHTML(m={}){
    return `<section class="module">
      <div class="pair">${select('kind','Тип',[['video','Відео'],...(m.kind==='test'?[['test','Архівне посилання на форму']]:[]),['link','Документ або посилання'],['text','Текст']],m.kind)}
      ${select('access','Хто бачить',[['enrolled','Зараховані слухачі'],['public','Усі відвідувачі']],m.access)}</div>
      ${field('caption','Назва матеріалу',m.title,160,'required')}
      <div class="source">${field('url','Посилання',m.url,2000,'type="url" placeholder="https://" required')}<small></small></div>
      <div class="copy">${area('text','Текст',m.text,6000,true,4)}</div>
      <div class="actions">${button('↑ Вище','up')}${button('↓ Нижче','down')}${button('Прибрати','remove','','danger')}</div></section>`;
  }
  function toggleModule(el){
    const kind=el.querySelector('[name=kind]').value;
    el.querySelector('.copy').hidden=el.querySelector('textarea').disabled=kind!=='text';
    el.querySelector('.source').hidden=el.querySelector('[name=url]').disabled=kind==='text';
    el.querySelector('small').textContent=kind==='test'?'Ця форма прихована від слухачів. Перенесіть запитання у «Тести й сертифікати».':
      kind==='video'?'Додайте YouTube, Vimeo, Google Диск або пряме посилання MP4 / WebM. Перевірте доступ до перегляду.':'Документ, презентація чи інший ресурс за посиланням HTTPS.';
  }
  function coverInput(c){
    return `<div class="sub"><label>Обкладинка · PNG, JPEG або WebP<input id="coverFile" type="file" accept="image/png,image/jpeg,image/webp"></label>
      <input type="hidden" name="cover" value="${h(c?.cover)}"><div class="line"><div id="coverImage">${window.DPU_UI.cover(c?.cover)}</div>${button('Прибрати фото','clearCover')}</div></div>`;
  }
  function replaceCover(src){
    panel.querySelector('[name=cover]').value=src;
    $('#coverImage').innerHTML=window.DPU_UI.cover(src);
  }
  panel.onchange=async e=>{
    if(e.target.name==='kind')toggleModule(e.target.closest('.module'));
    if(e.target.id!=='coverFile'||!e.target.files[0])return;
    const input=e.target;
    panel.inert=true;
    try{
      const next=await toLogo(input.files[0],true);
      if(input.isConnected){replaceCover(next);notice('');}
    }catch{notice('Перевірте файл. Для обкладинки доступні PNG, JPEG та WebP до 8 МБ.',true);}
    finally{panel.inert=false;}
  };
  function schedule(v){
    const s=v.intake||{};
    const dayField=(k,label)=>field(k,label,s[k],10,'type="date"');
    return `<div class="sub intake">
      <h3>Набір на навчання</h3>
      <div class="pair">${dayField('close','Реєстрація до (включно)')}${dayField('due','Сплатити до (необов’язково)')}</div>
      <div class="pair">${dayField('from','Початок навчання')}${dayField('to','Завершення навчання')}</div>
      <small>Реєстрація діє до кінця вказаного дня за Києвом. Для автоматичного закриття набір оновлюється щохвилини в Google Таблиці. Без окремого строку оплатити можна до дня перед початком занять включно.</small>
      ${v.intake?`<label class="check"><input type="checkbox" name="newIntake">Новий набір лише для наступних заявок</label><small>Для виправлення дат поточного набору залиште позначку порожньою. Для наступної групи поставте позначку, щоб попередні слухачі зберегли доступ до своїх тестів. Підписані документи зберігаються без змін.</small>`:
        v.id?`<label class="check"><input type="checkbox" name="includePending">Додати також наявні заявки цієї програми без рахунку</label>`:''}
      <div id="paidSetup">
        <label class="check"><input type="checkbox" name="self" ${s.self!==false?'checked':''}>Автоматично готувати заяви для фізичних осіб</label>
        <div class="stack" id="batchTerms">
          <small>Заповніть один раз для всіх слухачів. Поки оферта в проєкті, кабінет відкриває лише попередню заяву.</small>
          ${field('location','Місце або спосіб доступу',s.location,400)}
          ${area('conditions','Умови участі та успішного завершення',s.conditions,1200,false,2)}
          ${field('certificate','Документ про навчання та строк видачі',s.certificate,350)}
          <div class="rule"><h3>Рахунок для набору</h3><p id="invoiceHint"></p></div>
          <details ${s.details||s.purpose||!data.brand.invoiceTemplate?'open':''}><summary>Переглянути або змінити реквізити</summary>
          <div class="stack">
          ${data.brand.invoiceTemplate?`<div><small>Спільні реквізити з розділу «Оформлення»</small><p class="bank-copy">${h(data.brand.invoiceTemplate)}</p></div>`:''}
          ${area('details','Інші реквізити тільки для цього набору',s.details,3000,false,4)}
          <small>Порожнє поле означає, що діє спільний шаблон. Номер рахунку, ПІБ і сума додаються автоматично.</small>
          ${area('purpose','Призначення платежу',s.purpose,300,false,2)}
          <small>Типовий текст — «За підвищення кваліфікації, {ПІБ}, заявка {номер}». Можна використати також {програма}.</small>
          </div></details>
        </div>
      </div>
    </div>`;
  }
  function course(c){
    const v=c||{};
    modal(c?'Редагувати програму':'Нова програма',`${coverInput(c)}${field('title','Назва програми',v.title,220,'required')}
      <div class="pair">${field('price','Вартість, грн',v.price?.replace(',','.'),12,'type="number" step="0.01" min="0" placeholder="0 — безоплатно"')}${field('hours','Тривалість',v.hours,100,'placeholder="30 годин · 1 кредит ЄКТС"')}</div>
      <div class="pair">${field('category','Категорія',v.category,100)}${field('format','Формат навчання',v.format,100,'list="formats"')}</div>
      ${schedule(v)}
      <datalist id="formats"><option>Дистанційна</option><option>Очна</option><option>Змішана</option></datalist>
      ${area('shortDescription','Короткий опис для каталогу',v.shortDescription,420)}
      ${area('description','Про програму',v.description,9500,false,5)}
      ${area('audience','Для кого',v.audience,1600)}
      ${area('results','Результати навчання',v.results,4000)}
      <div class="rule stack"><h3>Матеріали програми</h3><p>Тут зберігаються спільні матеріали всіх наборів. Теми й тести для окремої групи створюйте в розділі «Тести й сертифікати».</p><p>Зараховані слухачі матимуть доступ до матеріалів і після закриття набору. Зовнішні сервіси мають власні налаштування доступу.</p>
      <div><div id="modules">${(v.materials||[]).map(moduleHTML).join('')}</div>${button('＋ Додати матеріал','module')}</div></div>
      <div class="rule stack">${select('status','Публікація',[['hidden','Прихована · набір закрито'],['active','На сайті · відкрити набір']],v.status==='closed'?'active':v.status?.toLowerCase())}
      <label class="check"><input type="checkbox" name="featured" ${v.featured?'checked':''}>Показати позначку «Рекомендовано»</label></div>${save('Зберегти програму')}`,
      (fields,form)=>{
        const list=Array.from(form.querySelectorAll('.module')).map(el=>{
          const val=k=>el.querySelector('[name='+k+']').value;
          return {kind:val('kind'),access:val('access'),title:val('caption'),url:val('url'),text:val('text')};
        });
        for(const k of ['kind','access','caption','url','text'])delete fields[k];
        if(fields.status==='active'&&(!c||c.status!=='active'||c.title!==fields.title||list.some(i=>i.access==='public'))&&!confirm('Опублікувати програму в каталозі й формі реєстрації? Усі відвідувачі побачать відкриті матеріали.'))return;
        const values={};
        for(const k of ['close','from','to','due','location','conditions','certificate','details','purpose','self','newIntake','includePending']){
          values[k]=['self','newIntake','includePending'].includes(k)?fields[k]==='on':fields[k];delete fields[k];
        }
        if(values.close||values.from||values.to||values.due||c?.intake)fields.intake=values;
        sync({...fields,action:'course',...ref(c),featured:fields.featured==='on',materials:list});
      });
    panel.querySelectorAll('.module').forEach(toggleModule);
    const form=panel.querySelector('form'),els=form.elements;
    const refresh=()=>{
      const set=!!(v.intake||els.close.value||els.from.value||els.to.value||els.due.value||
        (els.status.value==='active'&&(!c||v.status==='hidden')));
      const payable=Number(els.price.value)>0;
      const auto=payable&&els.self.checked;
      for(const k of ['close','from','to'])els[k].required=set;
      $('#paidSetup').hidden=!payable;
      $('#batchTerms').hidden=!auto;
      for(const k of ['location','conditions','certificate','hours','format'])els[k].required=auto&&set;
      const own=els.details.value.trim();
      $('#invoiceHint').textContent=own?'Використовуються окремі реквізити цього набору.':data.brand.invoiceTemplate?'Діє спільний шаблон з розділу «Оформлення».':'Заповніть реквізити нижче або спочатку збережіть спільний шаблон у розділі «Оформлення».';
    };
    form.oninput=refresh;refresh();
  }
  function post(p){
    modal(p?'Редагувати оголошення':'Нове оголошення',coverInput(p)+field('title','Заголовок',p?.title,170,'required')+
      area('body','Текст оголошення',p?.body,6000,true,8)+field('link','Посилання «Докладніше» за потреби',p?.link,2000,'type="url" placeholder="https://"')+
      select('state','Видимість',[['draft','Чернетка'],['published','На головній сторінці']],p?.state)+save('Зберегти оголошення'),
      v=>{if(v.state==='draft'||confirm('Опублікувати це оголошення для всіх відвідувачів?'))sync({...v,action:'post',...ref(p)});});
  }
  function access(){
    view.innerHTML=`<div class="stack settings"><form id="grant" class="box pad stack"><h3>Додати адміністратора</h3><p>Ця людина зможе переглядати й редагувати заявки, контакти, рахунки, програми, оголошення та оформлення. Доступом керує лише власник.</p>
      ${field('email','Електронна пошта','',254,'type="email" placeholder="name@example.com" required')}
      <div><button class="primary">Надати доступ</button></div><small>Колега може увійти за адресою /admin після підтвердження пошти. Автоматичні запрошення не надсилаються.</small></form>
      <div class="box">${data.admins.map(a=>`<div class="row"><div><b>${h(a.email)}</b><small>${a.owner?'Власник · постійний доступ':'Адміністратор · з '+h(date(a.since))}</small></div>${a.owner?'':button('Забрати доступ','revoke',a.email,'danger')}</div>`).join('')}</div></div>`;
    $('#grant').onsubmit=e=>{
      e.preventDefault();const email=e.target.elements.email.value.trim().toLowerCase();
      if(confirm('Надати права адміністратора '+email+' разом із доступом до даних усіх слухачів?'))sync({action:'role',email,state:'active'});
    };
  }
  async function toLogo(file,cover=false){
    if(file.size>8000000||!['image/png','image/webp','image/jpeg'].includes(file.type))throw Error('Оберіть PNG, WebP або JPEG до 8 МБ.');
    const img=await createImageBitmap(file);
    try{
      const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
      for(let width of (cover?[940,780,640,490,360,270,190]:[420,320,256,180,120])){
        const scale=Math.min(1,width/img.width,(cover?630:230)/img.height);
        canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
        ctx.drawImage(img,0,0,canvas.width,canvas.height);
        const src=canvas.toDataURL('image/webp',cover ? .77 : .9);
        if(src.length<=46000)return src;
      }
      throw Error('Завантажте менше зображення.');
    }finally{img.close();}
  }
  function settings(){
    const b=data.brand;logo=b.logo;
    view.innerHTML=`<form id="settings" class="box pad stack settings"><h3>Вигляд сайту</h3>
      <div class="sample"><div class="wordmark"><span class="brand-mark"></span><div>Центр професійного розвитку<small>Державний податковий університет</small></div></div></div>
      <div class="pair">${['primary','accent'].map((k,i)=>`<label>${i?'Колір акценту':'Основний колір'}<span class="swatches"><input name="${k}" type="color" value="${h(b[k])}"><output></output></span></label>`).join('')}</div>
      <small>Світлі основні кольори затемнюються під білим текстом.</small>
      <label>Емблема сайту<input type="file" id="logo" accept="image/png,image/jpeg,image/webp"></label>
      <div class="actions">${button('Стандартна емблема','resetLogo')}${button('Кольори ДПУ','resetColours')}</div>
      <div class="rule stack"><h3>Рахунки</h3>${b.defaultInvoice?'<p class="note">Підставлено реквізити ДПУ для курсів підвищення кваліфікації. Перед першим виставленням рахунку звірте їх із бухгалтерією.</p>':''}${area('invoiceTemplate','Спільні реквізити для всіх програм',b.invoiceTemplate,3500,false,6)}
      <small>Вкажіть отримувача, ЄДРПОУ, IBAN і банк один раз. Сайт додасть ПІБ, номер, суму та призначення платежу. Для окремого набору можна задати інші реквізити. Виданий рахунок не зміниться.</small></div>
      <div><button class="primary">Зберегти налаштування</button></div></form>`;
    const form=$('#settings');
    form.oninput=preview;preview();
    $('#logo').onchange=async e=>{
      const file=e.target.files[0];if(!file)return;
      processing=true;form.inert=true;
      try{const next=await toLogo(file);if(form.isConnected){logo=next;preview();notice('');}}
      catch(err){if(form.isConnected){e.target.value='';notice('Перевірте файл емблеми. Підтримуються PNG, JPEG та WebP до 8 МБ.',true);}}
      finally{processing=false;form.inert=false;}
    };
    form.onsubmit=e=>{
      e.preventDefault();if(processing)return;
      if(confirm('Зберегти налаштування та застосувати оформлення на сайті?'))sync({...Object.fromEntries(new FormData(form)),action:'brand',logo,version:b.version});
    };
  }
  function preview(){
    const form=$('#settings');
    for(const i of form.querySelectorAll('[type=color]'))i.nextElementSibling.textContent=i.value.toUpperCase();
    applyTheme({primary:form.elements.primary.value,accent:form.elements.accent.value,logo},$('.sample'));
  }
  document.addEventListener('click',e=>{
    if(!data||busy)return;
    const b=e.target.closest('button');if(!b)return;
    if(b.hasAttribute('data-close')){dialog.close();panel.replaceChildren();return;}
    const {section:key,act,id}=b.dataset;
    if(key){if(!canLeave())return;section=key;resetFilters();notice('');render();return;}
    if(!act)return;
    const a=byId(data.applications,id),el=b.closest('.module');
    switch(act){
      case 'clear':resetFilters();render();break;
      case 'reviews':{const all=pay==='На перевірці';resetFilters();if(!all)pay='На перевірці';render();break;}
      case 'filter':filter=id;page=0;$('#filter').value=id;rows();break;
      case 'prev':case 'next':page+=act==='next'?1:-1;rows();$('#search').scrollIntoView({block:'center'});break;
      case 'show':show(a);break;
      case 'person':person(a);break;
      case 'contact':contact(a);break;
      case 'return':
        modal('Уточнення платежу',`<p>${h(a.name)} · ${h(a.amount)} · № ${h(a.number)}</p>`+
          area('reason','Повідомлення слухачу','',250,true,3)+
          '<small>Повідомлення з’явиться в кабінеті. Слухач зможе повторно повідомити про здійснений переказ.</small>'+save('Повернути на уточнення'),
          v=>sync({...ref(a),action:'payment',payment:'Очікує оплати',reason:v.reason}));break;
      case 'invoice':invoice(a);break;
      case 'approve':case 'reject':case 'reopen':case 'pay':case 'unpay':case 'free':change(a,act);break;
      case 'learn':quizCourse=id;section='learning';resetFilters();render();break;
      case 'course':course(byId(data.courses,id));break;
      case 'post':post(byId(data.posts,id));break;
      case 'module':{
        const list=$('#modules');
        if(list.children.length>=32){notice('Максимум 32 матеріали на програму.',true);break;}
        list.insertAdjacentHTML('beforeend',moduleHTML());toggleModule(list.lastElementChild);
        list.lastElementChild.querySelector('select').focus();break;
      }
      case 'up':if(el.previousElementSibling)el.previousElementSibling.before(el);break;
      case 'down':if(el.nextElementSibling)el.nextElementSibling.after(el);break;
      case 'remove':el.remove();break;
      case 'clearCover':replaceCover('');$('#coverFile').value='';break;
      case 'resetLogo':logo='';$('#logo').value='';preview();break;
      case 'resetColours':$('#settings').elements.primary.value='#102b55';$('#settings').elements.accent.value='#d5ad58';preview();break;
      case 'revoke':if(confirm('Забрати права адміністратора в '+id+'?'))sync({action:'role',email:id,state:'revoked'});break;
    }
  });
  auth.onAuthStateChanged(session,()=>notice('Помилка перевірки сеансу. Оновіть сторінку.',true));
})();
