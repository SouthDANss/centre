'use strict';
const {createHash,createHmac,randomUUID,randomInt,timingSafeEqual}=require('node:crypto');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const {fail}=require('./identity');
const {text,price,mail}=require('./model');
const archive=require('../offers/versions.json');
const sha=x=>createHash('sha256').update(x).digest('hex');
const hash=x=>sha(JSON.stringify(x));
const stamp=()=>new Date().toISOString();
const start=require('./early-start');
const {day}=start;
const draft={id:'draft-20261219',label:'Проєкт від 19.12.2026',sha256:'7f0f28ed1dd43f56ffa2535c1616e1ddaf075ec12df15508f6178101c9878895'};
function draftOpen(){return !current() && process.env.DPU_CONTRACT_SECRET?.length>=32 && process.env.DPU_DRAFTS!=='off';}
const sample={id:'demo',label:'Навчальний зразок',demo:true,terms:[
  'Це технічна перевірка сервісу. Договір не укладається. Кошти не переказуються.',
  'Учасник перевіряє назву заходу, тривалість і умовну ціну. Після введення коду тестова скринька отримує приклад заяви, умов і рахунку. Жодне повідомлення не виходить за межі кабінету.',
  'Усі особи, номери та платіжні дані у зразку вигадані. Цей документ не передбачає зарахування на навчання чи видачі сертифіката.'
]};
sample.sha256=hash(sample.terms);
function asset(v,ext='pdf'){
  const file=readFileSync(path.join(process.cwd(),'offers',v.id+'.'+ext));
  if(sha(file)!==(ext==='pdf'?v.sha256:v.signatureHash))throw Error('Offer file mismatch');
  return file;
}
function validateArchive(){
  const ids=new Set(['demo',draft.id]);
  asset(draft);
  for(const v of archive){
    if(!/^[a-z0-9-]{1,50}$/.test(v.id)||ids.has(v.id)||!v.order||!v.label||!Number.isFinite(Date.parse(v.effective)))throw Error('Invalid edition');
    ids.add(v.id);
    if(!asset(v).subarray(0,5).equals(Buffer.from('%PDF-'))||!asset(v,'p7s').length)throw Error('Missing signed documents');
  }
}
function current(){
  return archive.filter(v=>Date.parse(v.effective)<=Date.now()).sort((a,b)=>Date.parse(b.effective)-Date.parse(a.effective))[0];
}
function ready(){
  return Boolean(current() && process.env.DPU_SIGNING_EDITION===current().id &&
    process.env.DPU_CONTRACT_SECRET?.length>=32 && process.env.RESEND_API_KEY && process.env.DPU_MAIL_FROM);
}
function edition(d){
  const v=d.demo?sample:d.draft&&d.edition.id===draft.id?draft:archive.find(a=>a.id===d.edition.id);
  if(!v||v.sha256!==d.edition.sha256||v.signatureHash!==d.edition.signatureHash)fail(409,'Не вдалося перевірити редакцію оферти.');
  return v;
}
function publicInfo(){
  return {draft:!current()?draft:undefined,preliminary:!!draftOpen(),current:current()?.id||null,versions:archive.filter(v=>Date.parse(v.effective)<=Date.now()).reverse(),enabled:ready()};
}
function validDate(s){
  if(!/^\d{4}-\d\d-\d\d$/.test(s)||!Number.isFinite(Date.parse(s))||new Date(s).toISOString().slice(0,10)!==s) fail(400,'Перевірте дату.');
  return s;
}
function eligible(a){
  return a && a.ApplicationID && a.Email && a.FullName && !a.InvoiceNumber && !a.InvoiceDetails && !a.InvoiceUrl &&
    !/^(сплачено|оплачено|безоплатно|не потребує оплати)$/i.test(a.PaymentStatus)&&a.EnrollmentStatus!=='Відхилено';
}
function create(user,a,p,b,demo=false,revision=0){
  const preliminary=!demo&&b.preliminary===true;
  const v=demo?sample:preliminary?draft:current();
  if(!demo){
    if(preliminary?!draftOpen():!ready())fail(409,'Укладення договорів поки вимкнене.');
    if(!eligible(a)||!p||!require('./intake').listed(p)||b.individual!==true)fail(409,'Виберіть активну платну програму та підтвердьте власну оплату слухачем.');
    asset(v);if(!preliminary)asset(v,'p7s');
  }
  const id=demo?'test-'+randomUUID():(preliminary?'draft-':'individual-')+sha(revision?JSON.stringify([a.ApplicationID,revision]):a.ApplicationID).slice(0,32);
  const today=day(Date.now()), from=validDate(b.from),to=validDate(b.to),due=validDate(b.due),until=validDate(b.until);
  if(until<today||until>due||due>=from||from>to)fail(400,'Перевірте послідовність дат. Строк оплати має завершитися до початку навчання.');
  const amount=price(p.price,true);
  if(a.Amount && price(a.Amount)!==amount)fail(409,'Сума заявки не збігається з ціною програми.');
  const terms={id,application:a.ApplicationID,edition:{id:v.id,label:v.label,sha256:v.sha256,signatureHash:v.signatureHash||undefined},
    name:text(a.FullName,250,true),email:mail(a.Email),phone:text(a.Phone,60),course:text(p.title,350,true),program:p.id,
    format:text(p.format,100,true),hours:text(p.hours,120,true),from,to,due,until,amount,location:text(b.location,400,true),
    conditions:text(b.conditions,1200,true),certificate:text(b.certificate,350,true),details:preliminary?'':text(b.details,3500,true),
    purpose:preliminary?'':text(b.purpose,900,true),...(b.intake?{intake:b.intake}:{})};
  return {id,demo,draft:preliminary,terms,edition:terms.edition,uid:a.FirebaseUID||'',by:user.email,created:stamp(),history:[]};
}
function example(user,offset=21){
  if(![7,14,21].includes(offset))fail(400,'Невідомий сценарій.');
  const date=n=>new Date(Date.parse(day(Date.now()))+n*86400000).toISOString().slice(0,10);
  return create(user,{ApplicationID:'TEST',Email:'listener@example.invalid',FullName:'Зразкова Олена Тестова',Phone:'—'},
    {title:'Основи цифрової грамотності • приклад',id:'example',price:'700',format:'Дистанційна',hours:'12 годин'},
    {from:date(offset),to:date(offset+2),due:date(offset-1),until:date(offset-2),location:'Демонстраційна навчальна кімната',
      conditions:'Виконати навчальну вправу.',certificate:'Тестовий зразок без видачі сертифіката',
      details:'Банківські реквізити відсутні. НЕ ОПЛАЧУВАТИ.',purpose:'Перевірка формування рахунку'},true);
}
function access(d,user,admin){
  return d.demo?admin&&d.by===user.email:admin||(d.terms.email===user.email&&(!d.uid||d.uid===user.uid));
}

