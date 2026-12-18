// Дані з’являються автоматично після налаштування Production у Vercel.
// Відповідь містить лише публічні поля. Ідентифікатор приватної таблиці лишається на сервері.
window.DPU_CONFIG_READY = (async () => {
  try {
    const response=await fetch('/api/catalog',{signal:AbortSignal.timeout?.(20000),headers:{Accept:'application/json'}});
    if (response.status===404 && ['localhost','127.0.0.1'].includes(location.hostname)) return {demo:true};
    if (!response.ok) throw Error();
    const cfg=await response.json();
    if (!cfg.demo && (!cfg.firebase?.apiKey || !Array.isArray(cfg.programs))) throw Error();
    return cfg;
  } catch (_) { return {unavailable:true}; }
})();
