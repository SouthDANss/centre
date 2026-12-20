'use strict';
const {randomUUID}=require('node:crypto');
const {fail}=require('./identity');
const {illustrated,headers,price,text,hash}=require('./model');
const {day}=require('./early-start');
const DAY=86400000;
const column='DPU_Intake';
// Fallback for the Centre's training courses. A saved administrator template takes precedence.
const defaultBank=[
  'Одержувач – Державний податковий університет',
  'ЄДРПОУ 44550814',
  'IBAN UA228201720313291002202186222',
  'Банк – Державна казначейська служба України, м. Київ'
].join('\n');
const tomorrow=s=>new Date(Date.parse(s)+DAY).toISOString().slice(0,10);
const yesterday=s=>new Date(Date.parse(s)-DAY).toISOString().slice(0,10);
const iso=d=>typeof d==='string'&&/^20\d\d-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
function dates(s,status){
  if(!s)return;
  return {close:s.close,from:s.from,to:s.to,closed:status==='closed'||day(Date.now())>s.close};
}
function programs(rows){
  const managed=rows[0]?.[14]===column;
  const today=day(Date.now());
  return illustrated(rows,headers.programs).map((p,i)=>{
    if(!managed||!rows[i+1]?.[14])return p;
    const s=JSON.parse(rows[i+1][14]);
    if(!s?.id||![s.close,s.from,s.to,s.due].every(iso))throw Error('Invalid intake data');
    // Do not wait for a recalculation of NOW() in Sheets to close a published intake.
    const status=p.status.toLowerCase()==='active'&&today>s.close?'closed':p.status;
    return {...p,status,intake:s};
  });
}
function listed(p){return p.status.toLowerCase()==='active'||!!p.intake&&p.status==='closed';}
function settings(input,old,course,firstRow){
  if(!input||typeof input!=='object')return old;
  const {close,from,to}=input;
  if(![close,from,to].every(iso)||close>=from||from>to)fail(400,'Вкажіть останній день реєстрації до початку навчання та перевірте дати занять.');
  const due=input.due||yesterday(from);
  if(!iso(due)||due<close||due>=from)fail(400,'Строк оплати має бути від останнього дня реєстрації до дня перед початком занять включно.');
  const fresh=!old||input.newIntake===true;
  if((fresh||old.close!==close)&&course.status==='active'&&close<day(Date.now()))fail(400,'Для нового набору потрібен актуальний строк реєстрації.');
  const self=!!(input.self===true&&Number(course.price)>0);
  if(self&&(!course.format||!course.hours))fail(400,'Вкажіть формат і тривалість навчання для формування заяв.');
  const data={id:fresh?randomUUID():old.id,firstRow:fresh?(input.includePending===true&&!old?2:firstRow):old.firstRow,close,from,to,due,self,
    location:text(input.location,400,self),conditions:text(input.conditions,1200,self),certificate:text(input.certificate,350,self),
    details:text(input.details,3000),purpose:text(input.purpose,300)};
  // Keep earlier cohort boundaries when a programme is reused. Never take history from a client.
  if(old){
    const history=[...(old.previousIntakes||[])];
    if(fresh){
      const {id,from,to,firstRow,cutoff}=old;
      history.push({id,from,to,firstRow,cutoff});
    }
    if(history.length)data.previousIntakes=history;
  }
  return data;
}
function scopeFor(a,p){
  const s=p?.intake;
  if(!s)return;
  const scope=a._row>=s.firstRow?s:s.previousIntakes?.findLast(x=>x.firstRow<=a._row);
  if(member(a,{id:p.id,intake:scope}))return scope;
}
// Calculate the next Kyiv midnight in the local clock used by Google Sheets.
// Use integer seconds in the formula so a locale-specific decimal mark is unnecessary.
function localClock(ms,zone){
  const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  return Date.parse(fmt.format(ms).replace(' ','T')+'Z');
}
function cutoff(close,zone){
  const wall=Date.parse(tomorrow(close));
  let ms=wall;
  for(let i=0;i<3;i++)ms+=wall-localClock(ms,'Europe/Kyiv');
  return Math.round((localClock(ms,zone)-Date.UTC(1899,11,30))/1000);
}
function formula(s,locale){
  const separator=new Intl.NumberFormat(locale.replaceAll('_','-')).format(1.5).includes(',')?';':',';
  return '=IF(NOW()*86400<'+s.cutoff+separator+'"active"'+separator+'"closed")';
}
async function writeCourse(co,old,values,s){
  const google=require('./google');
  if(co[0][14]!==column&&co.some(r=>r[14]))fail(409,'Стовпець O аркуша Programs зайнятий. Перевірте структуру таблиці.');
  const {tabs,properties}=await google.structure();
  const sheetId=tabs.Programs;
  s.cutoff=cutoff(s.close,properties.timeZone);
  const row=[...values,JSON.stringify(s)].map(stringValue=>({userEnteredValue:{stringValue}}));
  if(values[10]==='active')row[10]={userEnteredValue:{formulaValue:formula(s,properties.locale)}};
  const req=[];
  // The existing one-minute Apps Script trigger reads the status in column K.
  if(values[10]==='active'&&properties.autoRecalc!=='MINUTE')
    req.push({updateSpreadsheetProperties:{properties:{autoRecalc:'MINUTE'},fields:'autoRecalc'}});
  if(!co[0][14])req.push(google.update(sheetId,0,14,[column]));
  if(old)req.push({updateCells:{start:{sheetId,rowIndex:old._row-1,columnIndex:0},rows:[{values:row}],fields:'userEnteredValue'}});
  else req.push({appendCells:{sheetId,rows:[{values:row}],fields:'userEnteredValue'}});
  await google.atomic(req);
}
function member(a,p){
  const s=p?.intake;
  return !!s&&a.ProgramID===p.id&&a._row>=s.firstRow&&Number.isFinite(a.createdSerial)&&a.createdSerial>0&&a.createdSerial*86400<s.cutoff;
}
function invoice(a,p,base){
  const s=p.intake;
  const details=s.details||base||defaultBank;
  const pattern=s.purpose||'За підвищення кваліфікації, {ПІБ}, заявка {номер}';
  const purpose=pattern.replace(/\{(номер|ПІБ|програма)\}/g,(_,k)=>({'номер':a.ApplicationID,'ПІБ':a.FullName,'програма':p.title}[k]));
  return {details,purpose};
}
function options(a,p,base){
  if(!member(a,p)||!listed(p)||!p.intake.self||day(Date.now())>p.intake.due)return;
  const s=p.intake;
  if(a.Amount&&price(a.Amount)!==price(p.price,true))return;
  const {details,purpose}=invoice(a,p,base);
  const t={intake:s.id,from:s.from,to:s.to,until:s.due,due:s.due,location:s.location,conditions:s.conditions,certificate:s.certificate,details,purpose,individual:true};
  return {...t,sourceHash:hash([t,p.id,p.title,p.price,p.hours,p.format,a.ApplicationID,a.Email,a.FullName,a.Phone])};
}
module.exports={scopeFor,settings,dates,defaultBank,programs,listed,member,invoice,options,cutoff,formula,writeCourse};
