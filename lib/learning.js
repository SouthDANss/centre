'use strict';
const {randomUUID}=require('node:crypto');
const {fail}=require('./identity');
const {hash,text,choice}=require('./model');
const {day}=require('./early-start');
const store=require('./learning-store');
const cert=require('./certificate');
const {integer}=cert;
const {timing,progress,topics,answerSet,grade,snapshot,instant}=require('./study-rules');
const outline=(db,scope)=>db.events.findLast(e=>e.kind==='topics'&&e.intake===scope?.id);
const attempt=(p,q,s)=>['attempt',p.key,q.quiz,s.used];
const conflict=()=>fail(409,'Дані змінилися. Оновіть сторінку, щоб побачити актуальний стан.');
const denied=()=>fail(403,'Доступ до цього навчання не надано.');
const latest=(db,id)=>db.events.findLast(e=>e.kind==='template'&&e.course===id);
const issued=db=>db.events.filter(e=>e.kind==='certificate');
const dateOf=()=>day(Date.now());
const testsFor=(db,scope)=>db.tests.filter(q=>q.intake===scope.id);
// Keep the original questions, grading and timer for sessions already in progress.
function versionFor(db,p,q){
  const last=db.events.findLast(e=>e.key===p.key&&e.quiz===q.quiz&&(e.kind==='start'||e.kind==='answer'));
  if(last?.kind!=='start'||last.rev===q.id)return q;
  const saved=db.events.find(e=>e.kind==='quiz'&&e.id===last.rev&&e.quiz===q.quiz);
  return saved||q;
}
function quiz(input,scope,course,old){
  if(!Array.isArray(input.questions)||!input.questions.length||input.questions.length>100)fail(400,'Додайте від 1 до 100 запитань.');
  const questions=input.questions.map(v=>{
    if(!Array.isArray(v?.options)||v.options.length<2||v.options.length>5)fail(400,'Потрібно від 2 до 5 варіантів відповіді.');
    const options=v.options.map(s=>text(s,600,true));
    if(new Set(options.map(s=>s.toLowerCase())).size!==options.length)fail(400,'Варіанти відповідей мають відрізнятись.');
    return {prompt:text(v.prompt,1500,true),options,key:integer(v.key,0,options.length-1),note:text(v.note,700)};
  });
  return {kind:'quiz',id:randomUUID(),quiz:old?.quiz||randomUUID(),course,intake:scope.id,title:text(input.title,160,true),
    ...timing(input,scope,old),limit:integer(input.limit,0,100),threshold:integer(input.threshold,0,100),
    state:choice(input.state,['draft','published']),questions};
}
async function settle(db,b,admin,now){
  if(!db.events.some(e=>e.kind==='start'))return;
  const rows=[],seen=new Set();
  for(const p of db.people){
    if(seen.has(p.key)||admin&&(p.course!==b.course||p.scope.id!==b.intake))continue;
    seen.add(p.key);
    for(const latestQuiz of testsFor(db,p.scope)){
      const q=versionFor(db,p,latestQuiz);
      if(q.state!=='published')continue;
      const s=progress(db,p,q,now);
      if(!s.session||s.expires>now)continue;
      rows.push({event:grade(p,q,snapshot(db,q,s),s.expires,true),lock:attempt(p,q,s)});
    }
  }
  await store.settle(db,rows);
}
function status(db,p,today,now=Date.now()){
  const open=today>=p.scope.to;
  const issuedCert=issued(db).find(c=>c.key===p.key);
  const tests=[];
  for(const latestQuiz of testsFor(db,p.scope)){
    const q=versionFor(db,p,latestQuiz);
    if(q.state!=='published')continue;
    const stats=progress(db,p,q,now);
    if(!stats.visible)continue;
    const result={quiz:q.quiz,rev:q.id,title:q.title,count:q.questions.length,threshold:q.threshold,...stats};
    if(stats.open&&!stats.passed&&!stats.blocked&&!issuedCert&&(!(stats.minutes||stats.until)||stats.session)){
      result.questions=q.questions.map(({prompt,options})=>({prompt,options}));
      if(stats.session)result.draft=snapshot(db,q,stats);
    }
    tests.push(result);
  }
  const complete=open&&tests.length>0&&tests.every(t=>t.passed);
  return {app:p.app,starts:p.scope.from,opens:p.scope.to,finalDay:instant(p.scope.to+'T00:00'),open,tests,complete,now,topics:outline(db,p.scope)?.topics||[],
    ready:complete&&!issuedCert&&!!latest(db,p.course)?.active,
    certificate:issuedCert&&{id:issuedCert.id,number:issuedCert.number,date:issuedCert.date}};
}
function dashboard(db,course,scope){
  const tests=scope?testsFor(db,scope):[];
  const template=latest(db,course);
  const registry=issued(db).filter(e=>e.course===course&&e.intake===scope?.id);
  const students=db.people.filter(p=>p.course===course&&p.scope.id===scope?.id)
    .map(p=>({app:p.app,name:p.name,tests:tests.map(q=>progress(db,p,versionFor(db,p,q))),number:registry.find(c=>c.key===p.key)?.number}));
  const content=outline(db,scope);
  const unassigned=db.unassigned.filter(p=>p.course===course);
  return {tests,students,unassigned,topics:content?.topics||[],topicRev:content?.id||'',template,registry:registry.map(({id,name,number,date,passed})=>({id,name,number,date,passed})),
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
  if(b.action==='topics'){
    const prior=outline(db,scope);
    if((prior?.id||'')!==b.rev)conflict();
    const event={kind:'topics',intake:scope.id,course:c.id,id:randomUUID(),topics:topics(b.topics)};
    await store.save(db,event,[['topics',scope.id,b.rev]]);
    return {ok:true};
  }
  if(b.action==='bind'){
    const person=db.unassigned.find(p=>p.app===b.app&&p.course===c.id&&p.binding===b.binding);
    if(!person)conflict();
    await store.save(db,{kind:'bind',binding:person.binding,intake:scope.id,id:randomUUID()},[['bind',person.binding]]);
    return {ok:true};
  }
  const q=testsFor(db,scope).find(q=>q.quiz===b.quiz);
  if(b.action==='quiz'){
    if(b.quiz&&(!q||q.id!==b.rev))conflict();
    if(q&&b.state==='draft'&&db.people.some(p=>p.scope.id===scope.id&&progress(db,p,versionFor(db,p,q)).session))
      fail(409,'Спроба з відліком часу ще триває. Зняти тест з публікації можна після її завершення.');
    const event=quiz(b,scope,c.id,q);
    await store.save(db,event,[['quiz',event.quiz,q?.id||'new']]);
    return {ok:true};
  }
  if(['extra','access'].includes(b.action)){
    const p=db.people.find(p=>p.app===b.app&&p.course===c.id&&p.scope.id===scope.id);
    if(!p||!q||q.id!==b.rev)conflict();
    const s=progress(db,p,versionFor(db,p,q));
    if(b.action==='access'){
      if(q.state!=='published'||s.accessRev!==b.accessRev||typeof b.enabled!=='boolean'||b.enabled===s.personal||
          s.passed||issued(db).some(e=>e.key===p.key))conflict();
      if(s.session)fail(409,'Слухач уже проходить тест. Дочекайтеся завершення спроби.');
      const event={kind:'access',id:randomUUID(),at:Date.now(),key:p.key,quiz:q.quiz,enabled:b.enabled};
      await store.save(db,event,[['access',p.key,q.quiz,s.accessRev]]);
      return {ok:true};
    }
    if(!s.blocked||s.passed||s.extra!==b.extra)conflict();
    await store.save(db,{kind:'extra',key:p.key,quiz:q.quiz,id:randomUUID()},[['extra',p.key,q.quiz,s.extra]]);
    return {ok:true};
  }
  fail(400,'Невідома дія.');
}
async function learn(db,b,now=Date.now()){
  const today=day(now);
  if(b.action==='mine')return {programs:db.programs,canAdmin:db.canAdmin,items:db.people.map(p=>status(db,p,today,now))};
  const p=db.people.find(p=>p.app===b.app);
  if(!p)denied();
  const state=status(db,p,today,now);
  if(state.certificate)return state;
  if(b.action==='issue'){
    if(!state.open)fail(403,'Видача доступна з останнього дня навчання.');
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
  if(b.action==='answer'&&b.used+1===info.used&&info.history.at(-1)?.expired){
    return {...state,result:{...info.history.at(-1),notes:[]}};
  }
  if(!info.open)fail(403,'Тестування зараз недоступне. Перевірте час відкриття та кінцевий термін.');
  if(info.passed||info.used!==b.used||info.rev!==b.rev||info.blocked)conflict();
  const q=db.events.find(e=>e.kind==='quiz'&&e.quiz===b.quiz&&e.id===info.rev);
  if(b.action==='start'){
    if(info.session||!info.minutes&&!info.until)return {...state,now:Date.now()};
    const expires=Math.min(info.until||Infinity,info.minutes?now+info.minutes*60000:Infinity);
    const event={kind:'start',id:randomUUID(),key:p.key,app:p.app,quiz:q.quiz,rev:q.id,used:info.used,at:now,expires};
    await store.save(db,event,[['start',p.key,q.id,info.used]]);
    db.events.push(event);
    return status(db,p,today);
  }
  if((info.minutes||info.until)&&(!info.session||info.session!==b.session))conflict();
  if(b.action==='draft'){
    if(!info.session)conflict();
    const answers=answerSet(q,b.answers,true);
    if(JSON.stringify(info.draft)!==JSON.stringify(answers)){
      await store.save(db,{kind:'draft',id:randomUUID(),session:info.session,at:now,answers},[]);
    }
    return {ok:true,now:Date.now()};
  }
  const answers=answerSet(q,b.answers,false);
  const event=grade(p,q,answers,now);
  await store.save(db,event,[attempt(p,q,info)]);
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
  const learner=['mine','start','draft','answer','issue','pdf'];
  choice(b.action,['dashboard','background','template','preview','quiz','extra','topics','access','bind','adminPdf',...learner]);
  const admin=!learner.includes(b.action);
  const received=Date.now();
  for(let i=0;;i++){
    const db=await store.load(user,admin);
    if(['pdf','adminPdf'].includes(b.action)){
      const doc=issued(db).find(e=>e.id===b.id);
      if(!doc||!admin&&!db.people.some(p=>p.key===doc.key))denied();
      const t=db.events.find(e=>e.kind==='template'&&e.id===doc.template);
      return cert.pdf(t,doc,await store.image(db,t.image));
    }
    try{
      const now=['answer','draft','start'].includes(b.action)?received:Date.now();
      await settle(db,b,admin,now);
      return await (admin?manage(db,b):learn(db,b,now));
    }
    catch(error){
      // Re-read after a lost response or competing allocation. Never reuse a stale serial.
      if(!error.retryLearning||!['issue','start','mine','dashboard','answer'].includes(b.action)||i>=3)throw error;
      await new Promise(resolve=>setTimeout(resolve,60+Math.random()*300*(i+1)));
    }
  }
}
module.exports={run};