function visible(d,payment){
  const timing=start.windowFor(d.terms.from);
  const pending=d.challenge?.expires>Date.now()&&start.applies(d.challenge.choice,d.terms.from);
  return {id:d.id,demo:d.demo,draft:d.draft,automatic:!!d.auto,updated:!!d.updated,terms:d.terms,created:d.created,
    early:d.signed?d.signed.early:timing.required,timing:d.signed?undefined:timing,
    expired:day(Date.now())>d.terms.until,preference:d.preference,
    pending:pending?d.challenge.choice:undefined,cancelled:d.cancelled,
    signed:d.signed,expires:pending?d.challenge.expires:undefined,delivery:d.delivery,payment,dispatch:d.dispatch,
    inbox:d.demo?d.inbox:undefined,history:d.history};
}
function preference(d,u,b){
  if(d.cancelled||d.signed||!access(d,u,!!d.demo)||(!d.draft&&b.later!==true)||d.draft&&!draftOpen())
    fail(409,'Вибір недоступний.');
  const now=Date.now();
  if(day(now)>d.terms.until||b.termsHash!==hash(d.terms))fail(409,'Перевірте дату та умови заяви.');
  if(b.later===true){
    if(!start.windowFor(d.terms.from,now).required)fail(409,'Оновіть заяву.');
    d.preference={status:'later',from:d.terms.from,at:new Date(now).toISOString()};
  }else{
    if(b.individual!==true)fail(400,'Підтвердьте оплату за себе.');
    d.preference=start.recordChoice(d,b,now);
  }
  d.preference.uid=u.uid;
  d.preference.termsHash=b.termsHash;
  delete d.challenge;delete d.inbox;
}
function check(d,u){
  if(d.draft||d.preference?.status==='later')fail(409,'Проєкт або запит на іншу дату не можна підписати.');
  if(d.cancelled||d.signed||(!d.demo&&!access(d,u,false)))fail(409,'Ця заява недоступна для підписання.');
  if(!d.demo&&(!ready()||edition(d).id!==current().id))fail(409,'Прийняття цієї редакції припинено.');
  if(day(Date.now())>d.terms.until)fail(410,'Строк прийняття закінчився.');
}
function digest(d,c,code){
  return createHmac('sha256',d.demo?'demo-only':process.env.DPU_CONTRACT_SECRET).update([d.id,c.nonce,c.uid,c.hash,code].join('|')).digest('hex');
}
function issue(d,u,b){
  check(d,u);
  if(b.accept!==true||b.individual!==true)fail(400,'Перевірте умови та підтвердження.');
  if(b.termsHash!==hash(d.terms))fail(409,'Умови змінилися. Відкрийте заяву заново.');
  const now=Date.now();
  const choice=start.recordChoice(d,b,now);
  if(d.challenge?.sent>now-60000||d.history.filter(x=>x.type==='code'&&Date.parse(x.at)>now-3600000).length>=5)fail(429,'Зачекайте хвилину між запитами. Доступно до 5 кодів на годину.');
  const code=String(randomInt(100000,1000000));
  const c={uid:u.uid,nonce:randomUUID(),sent:now,expires:now+600000,tries:0,choice,hash:hash([d.terms,choice])};
  c.proof=digest(d,c,code);
  d.challenge=c;
  if(d.demo)d.inbox={code,at:stamp()};
  return code;
}
function accept(d,u,code){
  check(d,u);
  const c=d.challenge;
  if(!c||c.uid!==u.uid||c.expires<=Date.now()||c.tries>=5||!start.applies(c.choice,d.terms.from)||c.hash!==hash([d.terms,c.choice]))fail(410,'Запитайте новий код.');
  if(!/^\d{6}$/.test(String(code))||!timingSafeEqual(Buffer.from(c.proof,'hex'),Buffer.from(digest(d,c,code),'hex'))){
    c.tries++;return false;
  }
  const at=stamp(),number=(d.demo?'TEST':'CPR')+'-'+day(Date.now()).slice(0,4)+'-'+d.id.split('-')[1].slice(0,12).toUpperCase();
  d.uid=u.uid;
  d.signed={number,at,early:c.choice.required,choice:c.choice,proof:c.proof,nonce:c.nonce,hash:c.hash,sent:c.sent,uid:u.uid,method:'Електронний підпис одноразовим ідентифікатором',individual:true};
  delete d.challenge;delete d.inbox;
  d.delivery='pending';
  return true;
}
module.exports={draft,draftOpen,preference,validateArchive,asset,sample,ready,current,edition,publicInfo,hash,sha,eligible,create,example,access,visible,issue,accept,stamp,day};
