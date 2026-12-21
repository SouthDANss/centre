(async () => {
  const pending = document.querySelectorAll('#authCard button,#authCard input');
  pending.forEach(el=>el.disabled=true);
  const cfg = await window.DPU_CONFIG_READY || {};
  const $ = (s) => document.querySelector(s);
  const authCard = $('#authCard'), dashboard = $('#dashboard'), message = $('#authMessage');
  $('#year').textContent = new Date().getFullYear();
  if (!cfg.firebase?.apiKey || !window.firebase) {
    message.textContent = cfg.demo ? 'Демонстраційний режим. Вхід ще не підключено.' : 'Вхід тимчасово недоступний. Оновіть сторінку пізніше.';
    return;
  }
  if (!firebase.apps.length) firebase.initializeApp(cfg.firebase);
  const auth = firebase.auth();
  auth.languageCode='uk';
  let revision=0, renderedUid;
  let signingIn=false,openLearning;
  const onPrograms=()=>window.location?.hash==='#programs';
  function section(){
    const studying=onPrograms();
    $('#programPane').hidden=!studying;
    $('#accountPane').hidden=studying;
    $('#accountTab').setAttribute('aria-current',studying?'false':'page');
    $('#programTab').setAttribute('aria-current',studying?'page':'false');
    $('#welcomeName').textContent=studying?'Мої програми':'Заявки та оплата';
    if($('#refreshAccount'))$('#refreshAccount').textContent=studying?'Оновити програми':'Оновити заявки';
    if(studying&&openLearning)openLearning();
  }
  window.addEventListener?.('hashchange',section);
  const signInButton=$('#signInButton');

  // A delayed result from a previous session must never be displayed after sign-out.
  const isCurrent=(request,user)=>revision===request && !!user.uid && auth.currentUser?.uid===user.uid;

  function within(promise,ms) {
    let timer;
    const limit=new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Object.assign(new Error('timeout'),{code:'auth/timeout'})),ms);
    });
    return Promise.race([promise,limit]).finally(()=>clearTimeout(timer));
  }

  // Observe the session before binding optional dashboard controls.
  auth.onAuthStateChanged(displayAccount,()=>{
    message.textContent='Не вдалося перевірити сеанс. Оновіть сторінку.';
  });
  document.querySelectorAll('[data-tab]').forEach(tab => tab.addEventListener('click', () => {
    document.querySelectorAll('[data-tab]').forEach(t => t.classList.toggle('active', t === tab));
    $('#loginForm').hidden = tab.dataset.tab !== 'login'; $('#resetForm').hidden = tab.dataset.tab !== 'reset'; message.textContent = '';
  }));
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault();
    if (signingIn) return;
    signingIn=true;
    if (signInButton) signInButton.disabled=true;
    message.textContent='Перевіряємо дані…';
    try {
      const result=await within(auth.signInWithEmailAndPassword($('#email').value.trim(), $('#password').value),15000);
      // Firebase may resolve the sign-in promise before the session notification.
      const user=auth.currentUser;
      if (user && user.uid===result?.user?.uid && !authCard.hidden) displayAccount(user);
      message.textContent='';
    } catch (err) {
      message.textContent=friendlyError(err);
    } finally {
      signingIn=false;
      if (signInButton) signInButton.disabled=false;
    }
  });
  $('#resetForm').addEventListener('submit', async e => {
    e.preventDefault(); message.textContent = 'Надсилаємо лист…';
    try { await within(auth.sendPasswordResetEmail($('#resetEmail').value.trim()),15000); message.textContent = 'Якщо для цієї адреси існує обліковий запис, надіслано лист для зміни пароля.'; }
    catch (err) { message.textContent = friendlyError(err); }
  });
  $('#logoutBtn').addEventListener('click', () => auth.signOut());
  $('#sendVerify').addEventListener('click',async () => {
    try {
      await auth.currentUser.sendEmailVerification();
      $('#verifyMessage').textContent='Лист надіслано. Перевірте також папку «Спам».';
    } catch (_) { $('#verifyMessage').textContent='Не вдалося надіслати лист. Спробуйте пізніше.'; }
  });
  $('#checkVerify').addEventListener('click',async () => {
    try {
      await auth.currentUser.reload();
      if (!auth.currentUser.emailVerified) { $('#verifyMessage').textContent='Адресу ще не підтверджено.'; return; }
      await auth.currentUser.getIdToken(true);
      await displayAccount(auth.currentUser);
    } catch (_) { $('#verifyMessage').textContent='Увійдіть повторно.'; }
  });
  $('#refreshAccount')?.addEventListener('click',async e=>{
    const button=e.currentTarget, user=auth.currentUser;
    if (!user?.emailVerified) return;
    button.disabled=true;
    try {await loadEnrollments(user);} finally {button.disabled=false;}
  });
  pending.forEach(el=>el.disabled=false);

  function displayAccount(user) {
    if (user && (!user.uid || user.uid!==auth.currentUser?.uid)) return;
    if (!user && auth.currentUser) return;
    if (user && user.emailVerified && !dashboard.hidden && $('#accountEmail').textContent===user.email && renderedUid===user.uid) return;
    revision++;
    renderedUid=user?.uid;
    openLearning=null;
    $('#programPane').replaceChildren();
    $("#personalDocs")?.replaceChildren();
    message.textContent='';
    $('#firstVisit').hidden=!!user;
    if (user) $('#password').value='';
    $('#enrollmentList').replaceChildren();
    $('#accountEmail').textContent='';
    if($('#adminLink'))$('#adminLink').hidden=true;
    $('#verification').hidden=true;
    $('#verifyMessage').textContent='';
    if (user && !user.emailVerified) {
      authCard.hidden=true; dashboard.hidden=true; $('#logoutBtn').hidden=false; $('#verification').hidden=false; return;
    }
    if (!user) { authCard.hidden = false; dashboard.hidden = true; $('#logoutBtn').hidden = true; return; }
    authCard.hidden = true; dashboard.hidden = false; $('#logoutBtn').hidden = false;
    $('#accountEmail').textContent = user.email || ''; $('#welcomeName').textContent = window.DPU_COPY?.portalCourses || 'Мої навчальні програми';
    return loadEnrollments(user);
  }
  const shortDate=s=>s?.split('-').reverse().join('.');
  const time=s=>new Date(s).toLocaleString('uk-UA',{timeZone:'Europe/Kyiv'});
  function transfer(item){
    const last=item.lastPayment;
    if(item.paymentStatus==='На перевірці')return `<div class="payment-note">Повідомлення про оплату отримано${item.report?' '+time(item.report.at):''}. Центр звіряє надходження з випискою. Повторно платити не потрібно.</div>`;
    if(last?.action==='confirm')return `<div class="payment-note received">Центр підтвердив надходження коштів ${time(last.at)} за Києвом.</div>`;
    if(!item.canReport)return '';
    return `${last?.action==='return'?`<div class="payment-note">Центр просить уточнити платіж. ${escapeHtml(last.reason)}<br>Перевірте дані вже здійсненого переказу.</div>`:''}
      <details class="payment-form"><summary>Повідомити про оплату</summary>
      <form data-report="${escapeHtml(item.applicationId)}">
        <p>Після переказу ${escapeHtml(item.amount)} за рахунком № ${escapeHtml(item.invoiceNumber)} повідомте Центр. Надходження перевірить працівник.</p>
        <label>Дата оплати<input required name="paidOn" type="date" value="${item.today}" max="${item.today}"></label>
        <label>Номер операції (за бажанням)<input name="reference" maxlength="90" autocomplete="off"></label>
        <small>Не вказуйте номер картки, PIN, CVV чи одноразові коди.</small>
        <label class="paid-check"><input type="checkbox" name="confirm" required>Підтверджую, що кошти за цим рахунком переказано.</label>
        <button class="button button-primary" type="submit">Надіслати на перевірку</button>
        <div role="status"></div>
      </form></details>`;
  }
  async function sendTransfer(e,user,items,request){
    e.preventDefault();
    const form=e.target,item=items.find(i=>i.applicationId===form.dataset.report);
    if(!item?.canReport||form.inert||!isCurrent(request,user))return;
    const msg=form.querySelector('[role=status]'),fd=new FormData(form);
    form.inert=true;msg.textContent='Надсилаємо…';
    try{
      const token=await within(user.getIdToken(),12000);
      if(!isCurrent(request,user))return;
      const res=await fetch('/api/portal',{method:'POST',cache:'no-store',signal:AbortSignal.timeout(30000),
        headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify({action:'report',id:item.applicationId,paymentKey:item.paymentKey,
          paidOn:fd.get('paidOn'),reference:fd.get('reference'),confirm:fd.get('confirm')==='on'})});
      const r=await res.json();
      if(!isCurrent(request,user))return;
      if(!res.ok){msg.textContent=r.error||'Оновіть заявки.';return;}
      await loadEnrollments(user);
    }catch{msg.textContent='Оновіть заявки та перевірте статус перед повторним надсиланням.';}
    finally{form.inert=false;}
  }
  async function loadEnrollments(user) {
    const request=++revision;
    openLearning=null;
    const pane=$('#programPane');
    pane.innerHTML='<div class="portal-card">Завантаження програм…</div>';
    section();
    const list = $('#enrollmentList'); list.innerHTML = '<div class="portal-card">Завантаження реєстрацій…</div>';
    try {
      const token = await within(user.getIdToken(),12000);
      if (!isCurrent(request,user)) return;
      const response = await fetch('/api/portal', {
        method:'GET', cache:'no-store', signal:AbortSignal.timeout?.(30000), headers:{Authorization:'Bearer '+token}
      });
      const data = await response.json();
      if (!isCurrent(request,user)) return;
      if($('#adminLink'))$('#adminLink').hidden=!(response.ok && data.canAdmin);
      if (!response.ok) {
        pane.innerHTML=list.innerHTML='<div class="portal-card">'+escapeHtml(data.error || 'Не вдалося отримати дані кабінету.')+'</div>';
        return;
      }
      const docs=$("#personalDocs");if(docs&&window.DPUContracts){const root=document.createElement("div");docs.replaceChildren(root);window.DPUContracts(root,user);}
      const programs=(data.enrollments||[]).filter(a=>a.enrolled);
      openLearning=()=>{
        openLearning=null;
        if(!programs.length){
          pane.innerHTML='<div class="lr lr-box lr-grid"><h3>Ще немає підтверджених зарахувань</h3><p>Програма з’явиться тут, коли Центр підтвердить зарахування. Переглянути статус заявки можна у вкладці «Кабінет».</p><a class="refresh" href="#account">До моїх заявок →</a></div>';
          return;
        }
        if(!window.DPULearn){pane.textContent='Не вдалося відкрити навчання. Перезавантажте сторінку.';return;}
        const root=document.createElement('div');
        pane.replaceChildren(root);
        window.DPULearn.learner(root,user.uid,async body=>{
          const token=await within(user.getIdToken(),12000);
          if(!isCurrent(request,user))throw Error();
          const response=await fetch('/api/learning',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
            body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(33000)});
          const result=await response.json();
          if(!isCurrent(request,user))throw Error();
          if(!response.ok)throw Error(result.error);
          return result;
        },programs);
      };
      section();
      if (!data.enrollments || !data.enrollments.length) { list.innerHTML = '<div class="portal-card">Поки що немає опрацьованих заявок. Після реєстрації через Google Форму інформація з’явиться тут.</div>'; return; }
      list.onsubmit=e=>sendTransfer(e,user,data.enrollments,request);
      list.innerHTML = data.enrollments.map(item => {
        const payment = String(item.paymentStatus || 'Очікує рахунку');
        const paid = /^(оплачено|сплачено)$/i.test(payment);
        const invoiceHref = safeHttpsUrl(item.invoiceUrl);
        const invoice = invoiceHref ? `<a class="invoice-link" href="${escapeHtml(invoiceHref)}" target="_blank" rel="noopener noreferrer">Відкрити рахунок ↗</a>` : item.invoice || paid || /^(безоплатно|не потребує оплати)$/i.test(payment) ? '' : '<span class="portal-note">Рахунок ще не виставлено. До отримання рахунку не сплачуйте кошти.</span>';
        return `<article class="enrollment-card"><h3>${escapeHtml(item.programTitle || 'Навчальна програма')}</h3>${item.dates?`<p>Навчання <strong>${shortDate(item.dates.from)} — ${shortDate(item.dates.to)}</strong></p>`:''}<div class="enrollment-meta">Заявка: ${escapeHtml(item.createdAt || '—')} · № ${escapeHtml(item.applicationId || '—')}</div><div class="enrollment-statuses"><span class="status-pill ${paid?'paid':'pending'}">Оплата: ${escapeHtml(payment)}</span><span class="status-pill">Зарахування: ${escapeHtml(item.enrollmentStatus || 'На розгляді')}</span></div>${item.invoiceNumber?`<p><strong>Рахунок №</strong> ${escapeHtml(item.invoiceNumber)}</p>`:''}${item.amount?`<p><strong>${paid?'Сплачено':item.invoiceNumber?'Сума рахунку':'Вартість навчання'}</strong> ${escapeHtml(item.amount)}</p>`:''}${invoice}${window.DPU_UI?.bill(item)||""}${transfer(item)}</article>`;
      }).join('');
    } catch (_) {
      if (!isCurrent(request,user)) return;
      pane.innerHTML=list.innerHTML='<div class="portal-card">Не вдалося завантажити дані. Перевірте з’єднання та натисніть «Оновити заявки».</div>';
    }
  }
  function friendlyError(err) { const map={'auth/timeout':'Сервер довго не відповідає. Перевірте з’єднання та повторіть спробу.','auth/wrong-password':'Неправильна електронна пошта або пароль.','auth/invalid-credential':'Неправильна електронна пошта або пароль.','auth/user-not-found':'Неправильна електронна пошта або пароль.','auth/too-many-requests':'Забагато спроб. Спробуйте пізніше.','auth/network-request-failed':'Помилка мережі. Перевірте підключення.'}; return map[err.code] || 'Сталася помилка. Спробуйте знову.'; }
  function safeHttpsUrl(value) { try { const u = new URL(String(value || '')); return u.protocol === 'https:' && !u.username && !u.password ? u.href : ''; } catch (_) { return ''; } }
  function escapeHtml(s) { return String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
})();
