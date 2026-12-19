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
    const {versions,current,enabled}=await r.json();
    main.replaceChildren();previous.replaceChildren();
    if(current){
      el(main,'small',enabled?'ЧИННА РЕДАКЦІЯ':'ПІДПИСАННЯ ПРИЗУПИНЕНО');
      version(main,versions.find(v=>v.id===current));
    }else{
      el(main,'small','ПІДПИСАННЯ ЩЕ НЕ ВІДКРИТО');
      el(main,'h2','Оферта готується до публікації');
      el(main,'p','Після затвердження тут з’являться текст оферти, заява про приєднання та електронний підпис Університету. Поки що подавайте заявки на навчання через каталог.');
    }
    for(const v of versions)if(v.id!==current)version(previous,v);
    if(!previous.children.length)previous.textContent='Попередніх редакцій поки немає.';
  }catch{
    main.textContent='Не вдалося завантажити документи. Оновіть сторінку або зверніться до Центру.';
    previous.textContent='Архів тимчасово недоступний.';
  }
})();
