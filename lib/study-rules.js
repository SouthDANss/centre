'use strict';
const {randomUUID}=require('node:crypto');
const {text,link,choice}=require('./model');
const {integer}=require('./certificate');
const {day}=require('./early-start');
const {fail}=require('./identity');

const local=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Kyiv',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const wall=ms=>local.format(ms).replace(' ','T');
// Convert a Kyiv calendar minute to an instant, rejecting skipped and ambiguous DST minutes.
function instant(value){
  if(!value)return null;
  if(typeof value!=='string'||!/^20\d\d-\d\d-\d\dT\d\d:\d\d$/.test(value))fail(400,'Перевірте дату та час.');
  const t=Date.parse(value+'Z');
  if(!Number.isFinite(t))fail(400,'Перевірте дату та час.');
  const offsets=new Set([t-86400000,t+86400000].map(ms=>Date.parse(wall(ms)+'Z')-ms));
  const valid=[...offsets].map(offset=>t-offset).filter(ms=>wall(ms)===value);
  if(valid.length!==1)fail(400,'Оберіть інший час. Перевірте дату й перехід на літній або зимовий час.');
  return valid[0];
}
function timing(input,scope,old){
  const opens=text(input.opens??old?.opens,16);
  const closes=text(input.closes??old?.closes,16);
  const minutes=integer(input.minutes??old?.minutes??0,0,1440);
  const audience=choice(input.audience??old?.audience??'all',['all','assigned']);
  const start=instant(opens||scope.to+'T00:00');
  if(closes&&instant(closes)<=start)fail(400,'Кінцевий термін має бути пізніше за відкриття тесту.');
  return {opens,closes,minutes,audience};
}
function schedule(scope,q){
  const from=instant(q.opens||scope.to+'T00:00');
  const until=instant(q.closes);
  return {from,until,minutes:q.minutes||0,assigned:q.audience==='assigned'};
}
function progress(db,p,q,now=Date.now()){
  const events=db.events.filter(e=>e.key===p.key&&e.quiz===q.quiz);
  const access=events.findLast(e=>e.kind==='access');
  const times=schedule(p.scope,q);
  const personal=!!access?.enabled;
  const visible=!times.assigned||personal;
  const from=personal?access.at:times.from;
  const until=personal?null:times.until;
  const open=visible&&now>=from&&(!until||now<until);
  const records=events.filter(e=>e.kind==='answer');
  const extra=events.filter(e=>e.kind==='extra').length;
  const max=q.limit?q.limit+extra:0;
  const last=records.at(-1);
  const used=records.length;
  const active=events.findLast(e=>e.kind==='start'&&e.rev===q.id&&e.used===used);
  const expires=active?Math.min(active.expires,until||Infinity):null;
  const history=records.map(({when,correct,total,score,passed,expired})=>({when,correct,total,score,passed,expired}));
  return {used,extra,max,blocked:!!max&&used>=max,history,
    passed:last?.passed||false,score:last?.score,when:last?.when,correct:last?.correct,total:last?.total,
    from,until,open,visible,personal,accessRev:access?.id||'',minutes:times.minutes,expires,session:active?.id};
}
function topics(input){
  if(!Array.isArray(input)||input.length>50)fail(400,'Можна додати до 50 тем.');
  return input.map(t=>{
    const title=text(t?.title,180,true),body=text(t.body,8000);
    if(!Array.isArray(t.links)||t.links.length>25)fail(400,'До теми можна додати до 25 матеріалів.');
    const links=t.links.map(l=>{
      const url=link(l?.url,true);
      const u=new URL(url);
      if(u.hostname==='forms.gle'||(u.hostname==='docs.google.com'&&u.pathname.startsWith('/forms/')))fail(400,'Тест створюється на вкладці «Тести».');
      return {url,title:text(l.title,180,true),kind:choice(l.kind,['video','link'])};
    });
    if(!body&&!links.length)fail(400,'Додайте до теми текст або матеріал.');
    return {title,body,links};
  });
}
function answerSet(q,answers,partial){
  if(!Array.isArray(answers)||answers.length!==q.questions.length||!q.questions.every((v,i)=>
    partial&&answers[i]===null||Number.isInteger(answers[i])&&answers[i]>=0&&answers[i]<v.options.length))
    fail(400,'Оберіть по одній відповіді на кожне запитання.');
  return answers;
}
function grade(p,q,answers,at,expired=false){
  const total=q.questions.length,correct=q.questions.filter((v,i)=>v.key===answers[i]).length;
  return {kind:'answer',id:randomUUID(),key:p.key,app:p.app,quiz:q.quiz,rev:q.id,answers,when:day(at),at,correct,total,expired,
    passed:answers.every(n=>n!==null)&&correct*100>=total*q.threshold,score:Math.floor(100*correct/total)};
}
function snapshot(db,q,s){
  return db.events.findLast(e=>e.kind==='draft'&&e.session===s.session&&e.at<s.expires)?.answers||Array(q.questions.length).fill(null);
}
module.exports={instant,timing,schedule,progress,topics,answerSet,grade,snapshot};
