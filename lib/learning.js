'use strict';
const {randomUUID}=require('node:crypto');
const {fail}=require('./identity');
const {hash,text,choice}=require('./model');
const {day}=require('./early-start');
const store=require('./learning-store');
const cert=require('./certificate');
const {integer}=cert;
const conflict=()=>fail(409,'Дані змінилися. Оновіть сторінку, щоб побачити актуальний стан.');
const denied=()=>fail(403,'Доступ до цього навчання не надано.');
const latest=(db,id)=>db.events.findLast(e=>e.kind==='template'&&e.course===id);
const issued=db=>db.events.filter(e=>e.kind==='certificate');
const dateOf=()=>day(Date.now());
const testsFor=(db,scope)=>db.tests.filter(q=>q.intake===scope.id);
function quiz(input,scope,course,old){
  if(!Array.isArray(input.questions)||!input.questions.length||input.questions.length>100)fail(400,'Додайте від 1 до 100 запитань.');
  const questions=input.questions.map(v=>{
    if(!Array.isArray(v?.options)||v.options.length<2||v.options.length>5)fail(400,'Потрібно від 2 до 5 варіантів відповіді.');
    const options=v.options.map(s=>text(s,600,true));
    if(new Set(options.map(s=>s.toLowerCase())).size!==options.length)fail(400,'Варіанти відповідей мають відрізнятись.');
    return {prompt:text(v.prompt,1500,true),options,key:integer(v.key,0,options.length-1),note:text(v.note,700)};
  });
  return {kind:'quiz',id:randomUUID(),quiz:old?.quiz||randomUUID(),course,intake:scope.id,title:text(input.title,160,true),
    limit:input.limit===0?0:integer(input.limit,2,100),threshold:integer(input.threshold,0,100),
    state:choice(input.state,['draft','published']),questions};
}
function progress(db,p,q){
  const history=db.events.filter(e=>e.key===p.key&&e.quiz===q.quiz);
  const records=history.filter(e=>e.kind==='answer');
  const extra=history.filter(e=>e.kind==='extra').length;
  const max=q.limit?q.limit+extra:0;
  const last=records.at(-1);
  return {used:records.length,extra,max,blocked:!!max&&records.length>=max,
    passed:last?.passed||false,score:last?.score,when:last?.when,correct:last?.correct,total:last?.total};
}
function status(db,p,today){
  const open=today>=p.scope.to;
  const issuedCert=issued(db).find(c=>c.key===p.key);
  const tests=testsFor(db,p.scope).filter(q=>q.state==='published').map(q=>{
    const stats=progress(db,p,q);
    const result={quiz:q.quiz,rev:q.id,title:q.title,count:q.questions.length,threshold:q.threshold,...stats};
    if(open&&!stats.passed&&!stats.blocked&&!issuedCert){
      result.questions=q.questions.map(({prompt,options})=>({prompt,options}));
    }
    return result;
  });
  const complete=open&&tests.length>0&&tests.every(t=>t.passed);
  return {app:p.app,opens:p.scope.to,open,tests,complete,
    ready:complete&&!issuedCert&&!!latest(db,p.course)?.active,
    certificate:issuedCert&&{id:issuedCert.id,number:issuedCert.number,date:issuedCert.date}};
}
function dashboard(db,course,scope){
  const tests=scope?testsFor(db,scope):[];
  const template=latest(db,course);
  const registry=issued(db).filter(e=>e.course===course&&e.intake===scope?.id);
  const students=db.people.filter(p=>p.course===course&&p.scope.id===scope?.id)
    .map(p=>({app:p.app,name:p.name,tests:tests.map(q=>progress(db,p,q)),number:registry.find(c=>c.key===p.key)?.number}));
  return {tests,students,template,registry:registry.map(({id,name,number,date,passed})=>({id,name,number,date,passed})),
    next:template&&nextNumber(db,template,dateOf()).number};
}
function nextNumber(db,t,date){
  const taken=issued(db);
  const normalize=s=>s.replace(/\s/g,'').toLowerCase();
  const series=normalize(cert.number(t,0,date));
  let serial=t.first;
  for(const e of taken)if(e.series===series)serial=Math.max(serial,e.serial+1);
  const used=new Set(taken.map(e=>normalize(e.number)));
  while(used.has(normalize(cert.number(t,serial,date))))serial++;
  return {series,serial,number:cert.number(t,serial,date)};
}
async function manage(db,b){
  const c=db.courses.find(c=>c.id&&c.id===b.course);
  if(!c)conflict();
  const scopes=c.intake?[c.intake,...(c.intake.previousIntakes||[])]:[];
  const scope=scopes.find(s=>s.id===b.intake);
  if(!scope&&scopes.length)conflict();
  if(b.action==='dashboard')return dashboard(db,c.id,scope);
  const old=latest(db,c.id);
  if(b.action==='background')return {jpg:old?await store.image(db,old.image):''};
  if(['template','preview'].includes(b.action)){
    if((old?.id||'')!==b.rev)conflict();
    const id=randomUUID();
    const t={kind:'template',id,course:c.id,...cert.layout(b,old?.dateFormat),image:b.jpg?id:old?.image};
    if(!t.image)fail(400,'Спочатку додайте зображення бланка.');
    if(b.jpg){await cert.validate(b.jpg);t.digest=hash(b.jpg);}
    if(b.action==='preview'){
      const date=t.basis==='end'&&scope?scope.to:dateOf();
      return cert.pdf(t,{name:'ЗРАЗОК • Ім’я та прізвище',date,number:nextNumber(db,t,date).number},b.jpg||await store.image(db,t.image));
    }
    await store.save(db,t,[['template',c.id,b.rev]],b.jpg);
    return {ok:true};
  }
  if(!scope)fail(400,'Спочатку вкажіть дати набору в розділі «Програми».');
  const q=testsFor(db,scope).find(q=>q.quiz===b.quiz);
  if(b.action==='quiz'){
    if(b.quiz&&(!q||q.id!==b.rev))conflict();
    const event=quiz(b,scope,c.id,q);
    await store.save(db,event,[['quiz',event.quiz,q?.id||'new']]);
    return {ok:true};
  }
  if(b.action==='extra'){
    const p=db.people.find(p=>p.app===b.app&&p.course===c.id&&p.scope.id===scope.id);
    if(!p||!q||q.id!==b.rev)conflict();
    const s=progress(db,p,q);
    if(!s.blocked||s.passed||s.extra!==b.extra)conflict();
    await store.save(db,{kind:'extra',key:p.key,quiz:q.quiz,id:randomUUID()},[['extra',p.key,q.quiz,s.extra]]);
    return {ok:true};
  }
  fail(400,'Невідома дія.');
}
async function learn(db,b){
  const today=dateOf();
  if(b.action==='mine')return {items:db.people.map(p=>status(db,p,today)).filter(r=>r.tests.length||r.certificate)};
  const p=db.people.find(p=>p.app===b.app);
  if(!p)denied();
  const state=status(db,p,today);
  if(!state.open)fail(403,'Тестування відкриється в останній день навчання.');
  if(state.certificate)return state;
  if(b.action==='issue'){
    if(!state.ready)fail(409,'Для видачі потрібні складені тести й активний шаблон.');
    const t=latest(db,p.course);
    const passed=state.tests.map(q=>q.when).sort().at(-1);
    const date=t.basis==='end'?p.scope.to:passed;
    const seq=nextNumber(db,t,date);
    const record={kind:'certificate',id:randomUUID(),key:p.key,app:p.app,template:t.id,course:p.course,
      intake:p.scope.id,tests:state.tests.map(q=>q.quiz),name:text(p.name,250,true).replace(/\s+/g,' '),
      passed,end:p.scope.to,date,...seq};
    await store.save(db,record,[['certificate',p.key],['serial',seq.series,seq.serial],['number',seq.number]]);
    db.events.push(record);
    return status(db,p,today);
  }
  const info=state.tests.find(q=>q.quiz===b.quiz);
  if(!info)denied();
  if(info.passed||info.used!==b.used||info.rev!==b.rev||info.blocked)conflict();
  const q=db.tests.find(q=>q.quiz===b.quiz);
  const answers=b.answers;
  if(!Array.isArray(answers)||answers.length!==q.questions.length||
    !q.questions.every((v,i)=>Number.isInteger(answers[i])&&answers[i]>=0&&answers[i]<v.options.length))
    fail(400,'Оберіть по одній відповіді на кожне запитання.');
  const total=q.questions.length;
  const correct=q.questions.filter((v,i)=>v.key===answers[i]).length;
  const event={kind:'answer',id:randomUUID(),key:p.key,app:p.app,quiz:q.quiz,rev:q.id,answers,when:today,correct,total,
    passed:correct*100>=total*q.threshold,score:Math.floor(100*correct/total)};
  await store.save(db,event,[['attempt',p.key,q.quiz,info.used]]);
  db.events.push(event);
  const notes=event.passed?q.questions.map((v,i)=>({prompt:v.prompt,right:v.options[v.key],correct:answers[i]===v.key,note:v.note})):[];
  let next=status(db,p,today);
  if(next.ready){
    // Complete the issue on the server even if the browser closes after sending.
    // The attempt is already durable. A later visit can retry issuance independently.
    try{
      const fresh=await store.load(db.user,false);
      next=await learn(fresh,{action:'issue',app:p.app});
    }catch{ /* The client also retries on ready, including after a concurrent allocation. */ }
  }
  return {...next,result:{...progress(db,p,q),notes}};
}
async function run(user,b){
  choice(b.action,['dashboard','background','template','preview','quiz','extra','mine','answer','issue','pdf','adminPdf']);
  const admin=!['mine','answer','issue','pdf'].includes(b.action);
  for(let i=0;;i++){
    const db=await store.load(user,admin);
    if(['pdf','adminPdf'].includes(b.action)){
      const doc=issued(db).find(e=>e.id===b.id);
      if(!doc||!admin&&!db.people.some(p=>p.key===doc.key))denied();
      const t=db.events.find(e=>e.kind==='template'&&e.id===doc.template);
      return cert.pdf(t,doc,await store.image(db,t.image));
    }
    try{return await (admin?manage(db,b):learn(db,b));}
    catch(error){
      // Re-read after a lost response or competing allocation. Never reuse a stale serial.
      if(!error.retryLearning||b.action!=='issue'||i>=3)throw error;
      await new Promise(resolve=>setTimeout(resolve,60+Math.random()*300*(i+1)));
    }
  }
}
module.exports={run};
