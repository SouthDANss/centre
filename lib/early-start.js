'use strict';
const {fail}=require('./identity');
const day=ms=>new Date(ms).toLocaleDateString('sv-SE',{timeZone:'Europe/Kyiv'});
const localTime=ms=>new Date(ms).toLocaleString('uk-UA',{timeZone:'Europe/Kyiv'})+' (Київ)';
const shortDate=s=>s.split('-').reverse().join('.');
const policy='early-2026-12-19.1';
function windowFor(from,now=Date.now()){
  const today=day(now);
  // Differences of calendar dates, independent of the hour and DST in Kyiv.
  const days=(Date.parse(from)-Date.parse(today))/86400000;
  const required=days>=0&&days<14;
  return {policy,from,days,required,
    ...(required?{
      request:'Прошу розпочати навчання '+shortDate(from)+' до спливу 14 днів від підтвердження інформації про послугу.',
      notice:'Якщо онлайн-послугу за моєю згодою нададуть до спливу цього строку, за умов закону я можу втратити право відмовитися без пояснення причин. Мої права щодо якості послуги зберігаються.'
    }:{})};
}
function recordChoice(d,b,now){
  const w=windowFor(d.terms.from,now);
  if(w.days<0)fail(410,'Заняття вже розпочалися.');
  if(typeof b.windowRequired==='boolean'&&b.windowRequired!==w.required)fail(409,'До початку навчання змінилася кількість днів. Перевірте оновлену заяву.');
  if(w.required && b.early!==true)fail(400,'Підтвердьте ранній початок або виберіть іншу дату.');
  if(w.required && b.policy!==w.policy || !w.required && b.early===true)fail(409,'Умови змінилися. Оновіть заяву.');
  return {...w,status:w.required?'requested':'not-required',at:new Date(now).toISOString()};
}
function applies(c,from,now=Date.now()){
  const w=windowFor(from,now);
  return !!c&&w.days>=0&&c.from===from&&c.policy===w.policy&&c.required===w.required&&
    c.request===w.request&&c.notice===w.notice&&c.status===(w.required?'requested':'not-required');
}
function lines(c){
  if(!c)return [];
  const time=localTime(c.at);
  if(c.status==='later')return ['Прохання про ранній початок не надано. Запитано іншу дату. '+time];
  if(c.status==='not-required')return ['Окреме прохання не запитувалося. На дату оформлення до початку навчання було щонайменше 14 календарних днів.'];
  return [c.request,c.notice,'Вибір підтверджено '+time+'.'];
}
module.exports={day,windowFor,recordChoice,applies,lines,localTime};
