(() => {
  "use strict";

  let config = {};
  const samplePrograms = [
    {id:"demo-01",title:"Ефективне управління публічними фінансами",category:"Публічні фінанси",hours:"30 годин",format:"Дистанційна",audience:"Державні службовці, посадові особи місцевого самоврядування та фахівці фінансових підрозділів.",description:"Ознайомлення з актуальними підходами до управління публічними фінансами, бюджетного планування та контролю за використанням бюджетних ресурсів.",results:"Учасники поглиблять знання з управління публічними фінансами, навчаться застосовувати сучасні інструменти бюджетного планування та аналізувати фінансові рішення.",featured:true,status:"active"},
    {id:"demo-02",title:"Практичні аспекти оподаткування та податкового адміністрування",category:"Оподаткування",hours:"30 годин",format:"Змішана",audience:"Працівники податкових органів та фахівці, діяльність яких пов’язана з оподаткуванням.",description:"Практичний розгляд актуальних питань оподаткування, адміністрування податків і зборів та застосування податкового законодавства.",results:"Учасники систематизують знання податкового законодавства та відпрацюють підходи до вирішення практичних ситуацій.",featured:false,status:"active"},
    {id:"demo-03",title:"Митний контроль та управління митними ризиками",category:"Митна справа",hours:"30 годин",format:"Дистанційна",audience:"Посадові особи митних органів та інші фахівці митної сфери.",description:"Програма охоплює сучасні підходи до митного контролю, аналізу ризиків і використання інформаційних інструментів у митній справі.",results:"Учасники зможуть застосовувати ризик-орієнтовані підходи та використовувати інструменти для підвищення ефективності митного контролю.",featured:false,status:"active"},
    {id:"demo-04",title:"Excel та цифрові інструменти для аналізу даних",category:"Цифрові інструменти",hours:"30 годин",format:"Дистанційна",audience:"Державні службовці та працівники органів державної влади й місцевого самоврядування.",description:"Практичне використання можливостей Microsoft Excel для опрацювання, систематизації, аналізу та візуалізації даних у професійній діяльності.",results:"Учасники опанують інструменти роботи з таблицями, формулами, зведеними таблицями та візуалізацією даних.",featured:true,status:"active"},
    {id:"demo-05",title:"Комунікація та надання якісних публічних послуг",category:"Публічне управління",hours:"15 годин",format:"Очна",audience:"Державні службовці та посадові особи місцевого самоврядування.",description:"Розвиток навичок професійної комунікації, взаємодії з громадянами та орієнтованого на потреби людини надання публічних послуг.",results:"Учасники вдосконалять навички ефективної комунікації, роботи зі зверненнями та вирішення складних ситуацій.",featured:false,status:"active"},
    {id:"demo-06",title:"Доброчесність і запобігання корупції в публічному управлінні",category:"Публічне управління",hours:"15 годин",format:"Змішана",audience:"Державні службовці, посадові особи місцевого самоврядування та керівники.",description:"Розгляд принципів доброчесності, конфлікту інтересів, запобігання корупційним ризикам та формування етичної організаційної культури.",results:"Учасники зможуть ідентифікувати типові корупційні ризики та застосовувати механізми запобігання конфлікту інтересів.",featured:false,status:"active"}
  ];

  const state = { programs: [], category: "Усі програми", format: "", query: "", selected: null };
  const $ = (selector) => document.querySelector(selector);
  const grid = $("#programGrid");
  const safe = (value) => String(value ?? "").replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
  const label=(key,fallback)=>window.DPU_COPY?.[key]||fallback;
  async function loadPrograms() {
    if(window.DPU_PAGE_READY)await window.DPU_PAGE_READY;
    config = await window.DPU_CONFIG_READY;
    if (!config || config.unavailable) {
      grid.innerHTML='<div class="empty-state">Каталог тимчасово недоступний. Спробуйте оновити сторінку.</div>';
      $("#dataNote").textContent="";
      return;
    }
    state.programs = config.demo ? samplePrograms : config.programs;
    $("#dataNote").textContent = config.demo ? "Демонстраційний каталог. Реєстрація закрита." :
      (!config.googleFormUrl ? "Реєстрація поки закрита." : "");
    const cats = ['Усі програми', ...new Set(state.programs.map(p=>p.category).filter(Boolean))];
    $("#categoryFilters").innerHTML=cats.map((c,i)=>`<button class="category-chip ${i?'':'active'}" data-category="${safe(c)}">${safe(i?c:label('allPrograms',c))}</button>`).join('');
    const formats=[...new Set(state.programs.map(p=>p.format).filter(Boolean))];
    $("#formatFilter").innerHTML='<option value="">'+safe(label("allFormats","Усі формати"))+'</option>'+formats.map(f=>`<option>${safe(f)}</option>`).join('');
    $("#statPrograms").textContent = state.programs.length;
    render();
    window.DPU_EFFECTS?.numbers();
    // A page may stay open through midnight in Kyiv. Never advertise an expired intake.
    const refreshOpen=()=>{
      if(document.hidden)return;
      grid.querySelectorAll('[data-intake]').forEach(badge=>{
        const p=state.programs.find(item=>String(item.id)===badge.dataset.intake);
        if(!p||!registration(p))badge.remove();
      });
    };
    if(state.programs.some(p=>p.dates&&registration(p))){
      document.addEventListener('visibilitychange',refreshOpen);
      setInterval(refreshOpen,60000);
    }
  }

  const showDate=s=>s.split('-').reverse().join('.');
  function registration(p){
    if(!config.googleFormUrl)return false;
    if(!p.dates)return true;
    return !p.dates.closed&&new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Kyiv'})<=p.dates.close;
  }
  function calendar(p){
    const d=p.dates;
    if(!d)return '';
    return `<div class="course-calendar"><span>Навчання <b>${safe(showDate(d.from))} — ${safe(showDate(d.to))}</b></span><span>${d.closed?'Реєстрацію завершено <b>'+safe(showDate(d.close))+'</b>':'Реєстрація до <b>'+safe(showDate(d.close))+'</b> включно'}</span></div>`;
  }
  function cost(p) {
    const amount = window.DPU_UI?.money(p.price);
    return amount ? '<span class="cost">'+safe(amount)+'</span>' : '';
  }
  function render() {
    const filtered = state.programs.filter(p => {
      const normalize = value => String(value ?? "").toLocaleLowerCase("uk").replace(/[’ʼ`]/g, "'").normalize("NFC");
      const haystack = normalize([p.title,p.category,p.description,p.audience,p.results,p.id].join(" "));
      return (state.category === "Усі програми" || p.category === state.category)
        && (!state.format || p.format === state.format)
        && (!state.query || normalize(state.query).split(/\s+/).every(word => haystack.includes(word)));
    });
    $("#visibleCount").textContent = filtered.length;
    if (!state.programs.length) {
      for(const id of ["#catalogTools","#catalogCount","#catalogIntro","#categoryFilters","#dataNote"]) {
        const element=$(id); if(element) element.hidden=true;
      }
      grid.innerHTML='<div class="intake-closed"><div><h3>'+safe(label("emptyName","Набір наразі закрито"))+'</h3><p>'+safe(label("emptyText","Тут з’являться програми, коли Центр відкриє реєстрацію. Якщо ви вже подали заявку, перевірте її у своєму кабінеті."))+'</p></div><a class="button button-primary" href="/portal">'+safe(label("emptyCta","Кабінет слухача"))+' <span>→</span></a></div>';
      return;
    }
    if (!filtered.length) {
      grid.innerHTML = '<div class="empty-state"><span>⌕</span><h3>За вашим запитом нічого не знайдено</h3><p>Спробуйте змінити пошуковий запит або фільтри.</p><button class="reset-button" id="resetFilters">Скинути фільтри</button></div>';
      $("#resetFilters").addEventListener("click", resetFilters);
      return;
    }
    grid.innerHTML = filtered.map((p, index) => `
      <article class="program-card">
        ${window.DPU_UI?.cover(p.cover,p.title)||""}<div class="card-topline"><span class="card-category">${safe(p.category || "Навчальна програма")}</span>${String(p.featured).toLowerCase() === "true" || p.featured === true ? '<span class="featured-label">'+safe(label("recommended","РЕКОМЕНДОВАНО"))+'</span>' : ""}</div>
        ${registration(p)?'<span class="fx-open" data-intake="'+safe(p.id)+'">Реєстрацію відкрито</span>':''}
        <h3>${safe(p.title)}</h3>
        <p class="card-description">${safe(p.shortDescription || p.description || "Детальна інформація про програму доступна на сторінці навчання.")}</p>
        ${calendar(p)}<div class="card-meta"><span><b>◷</b> ${safe(p.hours || "Уточнюється")}</span><span><b>▤</b> ${safe(p.format || "Уточнюється")}</span>${cost(p)}</div>
        <div class="card-bottom"><button class="card-link" data-open="${safe(p.id)}">${safe(label('cardMore','Детальніше'))} <span>↗</span></button><span class="card-index">${String(index+1).padStart(2,"0")}</span></div>
      </article>`).join("");
    grid.querySelectorAll("[data-open]").forEach(button => button.addEventListener("click", () => openProgram(button.dataset.open)));
  }

  function openProgram(id) {
    const p = state.programs.find(item => String(item.id) === String(id));
    if (!p) return;
    state.selected = p;
    $("#modalCategory").textContent = p.category || "НАВЧАЛЬНА ПРОГРАМА";
    $("#modalTitle").textContent = p.title || "Навчальна програма";
    $("#modalMeta").innerHTML = `<span>◷ ${safe(p.hours || "Уточнюється")}</span><span>▤ ${safe(p.format || "Уточнюється")}</span>${cost(p)}${calendar(p)}`;
    if($("#coursePhoto"))$("#coursePhoto").innerHTML=window.DPU_UI?.cover(p.cover,p.title)||"";
    $("#modalDescription").textContent = p.description || "Опис програми буде додано.";
    $("#modalAudience").textContent = p.audience || "Інформація уточнюється.";
    $("#modalResults").textContent = p.results || "Інформація уточнюється.";
    $("#modalAudienceWrap").hidden = !p.audience;
    $("#modalResultsWrap").hidden = !p.results;
    if($("#publicMaterials"))$("#publicMaterials").innerHTML=window.DPU_UI?.resources(p.materials)||"";
    $("#modalRegister").disabled = !registration(p);
    $("#modalRegister").textContent = registration(p) ? label("register","Зареєструватися →") : label("closed","Реєстрація закрита");
    showModal("programModal");
  }

  async function openRegistration(program) {
    const p = program || state.selected;
    if (!p||!registration(p)) {if(p)openProgram(p.id);return;}
    // Even undated programs open the same shared form. Always verify its current list.
    const button=$("#modalRegister");button.disabled=true;button.textContent='Перевіряємо набір…';
    try{
      const res=await fetch('/api/catalog',{cache:'no-store',signal:AbortSignal.timeout(15000)});
      const latest=await res.json(),fresh=latest.programs?.find(x=>x.id===p.id);
      if(state.selected!==p||!$('#programModal').classList.contains('is-open'))return;
      if(!res.ok||!latest.googleFormUrl||!fresh||JSON.stringify(fresh.dates)!==JSON.stringify(p.dates)||fresh.title!==p.title||fresh.price!==p.price||!registration(fresh)){
        button.textContent='Набір змінився. Оновіть сторінку';return;
      }
      config.googleFormUrl=latest.googleFormUrl;config.entry=latest.entry;
      button.disabled=false;button.textContent=label('register','Зареєструватися →');
    }catch{button.textContent='Перевірити ще раз';button.disabled=false;return;}
    const url = new URL(config.googleFormUrl);
    if (url.origin!=="https://docs.google.com" || !url.pathname.startsWith('/forms/')) return;
    if (config.entry) url.searchParams.set(config.entry,p.title);
    $("#registrationProgramName").textContent = p.title;
    const external = $("#externalFormLink");
    external.href = url.href;
    external.hidden = false;
    url.searchParams.set("embedded","true");
    $("#googleFormFrame").src=url.href;
    $("#formFallback").hidden = true;
    hideModal("programModal");
    showModal("registrationModal");
  }

  function showModal(id) {
    const el = document.getElementById(id);
    el.classList.add("is-open"); el.setAttribute("aria-hidden","false");
    document.body.classList.add("modal-open");
    const close = el.querySelector(".modal-close"); if (close) close.focus();
  }
  function hideModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove("is-open"); el.setAttribute("aria-hidden","true");
    if (!document.querySelector(".modal-backdrop.is-open")) document.body.classList.remove("modal-open");
    if (id === "programModal" && $("#publicMaterials")) $("#publicMaterials").innerHTML="";
    if (id === "registrationModal") $("#googleFormFrame").src = "about:blank";
  }
  function resetFilters() {
    state.category = "Усі програми"; state.format = ""; state.query = "";
    $("#searchInput").value = ""; $("#formatFilter").value = "";
    document.querySelectorAll(".category-chip").forEach(b => b.classList.toggle("active", b.dataset.category === state.category));
    render();
  }

  $("#searchInput").addEventListener("input", e => {state.query=e.target.value.trim();render();});
  $("#formatFilter").addEventListener("change", e => {state.format=e.target.value;render();});
  $("#categoryFilters").addEventListener("click", e => {
    const button = e.target.closest("[data-category]"); if (!button) return;
    state.category = button.dataset.category;
    document.querySelectorAll(".category-chip").forEach(b => b.classList.toggle("active", b === button));
    render();
  });
  $("#modalRegister").addEventListener("click", () => openRegistration(state.selected));
  document.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => hideModal(b.dataset.close)));
  document.querySelectorAll(".modal-backdrop").forEach(backdrop => backdrop.addEventListener("click", e => {if(e.target===backdrop) hideModal(backdrop.id);}));
  document.addEventListener("keydown", e => {if(e.key==="Escape") document.querySelectorAll(".modal-backdrop.is-open").forEach(m=>hideModal(m.id));});
  $("#menuToggle").addEventListener("click", () => {
    const nav = $("#mainNav"); const open = nav.classList.toggle("nav-open");
    $("#menuToggle").setAttribute("aria-expanded", String(open));
  });
  $("#mainNav").addEventListener("click", () => { $("#mainNav").classList.remove("nav-open"); $("#menuToggle").setAttribute("aria-expanded", "false"); });
  document.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && !document.querySelector(".modal-backdrop.is-open")) { e.preventDefault(); $("#searchInput").focus(); } });
  $("#year").textContent = new Date().getFullYear();
  loadPrograms();
})();
