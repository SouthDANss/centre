(() => {
  "use strict";

  const config = window.DPU_SITE_CONFIG || {};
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
  const isConfigured = (url) => typeof url === "string" && /^https:\/\/script\.google\.com\/macros\/s\//.test(url);

  async function loadPrograms() {
    const endpoint = config.appsScriptUrl;
    if (isConfigured(endpoint)) {
      try {
        const payload = await loadJsonp(endpoint);
        const list = Array.isArray(payload) ? payload : payload.programs;
        if (!Array.isArray(list)) throw new Error(payload.message || "Неправильний формат відповіді");
        state.programs = list.filter(p => String(p.status || "active").toLowerCase() !== "hidden" && String(p.status || "active").toLowerCase() !== "архів");
        $("#dataNote").textContent = "Каталог синхронізовано з Google Sheets.";
      } catch (error) {
        state.programs = samplePrograms;
        $("#dataNote").textContent = "Не вдалося завантажити Google Sheets. Показано демонстраційні програми. Перевірте налаштування Apps Script.";
        console.error(error);
      }
    } else {
      state.programs = samplePrograms;
      $("#dataNote").textContent = "Демонстраційний каталог. Щоб показувати ваші програми, підключіть Google Sheets у файлі config.js.";
    }
    render();
  }


  // JSONP використовується замість fetch, щоб уникнути CORS-обмежень Apps Script.
  function loadJsonp(endpoint) {
    return new Promise((resolve, reject) => {
      const callbackName = "dpuCatalogCallback";
      const script = document.createElement("script");
      const timeout = window.setTimeout(() => finish(new Error("Час очікування Google Apps Script вичерпано")), 15000);
      function cleanup() {
        window.clearTimeout(timeout);
        script.remove();
        try { delete window[callbackName]; } catch (_) { window[callbackName] = undefined; }
      }
      function finish(error, data) {
        cleanup();
        if (error) reject(error); else resolve(data);
      }
      window[callbackName] = data => finish(null, data);
      script.onerror = () => finish(new Error("Помилка завантаження Google Apps Script"));
      script.src = endpoint + (endpoint.includes("?") ? "&" : "?") + "callback=" + callbackName + "&_=" + Date.now();
      document.head.appendChild(script);
    });
  }

  function render() {
    const filtered = state.programs.filter(p => {
      const haystack = [p.title,p.category,p.description,p.audience].join(" ").toLocaleLowerCase("uk");
      return (state.category === "Усі програми" || p.category === state.category)
        && (!state.format || p.format === state.format)
        && (!state.query || haystack.includes(state.query.toLocaleLowerCase("uk")));
    });
    $("#visibleCount").textContent = filtered.length;
    $("#statPrograms").textContent = state.programs.length;
    if (!filtered.length) {
      grid.innerHTML = '<div class="empty-state"><span>⌕</span><h3>За вашим запитом нічого не знайдено</h3><p>Спробуйте змінити пошуковий запит або фільтри.</p><button class="reset-button" id="resetFilters">Скинути фільтри</button></div>';
      $("#resetFilters").addEventListener("click", resetFilters);
      return;
    }
    grid.innerHTML = filtered.map((p, index) => `
      <article class="program-card" style="--card-index:${index}">
        <div class="card-topline"><span class="card-category">${safe(p.category || "Навчальна програма")}</span>${String(p.featured).toLowerCase() === "true" || p.featured === true ? '<span class="featured-label">РЕКОМЕНДОВАНО</span>' : ""}</div>
        <h3>${safe(p.title)}</h3>
        <p class="card-description">${safe(p.shortDescription || p.description || "Детальна інформація про програму доступна на сторінці навчання.")}</p>
        <div class="card-meta"><span><b>◷</b> ${safe(p.hours || "Уточнюється")}</span><span><b>▤</b> ${safe(p.format || "Уточнюється")}</span></div>
        <div class="card-bottom"><button class="card-link" data-open="${safe(p.id)}">Детальніше <span>↗</span></button><span class="card-index">${String(index+1).padStart(2,"0")}</span></div>
      </article>`).join("");
    grid.querySelectorAll("[data-open]").forEach(button => button.addEventListener("click", () => openProgram(button.dataset.open)));
  }

  function openProgram(id) {
    const p = state.programs.find(item => String(item.id) === String(id));
    if (!p) return;
    state.selected = p;
    $("#modalCategory").textContent = p.category || "НАВЧАЛЬНА ПРОГРАМА";
    $("#modalTitle").textContent = p.title || "Навчальна програма";
    $("#modalMeta").innerHTML = `<span>◷ ${safe(p.hours || "Уточнюється")}</span><span>▤ ${safe(p.format || "Уточнюється")}</span>`;
    $("#modalDescription").textContent = p.description || "Опис програми буде додано.";
    $("#modalAudience").textContent = p.audience || "Інформація уточнюється.";
    $("#modalResults").textContent = p.results || "Інформація уточнюється.";
    $("#modalAudienceWrap").hidden = !p.audience;
    $("#modalResultsWrap").hidden = !p.results;
    showModal("programModal");
  }

  function openRegistration(program) {
    const p = program || state.selected;
    const url = (p && p.registrationUrl) || config.googleFormUrl || "";
    $("#registrationProgramName").textContent = p ? `Програма: ${p.title}` : "Заповніть форму, щоб надіслати заявку на навчання.";
    const iframe = $("#googleFormFrame");
    const fallback = $("#formFallback");
    const external = $("#externalFormLink");
    if (url && /^https:\/\/(docs\.google\.com\/forms\/|docs\.google\.com\/forms\/d\/e\/)/.test(url)) {
      iframe.src = url;
      iframe.hidden = false;
      fallback.hidden = true;
      external.href = url.replace("viewform?embedded=true", "viewform").replace("?embedded=true", "");
      external.hidden = false;
    } else {
      iframe.src = "about:blank";
      iframe.hidden = true;
      fallback.hidden = false;
      external.hidden = true;
    }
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
  $("#mainNav").querySelectorAll("a").forEach(a => a.addEventListener("click", () => $("#mainNav").classList.remove("nav-open")));
  $("#year").textContent = new Date().getFullYear();
  loadPrograms();
})();