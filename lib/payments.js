'use strict';
const {fail}=require('./identity');
const {price,text,hash,headers,table}=require('./model');
const {day}=require('./early-start');
const column='DPU_PaymentEvents';
const waiting='На перевірці';
const paid=a=>/^(оплачено|сплачено)$/i.test(a.PaymentStatus);
const issued=a=>!!(a.InvoiceNumber||a.InvoiceUrl||a.InvoiceDetails);
function history(raw){
  if(!raw)return [];
  const items=JSON.parse(raw);
  if(!Array.isArray(items))throw Error('Bad payment events');
  return items;
}
function rows(raw){
  const result=table(raw.map(r=>r.slice(0,18)),headers.enrollments);
  if(raw[0][18]===column)result.forEach((a,i)=>{a.events=history(raw[i+1][18]);});
  return result;
}
const key=a=>hash([a.ApplicationID,a.InvoiceNumber||'',a.InvoiceUrl||'',a.InvoiceDetails||'',a.Amount||'',a.PaymentStatus||'',a.events||[]]);
function reportable(a){
  return a.EnrollmentStatus!=='Відхилено'&&a.PaymentStatus==='Очікує оплати'&&issued(a)&&Number(String(a.Amount).replace(/\s|грн\.?|₴/gi,'').replace(',','.'))>0;
}
function info(a,admin=false){
  const last=a.events?.at(-1);
  const report=a.events?.findLast(e=>e.action==='report'&&e.number===a.InvoiceNumber);
  const canReport=reportable(a);
  return {canReport,...(canReport?{paymentKey:key(a),today:day(Date.now())}:{}),lastPayment:last?{action:last.action,at:last.at,reason:last.reason}:undefined,
    report:report&&['report','confirm','return'].includes(last?.action)?{at:report.at,paidOn:report.paidOn,reference:report.reference}:undefined,
    ...(admin?{paymentEvents:a.events||[]}:{})};
}
function guard(sheetId,a){
  const id='PAY_'+key(a);
  return {addNamedRange:{namedRange:{name:id,namedRangeId:id,range:{sheetId,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:1}}}};
}
async function write(raw,a,u,event,changes){
  const google=require('./google');
  if(raw[0][18]!==column&&raw.some(r=>r[18]))fail(409,'Стовпець S аркуша Enrollments зайнятий. Зверніться до адміністратора.');
  const sid=(await google.worksheetIds()).Enrollments;
  const events=JSON.stringify([...(a.events||[]),{at:new Date().toISOString(),by:u.email,number:a.InvoiceNumber,amount:a.Amount,...event}]);
  if(events.length>46000)fail(409,'Потрібна перевірка журналу оплати.');
  const req=[guard(sid,a)];
  if(!raw[0][18])req.push(google.update(sid,0,18,[column]));
  for(const [i,v] of [...changes,[18,[events]]])req.push(google.update(sid,a._row-1,i,v));
  await google.atomic(req);
}
async function report(u,b){
  if(b?.action!=='report'||typeof b.id!=='string'||!b.id)fail(400,'Перевірте заявку.');
  const [raw]=await require('./google').read(['Enrollments!A:S']);
  const hits=rows(raw).filter(a=>a.ApplicationID===b.id);
  const a=hits[0];
  if(hits.length!==1||a.Email.toLowerCase()!==u.email||a.FirebaseUID&&a.FirebaseUID!==u.uid)fail(404,'Рахунок недоступний.');
  if(!reportable(a)||b.paymentKey!==key(a))fail(409,'Статус або рахунок змінився. Оновіть заявки.');
  if(b.confirm!==true||!/^20\d\d-\d\d-\d\d$/.test(b.paidOn)||!Number.isFinite(Date.parse(b.paidOn))||
    new Date(b.paidOn).toISOString().slice(0,10)!==b.paidOn||b.paidOn>day(Date.now()))fail(400,'Перевірте дату та підтвердьте переказ.');
  await write(raw,a,u,{action:'report',paidOn:b.paidOn,reference:text(b.reference,90)},[[10,[waiting]]]);
  return {ok:true,status:waiting};
}
module.exports={rows,guard,info,issued,paid,history,report,write,waiting,column};
