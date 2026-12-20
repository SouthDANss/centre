'use strict';
const {verifyUser,ApiError,fail}=require('../lib/identity');
const {permissions}=require('../lib/google');
const {price,roleFor}=require('../lib/model');
const {randomUUID}=require('node:crypto');
const intake=require('../lib/intake');
const ledger=require('../lib/ledger');
const ag=require('../lib/agreements');
const {documentFor}=require('../lib/contract-pdf');
const {deliver}=require('../lib/contract-mail');
function checkSource(db,d){
  if(d.demo)return;
  const a=ledger.application(db,d.terms.application);
  const p=db.courses.find(x=>x.id===a.ProgramID);
  if(!ag.eligible(a)||a.Email.toLowerCase()!==d.terms.email||a.FullName!==d.terms.name||a.Phone!==d.terms.phone||
    a.FirebaseUID&&a.FirebaseUID!==d.uid||!p||p.id!==d.terms.program||!intake.listed(p)||
    p.title!==d.terms.course||p.format!==d.terms.format||p.hours!==d.terms.hours||price(p.price,true)!==d.terms.amount||a.Amount&&price(a.Amount)!==d.terms.amount)
    fail(409,'Дані заявки або програми змінилися. Зверніться до Центру.');
  if(d.auto){
    const latest=intake.options(a,p,db.invoiceTemplate);
    if(!latest||d.auto!==latest.sourceHash)fail(409,'Умови набору змінилися. Оновіть заяву.');
  }
  return a;
}
// A personal preview is computed from the active intake without writing to Sheets.
// Only an explicit learner action persists a snapshot with its exact revision.
function previews(db,u,all){
  const preliminary=!!ag.draftOpen();
  if(!preliminary&&!ag.ready())return;
  for(const a of db.apps){
    if(!ag.eligible(a)||a.Email.toLowerCase()!==u.email||a.FirebaseUID&&a.FirebaseUID!==u.uid)continue;
    const p=db.courses.find(c=>c.id===a.ProgramID);
    if(!p?.intake?.self)continue;
    const prior=all.findLast(d=>!d.demo&&!!d.draft===preliminary&&d.terms.application===a.ApplicationID);
    if(prior&&(!prior.auto||prior.signed||prior.cancelled||prior.terms.intake!==p.intake.id))continue;
    let opts;
    try{opts=intake.options(a,p,db.invoiceTemplate);}catch(e){if(e instanceof ApiError)continue;throw e;}
    if(!opts||!opts.details||prior?.auto===opts.sourceHash)continue;
    const d=ag.create(u,a,p,{...opts,preliminary});
    d.auto=opts.sourceHash;
    if(prior){
      Object.assign(d,{rev:prior.rev,seal:prior.seal,history:prior.history,updated:true});
      all[all.indexOf(prior)]=d;
    }else all.push(d);
    db.records.set(d.id,d);
  }
}
async function sendFiles(db,d,u){
  try{
    d.dispatch.receipt=await deliver(d);
    d.delivery=d.demo?'sandbox':'sent';
    d.dispatch.at=ag.stamp();
  }catch{d.delivery='failed';}
  await ledger.save(db,d,d.delivery,u);
}
async function handle(b,u,admin){
  const action=b.action;
  if((['example','invite','cancel','resend','registry'].includes(action)||b.admin)&&!admin)fail(403,'Потрібні права адміністратора.');
  const privileged=admin&&Boolean(b.admin);
  const db=await ledger.load(['example','invite'].includes(action));
  const all=Array.from(db.records.values());
  if(!privileged&&['list','preference','code','accept','file'].includes(action))previews(db,u,all);
  const show=d=>({...ag.visible(d,d.demo?'Тест':db.apps.find(a=>a.ApplicationID===d.terms.application)?.PaymentStatus),
    disabled:!!(d.auto&&!d.signed&&!d.cancelled&&(()=>{
      try{checkSource(db,d);return false;}catch{return true;}
    })()),termsHash:ag.hash(d.terms)});
  if(action==='list'||action==='registry'){
    const docs=all.filter(d=>ag.access(d,u,action==='registry')&&(action==='registry'||!d.demo)).reverse();
    return {enabled:ag.ready(),preliminary:!!ag.draftOpen(),docs:docs.map(show),version:ag.current()?.label};
  }
  if(action==='example'){
    const days=b.days??21;
    const existing=all.findLast(d=>d.demo&&ag.visible(d).timing?.days===days&&!d.preference&&d.by===u.email&&!d.signed&&!d.cancelled&&d.terms.until>=ag.day(Date.now()));
    if(existing)return show(existing);
    const d=ag.example(u,days);
    await ledger.save(db,d,'demo',u);return show(d);
  }
  if(action==='invite'){
    const a=ledger.application(db,b.application);
    const p=db.courses.find(x=>x.id===a.ProgramID);
    if(p?.intake?.self)fail(409,'Для цього набору заява формується у кабінеті слухача автоматично.');
    if(p?.intake&&(!intake.member(a,p)||b.from!==p.intake.from||b.to!==p.intake.to))fail(409,'Перевірте належність заявки та дати набору.');
    const prior=all.filter(x=>!x.demo&&!!x.draft===(b.preliminary===true)&&x.terms.application===a.ApplicationID);
    if(prior.some(x=>!x.cancelled))fail(409,'Для цієї реєстрації вже є заява. Перевірте її в реєстрі.');
    // Two concurrent submissions share a revision guard in the registry.
    const d=ag.create(u,a,p,{...b,intake:p.intake?.id},false,prior.length);
    if(db.records.has(d.id))fail(409,'Заява для цієї реєстрації вже існує.');
    await ledger.save(db,d,d.draft?'draft-open':'invited',u);
    return show(d);
  }
  const d=db.records.get(b.id);
  if(!d||!ag.access(d,u,privileged))fail(404,'Документ недоступний.');
  if(action==='file'){
    if(d.auto&&b.termsHash&&b.termsHash!==ag.hash(d.terms))fail(409,'Умови змінилися. Оновіть заяву.');
    if(!['offer','statement','invoice','p7s','contract'].includes(b.kind)||b.kind==='invoice'&&!d.signed||b.kind==='p7s'&&(d.demo||d.draft))fail(404,'Документ недоступний.');
    return {bytes:await documentFor(d,b.kind),kind:b.kind};
  }
  if(action==='cancel'&&!d.cancelled&&!d.signed){
    d.cancelled=ag.stamp();delete d.challenge;delete d.inbox;
    await ledger.save(db,d,'cancelled',u);
    return show(d);
  }
  if(action==='resend'&&d.signed){
    if(Date.now()-Date.parse(d.dispatch.at)<60000)fail(429,'Повторне надсилання доступне через хвилину.');
    if(!d.demo&&!ag.ready())fail(409,'Надсилання вимкнено.');
    if(d.delivery!=='pending')d.dispatch={id:randomUUID()};
    d.dispatch.at=ag.stamp();d.delivery='pending';
    await ledger.save(db,d,'resend',u);
    await sendFiles(db,d,u);return show(d);
  }
  if(privileged&&!d.demo)fail(403,'Заяву може підписати тільки слухач.');
  const a=checkSource(db,d);
  if(action==='preference'){
    ag.preference(d,u,b);
    await ledger.save(db,d,b.later===true?'later':'preference',u);
    return show(d);
  }
  if(action==='code'){
    const code=ag.issue(d,u,b);
    if(d.demo)await deliver(d,code);
    await ledger.save(db,d,'code',u);
    if(!d.demo){
      try{await deliver(d,code);}
      catch{delete d.challenge;await ledger.save(db,d,'mail-error',u);fail(503,'Лист не надіслано. Повторіть через хвилину.');}
    }
    return show(d);
  }
  if(action==='accept'){
    if(!ag.accept(d,u,b.code)){
      await ledger.save(db,d,'incorrect',u);
      fail(400,'Неправильний код. Залишилося спроб – '+(5-d.challenge.tries)+'.');
    }
    d.dispatch={id:randomUUID(),at:ag.stamp()};
    await ledger.save(db,d,'signed',u,a);
    await sendFiles(db,d,u);return show(d);
  }
  fail(400,'Перевірте дію.');
}
module.exports=async function(req,res){
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('Vary','Authorization');
  try{
    if(req.method!=='POST')fail(405,'Лише POST.');
    if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')||!req.body||Buffer.byteLength(JSON.stringify(req.body))>20000)fail(400,'Перевірте дані.');
    const u=await verifyUser(req);
    const admin=req.body.admin||['example','invite','cancel','resend','registry'].includes(req.body.action)
      ?!!roleFor(u.email,await permissions()):false;
    const result=await handle(req.body,u,admin);
    if(result.bytes){
      const sig=result.kind==='p7s';
      res.setHeader('Content-Type',sig?'application/pkcs7-signature':'application/pdf');
      res.setHeader('Content-Disposition','attachment; filename="'+(sig?'offer.pdf.p7s':result.kind+'.pdf')+'"');
      return res.status(200).send(result.bytes);
    }
    return res.status(200).json(result);
  }catch(e){
    return res.status(e instanceof ApiError?e.status:503).json({error:e instanceof ApiError?e.message:
      'Не вдалося завершити дію. Оновіть реєстр і перевірте результат перед повтором.'});
  }
};
