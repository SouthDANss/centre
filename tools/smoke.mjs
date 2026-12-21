// Run the built UI with synthetic accounts and an offline Sheets adapter in preview builds.
import {JSDOM,VirtualConsole} from 'jsdom';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {cleanPage} from '../lib/page.js';
const file=path=>readFileSync(new URL('../public/'+path,import.meta.url),'utf8');
const brand={primary:'#143960',accent:'#f4c456',logo:'',version:'7'};
const app={id:'A1',name:'Учасник',course:'Курс',email:'learner@example.org',payment:'Очікує рахунку',version:'5',status:'На розгляді'};
const snapshot={applications:[app],role:'owner',courses:[],admins:[],brand,email:'admin@example.org',posts:[]};
const config={firebase:{apiKey:'mock'},theme:brand,programs:[],news:[]};
const layout={version:'v1',published:null,draft:null};
const writes=[],errors=[];
const tick=()=>new Promise(r=>setTimeout(r,15));
const consoleProxy=new VirtualConsole();
consoleProxy.on('jsdomError',err=>errors.push(err.message));
async function browser(path){
  const dom=new JSDOM(file(path+'.html'),{url:'https://site.example.org/'+path,runScripts:'outside-only',virtualConsole:consoleProxy});
  const w=dom.window;
  w.TextEncoder=TextEncoder;w.structuredClone=structuredClone;w.confirm=()=>true;
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  w.HTMLDialogElement.prototype.close=function(){this.open=false;};
  const u={uid:'mock',emailVerified:true,email:snapshot.email,getIdToken:async()=>'mock-token'};
  const auth={currentUser:null,onAuthStateChanged(fn){this.fn=fn;fn(null);},
    async signInWithEmailAndPassword(){auth.currentUser=u;auth.fn(u);return {user:u};},
    async signOut(){auth.currentUser=null;auth.fn(null);}};
  w.firebase={apps:[{}],auth:()=>auth};
  w.fetch=async(url,o={})=>{
    assert.ok(url.startsWith('/'));
    if(url==='/')return new Response(file('index.html'));
    if(url==='/api/catalog')return Response.json(config);
    if(url==='/api/page')return Response.json({page:layout.published});
    assert.equal(o.headers.Authorization,'Bearer mock-token');
    if(url==='/api/portal')assert.equal(path,'portal');
    if(url==='/api/portal')return Response.json({canAdmin:true,enrollments:[
      {applicationId:'A1',enrolled:true,programTitle:'Курс',invoice:app.invoice,invoiceNumber:'XX',amount:'500 грн'},
      {applicationId:'A2',enrolled:false,programTitle:'Ще розглядається'}]});
    if(url==='/api/learning'){
      assert.equal(JSON.parse(o.body).action,'mine');
      assert.equal(path,'my-programs');
      return Response.json({programs:[{applicationId:'A1',programTitle:'Курс',materials:[]}],items:[{app:'A1',now:Date.now(),starts:'2026-01-01',opens:'2026-01-02',open:true,
        topics:[{title:'Моя тема',body:'Матеріал заняття',links:[]}],tests:[{title:'Контроль',from:Date.parse('2026-01-01T22:00Z'),
          open:true,minutes:15,used:0,max:3,count:1,threshold:60}]}]});
    }
    if(!o.body)return Response.json(url.includes('view=page')?layout:snapshot);
    const body=JSON.parse(o.body);writes.push(body);
    if(body.action==='page'){
      const clean=cleanPage(body.page);
      if(body.state==='publish'){layout.published=clean;layout.draft=null;}
      else layout.draft=clean;
      return Response.json({ok:true,version:'v2'});
    }
    if(body.action==='course'){
      const {close,from,to}=body.intake;
      const item={...body,id:'mock-program',version:'1',dates:{close,from,to,closed:false}};
      snapshot.courses=[item];
      config.programs=[item,{...item,id:'closed',dates:{close:'2025-11-05',from:'2025-11-10',to:'2025-11-12',closed:true}}];
    }
    if(body.action==='enrollment')app.status=body.status;
    if(body.action==='invoice')Object.assign(app,{number:body.number,invoice:{payer:body.payer,details:body.details,date:'2026-12-18'},amount:body.amount});
    return Response.json({ok:true});
  };
  const $=s=>{
    const el=w.document.querySelector(s);
    assert.ok(el,'Missing '+s+' on '+path+' · '+errors.join(' / '));
    return el;
  };
  const click=async s=>{$(s).click();await tick();};
  const fill=(s,v)=>{const el=$(s);el.value=v;el.dispatchEvent(new w.Event('input',{bubbles:true}));};
  for(const script of w.document.querySelectorAll('script[src^="/"]')){
    await w.eval(file(script.getAttribute('src').split('?')[0].slice(1)));
  }
  await tick();return {dom,w,$,click,fill};
}
const {$,w,click,fill}=await browser('admin');
assert.equal($('#desk').hidden,true);
fill('#login [name=email]',snapshot.email);fill('#login [name=password]','mock-pass');await click('#enter');
assert.equal($('#desk').hidden,false);
assert.match($('#rows').textContent,/Учасник/);
await click('[data-act=approve]');assert.equal(writes.at(-1).status,'Зараховано');
await click('[data-act=show]');await click('[data-act=invoice]');
fill('[name=amount]','500');fill('[name=number]','XX');fill('[name=details]','Реквізити');
await click('#panel .bottom .primary');assert.equal(writes.at(-1).action,'invoice');
await click('[data-section=people]');await click('[data-act=person]');await click('[data-act=contact]');
fill('[name=org]','Установа');await click('#panel .bottom .primary');assert.equal(writes.at(-1).org,'Установа');
await click('[data-section=courses]');await click('[data-act=course]');
fill('[name=title]','Тестовий курс');fill('[name=price]','430');fill('[name=hours]','15 годин');
const fields={close:'2032-02-15',from:'2032-02-20',to:'2032-02-23'};
for(const [name,value] of Object.entries(fields))fill('#panel [name='+name+']',value);
fill('#panel [name=format]','Дистанційна');
fill('#panel [name=location]','У кабінеті');
fill('#panel [name=conditions]','Тест');
fill('#panel [name=certificate]','Після завершення');
fill('#panel [name=status]','active');
await click('[data-act=module]');fill('[name=caption]','Лекція');fill('[name=url]','https://youtu.be/ABCDEFGHIJK');
await click('#panel .bottom .primary');assert.equal(writes.at(-1).materials[0].access,'enrolled');
await click('#rows [data-act=course]');
for(const [name,value] of Object.entries(fields)){
  assert.equal(writes.at(-1).intake[name],value);
  assert.equal($('#panel [name='+name+']').value,value);
}
await click('#panel [data-close]');
await click('[data-section=posts]');await click('[data-act=post]');fill('[name=title]','Назва');fill('[name=body]','Опис');
await click('#panel .bottom .primary');assert.equal(writes.at(-1).state,'draft');
await click('[data-section=brand]');fill('[name=primary]','#bb867a');await click('#settings .primary');assert.equal(writes.at(-1).primary,'#bb867a');
await click('[data-section=roles]');fill('#grant [name=email]','editor@example.org');await click('#grant button');assert.equal(writes.at(-1).action,'role');
await click('[data-section=page]');await click('[data-part=effects]');
assert.equal(w.document.querySelectorAll('[data-effect]:checked').length,7);
await click('[data-effect=Sides]');
assert.equal($('#effectsCount').textContent,'Увімкнено 6 з 7');
assert.ok($('[data-effect=Progress]').checked);
await click('[data-part=hero]');fill('[data-key=headline]','Нове гасло');
assert.equal($('[data-key=media]:checked').value,'campus');
await click('[data-key=media][value=video]');
fill('[data-key=clip]','https://media.example.org/campus.mp4');
await click('[data-edit=addBlock]');fill('[data-key=title]','Розклад занять');fill('[data-key=text]','<b>Текст</b>');await click('[data-edit=pin]');
await click('[data-edit=saveDraft]');
assert.equal(layout.draft?.fields?.headline,'Нове гасло',$('#editStatus').textContent);
assert.equal(layout.published,null);
assert.equal(layout.draft.fields.effectSides,'off');
await click('#reload');await click('[data-part=effects]');
assert.equal($('[data-effect=Sides]').checked,false);
await click('[data-part=hero]');
assert.equal($('[data-key=headline]').value,'Нове гасло');
assert.equal($('[data-key=media]:checked').value,'video');
assert.equal($('[data-key=clip]').value,'https://media.example.org/campus.mp4');
await click('[data-key=media][value=photo]');
await click('[data-edit=publish]');
assert.equal(layout.published,null);
assert.match($('#editStatus').textContent,/Додайте фото/);
await click('[data-key=media][value=campus]');
await click('[data-edit=publish]');assert.equal(layout.published?.menu.at(-1).label,'Розклад занять',$('#editStatus').textContent);
await click('.rail [data-logout]');assert.equal($('#desk').hidden,true);w.close();
// Simulate the live saved menu from before the classroom had its own URL.
assert.equal(layout.published.menu.filter(m=>m.href==='/my-programs').length,1);
layout.published.menu=layout.published.menu.filter(m=>m.href!=='/my-programs');
delete layout.published.fields.programsMenuVersion;
config.googleFormUrl='https://example.org/test';
const home=await browser('index');
assert.equal(home.w.document.querySelector('.fx-gutters'),null);
assert.equal(home.w.document.querySelectorAll('.fx-open').length,1);
assert.equal(home.$('.fx-open').dataset.intake,'mock-program');
assert.ok(home.w.document.documentElement.classList.contains('fxEnrollment'));
assert.ok(home.$('.campus-scene video').loop);
assert.ok(home.$('.campus-scene video').muted);
assert.ok(home.$('.campus-scene video').playsInline);
assert.equal(home.$('.campus-scene img').getAttribute('src'),'/assets/dpu-campus.webp');
assert.equal(home.$('#mainNav a[href="/my-programs"]').textContent,'Мої програми');
assert.equal(home.$('#mainNav a[href="/my-programs"]').previousElementSibling.getAttribute('href'),'#catalog');
assert.equal(home.$('#mainNav a[href="/portal"]').textContent,'Кабінет слухача');
assert.match(home.$('h1').textContent,/Нове гасло/);
assert.equal(home.$('.story p').textContent,'<b>Текст</b>');assert.equal(home.$('.story p').children.length,0);
assert.match(home.$('#mainNav').textContent,/Розклад занять/);
const calendars=home.w.document.querySelectorAll('.program-card .course-calendar');
assert.equal(calendars.length,2);
assert.match(calendars[0].textContent,/20.02.2032 — 23.02.2032/);
assert.ok(calendars[0].textContent.includes('15.02.2032'));
assert.ok(calendars[1].textContent.includes('05.11.2025'));
await home.click('[data-open="closed"]');
assert.equal(home.$('#modalRegister').disabled,true);
assert.ok(home.$('#modalMeta').textContent.includes('05.11.2025'));
home.w.close();
const portal=await browser('portal');
portal.fill('#email',snapshot.email);portal.fill('#password','mock-pass');await portal.click('#signInButton');
assert.equal(portal.$('#adminLink').hidden,false);
assert.match(portal.$('.bill').textContent,/Реквізити/);
assert.equal(portal.w.document.querySelector('#programPane,#programTab,.account-nav,[data-study]'),null);
portal.w.close();
const classroom=await browser('my-programs');
assert.equal(classroom.w.document.querySelector('#accountPane,#enrollmentList,#personalDocs,.account-nav'),null);
assert.equal(classroom.$('h1').textContent,'Мої програми');
classroom.fill('#email',snapshot.email);classroom.fill('#password','mock-pass');await classroom.click('#signInButton');
assert.equal(classroom.$('#dashboard').hidden,false);
assert.equal(classroom.w.document.querySelector('.fx-gutters'),null);
assert.equal(classroom.$('.fx-course-meter [role=progressbar]').getAttribute('aria-valuemax'),'1');
assert.equal(classroom.$('.fx-course-meter [role=progressbar]').getAttribute('aria-valuenow'),'0');
const room=classroom.$('#programPane').textContent;
assert.doesNotMatch(room,/Ще розглядається|Реквізити/);
assert.ok(room.indexOf('Моя тема')>=0&&room.indexOf('Моя тема')<room.lastIndexOf('Підсумкове тестування'));
assert.match(classroom.$('[data-study]').textContent,/02.01.2026, 00:00.*Без кінцевого терміну.*15 хв/s);
assert.equal(classroom.$('[data-study]').querySelector('iframe'),null);
assert.match(classroom.$('[data-go=start]').textContent,/Розпочати/);
await classroom.click('#logoutBtn');assert.equal(classroom.$('#programPane').textContent,'');
classroom.w.close();
assert.deepEqual(errors,[]);
console.log('Admin, learner and public pages passed DOM interaction tests.');
