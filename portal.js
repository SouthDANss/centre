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
  pending.forEach(el=>el.disabled=false);
  if (!firebase.apps.length) firebase.initializeApp(cfg.firebase);
  const auth = firebase.auth();
  auth.languageCode='uk';
  document.querySelectorAll('[data-tab]').forEach(tab => tab.addEventListener('click', () => {
    document.querySelectorAll('[data-tab]').forEach(t => t.classList.toggle('active', t === tab));
    $('#loginForm').hidden = tab.dataset.tab !== 'login'; $('#resetForm').hidden = tab.dataset.tab !== 'reset'; message.textContent = '';
  }));
  $('#loginForm').addEventListener('submit', async e => {
    e.preventDefault(); message.textContent = 'Перевіряємо дані…';
    try { await auth.signInWithEmailAndPassword($('#email').value.trim(), $('#password').value); message.textContent = ''; }
    catch (err) { message.textContent = friendlyError(err); }
  });
  $('#resetForm').addEventListener('submit', async e => {
    e.preventDefault(); message.textContent = 'Надсилаємо лист…';
    try { await auth.sendPasswordResetEmail($('#resetEmail').value.trim()); message.textContent = 'Якщо для цієї адреси існує обліковий запис, надіслано лист для зміни пароля.'; }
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
  $('#refreshAccount').addEventListener('click',async e=>{
    const button=e.currentTarget, user=auth.currentUser;
    if (!user?.emailVerified) return;
    button.disabled=true;
    try {await loadEnrollments(user);} finally {button.disabled=false;}
  });
  auth.onAuthStateChanged(displayAccount);
  async function displayAccount(user) {
    $('#firstVisit').hidden=!!user;
    $('#password').value='';
    $('#enrollmentList').replaceChildren();
    $('#accountEmail').textContent='';
    $('#verification').hidden=true;
    $('#verifyMessage').textContent='';
    if (user && !user.emailVerified) {
      authCard.hidden=true; dashboard.hidden=true; $('#logoutBtn').hidden=false; $('#verification').hidden=false; return;
    }
    if (!user) { authCard.hidden = false; dashboard.hidden = true; $('#logoutBtn').hidden = true; return; }
    authCard.hidden = true; dashboard.hidden = false; $('#logoutBtn').hidden = false;
    $('#accountEmail').textContent = user.email || ''; $('#welcomeName').textContent = 'Мої навчальні програми';
    await loadEnrollments(user);
  }
  async function loadEnrollments(user) {
    const list = $('#enrollmentList'); list.innerHTML = '<div class="portal-card">Завантаження реєстрацій…</div>';
    try {
      const token = await user.getIdToken();
      const response = await fetch('/api/portal', {method:'GET', headers:{Authorization:'Bearer '+token}});
      const data = await response.json(); if (auth.currentUser!==user) return; if (!response.ok) throw new Error(data.error || 'Не вдалося отримати дані кабінету.');
      if (!data.enrollments || !data.enrollments.length) { list.innerHTML = '<div class="portal-card">Поки що немає опрацьованих заявок. Після реєстрації через Google Форму інформація з’явиться тут.</div>'; return; }
      list.innerHTML = data.enrollments.map(item => {
        const payment = String(item.paymentStatus || 'Очікує рахунку');
        const paid = /^(оплачено|сплачено)$/i.test(payment);
        const invoiceHref = safeHttpsUrl(item.invoiceUrl);
        const invoice = invoiceHref ? `<a class="invoice-link" href="${escapeHtml(invoiceHref)}" target="_blank" rel="noopener noreferrer">Відкрити рахунок ↗</a>` : paid || /^(безоплатно|не потребує оплати)$/i.test(payment) ? '' : '<span class="portal-note">Центр готує рахунок.</span>'; 
        return `<article class="enrollment-card"><h3>${escapeHtml(item.programTitle || 'Навчальна програма')}</h3><div class="enrollment-meta">Заявка: ${escapeHtml(item.createdAt || '—')} · № ${escapeHtml(item.applicationId || '—')}</div><div class="enrollment-statuses"><span class="status-pill ${paid?'paid':'pending'}">Оплата: ${escapeHtml(payment)}</span><span class="status-pill">Зарахування: ${escapeHtml(item.enrollmentStatus || 'На розгляді')}</span></div>${item.invoiceNumber?`<p><strong>Рахунок №</strong> ${escapeHtml(item.invoiceNumber)}</p>`:''}${item.amount?`<p><strong>${paid?'Сплачено':'Сума рахунку'}</strong> ${escapeHtml(item.amount)}</p>`:''}${invoice}</article>`;
      }).join('');
    } catch (err) { if (auth.currentUser!==user) return; list.innerHTML = `<div class="portal-card">${escapeHtml(err.message)}</div>`; }
  }
  function friendlyError(err) { const map={'auth/invalid-credential':'Неправильна електронна пошта або пароль.','auth/user-not-found':'Неправильна електронна пошта або пароль.','auth/too-many-requests':'Забагато спроб. Спробуйте пізніше.','auth/network-request-failed':'Помилка мережі. Перевірте підключення.'}; return map[err.code] || 'Сталася помилка. Спробуйте знову.'; }
  function safeHttpsUrl(value) { try { const u = new URL(String(value || '')); return u.protocol === 'https:' && !u.username && !u.password ? u.href : ''; } catch (_) { return ''; } }
  function escapeHtml(s) { return String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
})();
