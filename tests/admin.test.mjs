import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import vm from 'node:vm';
import fs from 'node:fs';
import contracts from '../api/contracts.js';
import intake from '../lib/intake.js';
import early from '../lib/early-start.js';
import admin from '../api/admin.js';
import portal from '../api/portal.js';
import learning from '../api/learning.js';
import certificate from '../lib/certificate.js';
import certificateDate from '../certificate-date.js';
import catalog from '../api/catalog.js';
import page from '../api/page.js';
import {headers} from '../lib/model.js';
import {cleanPage,decodePage,encodePage} from '../lib/page.js';

const token=claims=>'head.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.mock';
const owner='owner@example.org',assistant='staff@example.org',learner='reader@example.org';
const id='fake-document-1234567890';
const jwt=(email,verified)=>token({email,aud:'centre-20930',iss:'https://securetoken.google.com/centre-20930',sub:'uid-'+email,email_verified:verified});
const makeTable=(keys,rows=[])=>[keys.slice(),...rows.map(obj=>keys.map(k=>obj[k]||''))];
function setup(t){
  const db={
    Brand:makeTable(headers.brand),Posts:makeTable(headers.posts),Access:makeTable(headers.roles),
    Programs:makeTable(headers.programs),Site:makeTable(headers.site,[{SyncedPrograms:'[]',entry:'entry.2026'}]),
    Enrollments:makeTable(headers.enrollments,[{ApplicationID:'A1',Email:learner,FullName:'Учасник',EnrollmentStatus:'На розгляді',ProgramTitle:'Моя програма',PaymentStatus:'Очікує рахунку'},
      {ApplicationID:'A2',Email:'else@example.org',ProgramTitle:'Інша програма',FullName:'Інший слухач'}])
  };
  const env=Object.assign({},process.env);
  delete process.env.VERCEL;delete process.env.VERCEL_ENV;
  Object.assign(process.env,{NODE_ENV:'test',FIREBASE_WEB_API_KEY:'fake',DPU_OWNER_EMAIL:owner,DPU_SHEET_ID:id,
    TEST_OIDC:token({iss:'https://oidc.vercel.com/southdanss-projects',sub:'owner:southdanss-projects:project:centre:environment:production'})});
  const locks=new Set();
  const tabs={Enrollments:1,Programs:2};
  const original=global.fetch;let writes=0;
  t.after(()=>{global.fetch=original;process.env=env;});
  const addr=s=>{
    const [,name,col,row,col2,row2]=s.match(/^(\w+)!([A-Z])(\d*)(?::([A-Z]+)(\d*))?$/);
    return {tab:db[name],x:col.charCodeAt()-65,y:Number(row||1)-1,x2:[...(col2||col)].reduce((v,c)=>26*v+c.charCodeAt()-64,0),y2:+row2||db[name].length};
  };
  global.fetch=async (url,o)=>{
    const u=new URL(url),body=o.body?JSON.parse(o.body):null;
    if(u.hostname==='identitytoolkit.googleapis.com'){
      const {email,email_verified,sub}=JSON.parse(Buffer.from(body.idToken.split('.')[1],'base64url'));
      return Response.json({users:[{email,emailVerified:email_verified,localId:sub}]});
    }
    if(u.hostname==='sts.googleapis.com')return Response.json({access_token:'federated'});
    if(u.hostname==='iamcredentials.googleapis.com'){
      assert.equal(o.headers.Authorization,'Bearer federated');
      return Response.json({accessToken:body.scope[0].endsWith('.readonly')?'read':'edit'});
    }
    assert.equal(u.hostname,'sheets.googleapis.com');
    if(u.pathname.endsWith(':batchGet')){
      assert.equal(o.headers.Authorization,'Bearer read');
      return Response.json({spreadsheetId:id,valueRanges:u.searchParams.getAll('ranges').map(range=>{
        const {tab,x,y,x2,y2}=addr(range),values=tab.slice(y,y2).map(r=>(r||[]).slice(x,x2));
        while(values.length&&!values.at(-1)?.some(Boolean))values.pop();
        return {values};
      })});
    }
    if(u.searchParams.has('fields')){
      assert.equal(o.headers.Authorization,'Bearer read');
      return Response.json({properties:{locale:'uk_UA',timeZone:'Europe/Kyiv',autoRecalc:'ON_CHANGE'},sheets:Object.entries(tabs).map(([title,sheetId])=>({properties:{title,sheetId}}))});
    }
    assert.equal(o.headers.Authorization,'Bearer edit');writes++;
    if(body.requests){
      if(body.requests.some(r=>locks.has(r.addNamedRange?.namedRange.namedRangeId)))throw Error('Duplicate transaction');
      for(const r of body.requests){
        if(r.updateSpreadsheetProperties){assert.equal(r.updateSpreadsheetProperties.properties.autoRecalc,'MINUTE');continue;}
        if(r.addNamedRange){
          const k=r.addNamedRange.namedRange.namedRangeId;
          if(locks.has(k))throw Error('Duplicate transaction');locks.add(k);continue;
        }
        if(r.addSheet){const {title,sheetId}=r.addSheet.properties;tabs[title]=sheetId;db[title]=[];continue;}
        const v=r.updateCells||r.appendCells;
        const sid=v.start?.sheetId??v.sheetId;
        const tab=db[Object.keys(tabs).find(k=>tabs[k]===sid)];
        const row=v.start?.rowIndex??tab.length;
        tab[row]??=[];
        for(const [j,c] of v.rows[0].values.entries()){
          const cell=c.userEnteredValue;
          let value=cell.stringValue;
          if(cell.formulaValue){
            const spec=/^=IF\(NOW\(\)\*86400<(\d+);"active";"closed"\)$/.exec(cell.formulaValue);
            assert.ok(spec,cell.formulaValue);
            value=Number(spec[1])>intake.cutoff(early.day(Date.now()),'Europe/Kyiv')-1?'active':'closed';
          }
          tab[row][(v.start?.columnIndex||0)+j]=value;
        }
      }
      return Response.json({spreadsheetId:id});
    }
    if(u.pathname.endsWith(':append')){
      assert.equal(u.searchParams.get('valueInputOption'),'RAW');
      const path=decodeURIComponent(u.pathname.split('/').at(-1).slice(0,-7));
      addr(path).tab.push(body.values[0]);
      return Response.json({spreadsheetId:id,updates:{updatedRows:1}});
    }
    assert.equal(body.valueInputOption,'RAW');
    for(const row of body.data){
      const {tab,x,y}=addr(row.range);
      while(tab.length<=y)tab.push([]);
      row.values[0].forEach((v,j)=>tab[y][x+j]=v);
    }
    return Response.json({spreadsheetId:id,responses:body.data.map(()=>({}))});
  };
  async function call(handler=admin,email=owner,body,view,verified=true){
    const response={headers:{},setHeader(k,v){this.headers[k]=v;},status(code){this.code=code;return this;},json(value){this.body=value;return this;}};
    await handler({query:{view},method:body?'POST':'GET',body,headers:{'content-type':'application/json',authorization:email?'Bearer '+jwt(email,verified):''}},response);
    return response;
  }
  return {db,call,writes:()=>writes,mutate:async body=>{
    const r=await call(admin,owner,body);assert.equal(r.code,200,JSON.stringify(r.body));return r.body;
  }};
}
test('Доступ лише після перевірки пошти. Тільки власник делегує права, відкликання застосовується до наступного запиту',async t=>{
  const {call,mutate,writes}=setup(t);
  assert.equal((await call(admin,null)).code,401);
  assert.equal((await call(admin,owner,null,null,false)).code,403);
  assert.equal((await call(admin,learner,undefined,'page')).code,403);
  const role={action:'role',email:assistant,state:'active'};
  assert.equal((await call(admin,learner,role)).code,403);
  assert.equal(writes(),0);
  const first=await call();assert.equal(first.body.role,'owner');assert.match(first.headers['Cache-Control'],/no-store/);
  await mutate(role);
  const granted=await call(admin,assistant);assert.equal(granted.body.role,'admin');assert.deepEqual(granted.body.admins,[]);
  assert.equal((await call(admin,assistant,{...role,email:learner})).code,403);
  assert.equal((await call(admin,owner,{...role,email:owner,state:'revoked'})).code,403);
  assert.equal((await call(portal,assistant)).body.canAdmin,true);
  await mutate({...role,state:'revoked'});
  assert.equal((await call(admin,assistant)).code,403);
  assert.equal((await call(portal,assistant)).body.canAdmin,false);
  assert.equal(writes(),2);
});
test('Зарахування, відкликання, зміна контактів, відомості про оплату і друкований рахунок ізольовані за слухачем',async t=>{
  const {call,mutate,db}=setup(t);
  const item=async()=> (await call()).body.applications.find(a=>a.id==='A1');
  const action=async(action,props)=>{const a=await item();return mutate({action,id:a.id,version:a.version,...props});};
  const c={action:'course',title:'Моя програма',hours:'15 годин',price:'300,5',status:'active',materials:[
    {title:'Лекція',kind:'video',access:'public',url:'https://youtu.be/ABCDEFGHIJK'},
    {title:'Тест',kind:'test',access:'enrolled',url:'https://docs.google.com/forms/d/e/fake/viewform'},
    {title:'Вказівки',kind:'text',access:'enrolled',text:'приватний текст'}]};
  await mutate(c);
  const pub=(await call(catalog)).body;
  assert.equal(pub.programs[0].price,'300.5');assert.equal(pub.programs[0].materials.length,1);
  assert.equal(pub.googleFormUrl,'');assert.doesNotMatch(JSON.stringify(pub),/fake\/viewform|приватний текст|Інший слухач/);
  const mine=async()=>{const rows=(await call(portal,learner)).body.enrollments;assert.equal(rows.length,1);return rows[0];};
  assert.deepEqual((await mine()).materials,[]);
  const initial=await item();
  await action('enrollment',{status:'Зараховано'});
  assert.equal((await mine()).materials.length,2);assert.equal((await mine()).enrolled,true);assert.doesNotMatch(JSON.stringify(await mine()),/viewform/);
  const stale=await call(admin,owner,{action:'enrollment',status:'Відхилено',id:'A1',version:initial.version});
  assert.equal(stale.code,409);
  await action('contact',{name:'=SAFE()',org:'Установа',phone:'0123456789',position:'Слухач'});
  assert.equal(db.Enrollments[1][3],'=SAFE()');assert.equal(db.Enrollments[2][3],'Інший слухач');
  await action('invoice',{number:'2026-12',amount:'300.50',payer:'Платник',details:'Дані для оплати'});
  assert.equal((await mine()).invoice.payer,'Платник');assert.equal((await mine()).amount,'300.5 грн');
  await action('payment',{payment:'Оплачено'});assert.equal((await mine()).paymentStatus,'Оплачено');
  await action('enrollment',{status:'Відхилено'});assert.deepEqual((await mine()).materials,[]);
  assert.doesNotMatch(JSON.stringify((await call(portal,'else@example.org')).body),/2026-12|Платник/);
});
test('Публікації, приватні реквізити, зміна кольору та відхилення небезпечних адрес',async t=>{
  const {call,mutate}=setup(t);
  const post={action:'post',title:'Розклад',body:'Заняття',state:'draft'};
  await mutate(post);
  assert.deepEqual((await call(catalog)).body.news,[]);
  const {posts:[p],brand}= (await call()).body;
  assert.equal((await call(admin,owner,{...post,link:'javascript:x()'})).code,400);
  await mutate({...post,id:p.id,version:p.version,state:'published'});
  await mutate({action:'brand',primary:'#441122',accent:'#36aa77',invoiceTemplate:'Приватний шаблон',version:brand.version});
  const result=(await call(catalog)).body;
  assert.equal(result.news[0].title,post.title);assert.equal(result.theme.primary,'#441122');
  assert.doesNotMatch(JSON.stringify(result),/Приватний шаблон|owner@example/);
});
const sample=()=>({blocks:['hero','stats','news','about','catalog','how','contacts','section-abc1'].map(id=>({id})),
  fields:{headline:'Новий заголовок',emailUrl:'mailto:office@example.org'},menu:[{label:'Про Центр',href:'#about'}]});
test('Запис і повторне читання фото у кількох клітинках. Чернетка відокремлена від публічної сторінки',async t=>{
  const {call,mutate,db}=setup(t);
  const editor=async()=> (await call(admin,owner,null,'page')).body;
  const publicView=async()=> (await call(page,null)).body.page;
  const init=await editor();assert.equal(init.published,null);
  const content=sample();content.blocks[7].photo='data:image/jpeg;base64,'+Buffer.concat([Buffer.from('ffd8ff','hex'),randomBytes(124000)]).toString('base64');
  content.blocks[7].title='Новий розділ';
  const save={action:'page',state:'draft',page:content,version:init.version};
  const r=await mutate(save);
  assert.ok(db.Brand[12][3].length>0);assert.equal(await publicView(),null);
  assert.equal((await editor()).draft.blocks[7].photo===content.blocks[7].photo,true);
  assert.equal((await call(admin,owner,save)).code,409);
  const live=await mutate({...save,state:'publish',version:r.version});
  assert.equal((await editor()).draft,null);
  assert.equal((await publicView()).blocks[7].photo===content.blocks[7].photo,true);
  content.fields.headline='Секретна чернетка';
  const revision=await mutate({...save,version:live.version});
  assert.equal((await publicView()).fields.headline,'Новий заголовок');
  await mutate({action:'page',state:'discard',version:revision.version});
  assert.equal((await editor()).draft,null);
  assert.equal((await publicView()).blocks[7].title,'Новий розділ');
});
test('Редактор відхиляє виконуваний код у посиланнях і пошкоджені фото',()=>{
  const data=sample();data.menu[0].href='javascript:alert(1)';assert.throws(()=>cleanPage(data));
  data.menu[0].href='//example.org/';assert.throws(()=>cleanPage(data));
  data.menu[0].href='#about';data.blocks[0].photo='data:image/svg+xml;base64,PHN2Zy8+';assert.throws(()=>cleanPage(data));
  const encoded=encodePage(cleanPage(sample()));encoded[0][1]+='x';assert.throws(()=>decodePage(encoded));
});
test('Вбудовані медіа з дозволених сервісів і безпечне відображення введених текстів',()=>{
  const window={};vm.runInNewContext(fs.readFileSync(new URL('../shared.js',import.meta.url),'utf8'),{window,document:{addEventListener(){}},URL});
  const html=window.DPU_UI.resources([{kind:'text',title:'<svg>',text:'<script>bad</script>'},{kind:'video',title:'X',url:'https://youtu.be/ABCDEFGHIJK'},{kind:'test',title:'Y',url:'https://docs.google.com/forms/d/e/demo/viewform'},{kind:'video',title:'Z',url:'https://evil.example/watch?v=ABCDEFGHIJK'}]);
  assert.match(html,/youtube-nocookie\.com/);assert.match(html,/embedded=true/);assert.doesNotMatch(html,/<script>|<svg>|src="https:\/\/evil/);
});

test('Повідомлення слухача не є підтвердженням банку. Повтор, підміна та зміна виставленого рахунку блокуються',async t=>{
  const {call,mutate,db}=setup(t);
  const app=async()=> (await call()).body.applications.find(a=>a.id==='A1');
  const change=async(action,p)=>mutate({action,id:'A1',version:(await app()).version,...p});
  const view=async()=> (await call(portal,learner)).body.enrollments[0];
  const form={action:'report',id:'A1',paidOn:early.day(Date.now()),confirm:true,reference:'TEST-500'};
  assert.equal((await call(portal,learner,form)).code,409);
  await change('invoice',{number:'2026-01',amount:'3500',payer:'Платник',details:'Спільні реквізити'});
  const {paymentKey,canReport}=await view();assert.equal(canReport,true);
  const body={...form,paymentKey};
  assert.equal((await call(portal,'else@example.org',body)).code,404);
  assert.equal((await call(portal,learner,{...body,action:'payment',payment:'Оплачено'})).code,400);
  assert.equal((await call(portal,learner,{...body,paidOn:'2099-12-31'})).code,400);
  assert.equal((await call(portal,learner,{...body,amount:'1',payment:'Оплачено'})).code,200);
  assert.equal((await call(portal,learner,body)).code,409);
  assert.equal((await app()).payment,'На перевірці');
  assert.equal((await app()).report.reference,'TEST-500');
  assert.equal((await view()).canReport,false);
  assert.equal((await view()).amount,'3500 грн');
  assert.equal((await call(admin,owner,{action:'invoice',id:'A1',version:(await app()).version})).code,409);
  assert.equal((await call(admin,learner,{action:'payment',payment:'Оплачено'})).code,403);
  await change('payment',{payment:'Очікує оплати',reason:'Перевірте номер операції'});
  assert.equal((await view()).lastPayment.reason,'Перевірте номер операції');
  assert.equal((await call(portal,learner,body)).code,409);
  assert.equal((await call(portal,learner,{...body,paymentKey:(await view()).paymentKey})).code,200);
  await change('payment',{payment:'Оплачено'});
  assert.equal((await view()).paymentStatus,'Оплачено');
  assert.equal((await view()).enrollmentStatus,'На розгляді');
  assert.equal((await view()).canReport,false);
  assert.equal((await app()).paymentEvents.length,5);
  assert.equal((await call(portal,learner,body)).code,409);
  assert.doesNotMatch(JSON.stringify(await view()),/owner@example/);
  assert.doesNotMatch(JSON.stringify((await call(portal,'else@example.org')).body),/TEST-500/);
  assert.equal(db.Enrollments[0][18],'DPU_PaymentEvents');
});
test('Дати, спільний шаблон і автоматичне формування персональних заяв без дублювання',async t=>{
  const {call,mutate,db}=setup(t);
  process.env.DPU_CONTRACT_SECRET='test-only-never-used-for-delivery'.repeat(2);
  const date=n=>new Date(Date.parse(early.day(Date.now()))+n*86400000).toISOString().slice(0,10);
  const config={title:'Моя програма',hours:'15 годин',format:'Дистанційна',price:'3 500',status:'active',action:'course',intake:{
    close:date(3),from:date(6),to:date(9),self:true,location:'Доступ у кабінеті',certificate:'Сертифікат після тесту',conditions:'Підсумковий тест',includePending:true}};
  const list=async()=> (await call(contracts,learner,{action:'list'})).body.docs;
  const edit=async data=>{const c=(await call()).body.courses[0];await mutate({...config,id:c.id,version:c.version,intake:{...config.intake,...data}});};
  assert.equal((await call(admin,owner,{...config,intake:{...config.intake,close:date(6)}})).code,400);
  assert.match((await call()).body.brand.invoiceTemplate,/IBAN UA[0-9]{27}/);
  await mutate({action:'brand',primary:'#441122',accent:'#36aa77',invoiceTemplate:'Спільні реквізити',version:(await call()).body.brand.version});
  await mutate(config);
  const first=(await call()).body.courses[0];
  assert.equal(first.intake.due,date(5));
  assert.equal(first.intake.firstRow,2);
  const [a,b]=db.Enrollments.slice(1);
  for(const row of [a,b]){row[1]=intake.cutoff(date(0),'Europe/Kyiv')/86400-.1;row[16]=first.id;}
  b[1]=first.intake.cutoff/86400;
  assert.equal((await call(contracts,'else@example.org',{action:'list'})).body.docs.length,0);
  const pub=(await call(catalog)).body.programs[0];
  assert.equal(pub.dates.from,date(6));
  assert.doesNotMatch(JSON.stringify(pub),/Спільні реквізити|Сертифікат після тесту/);
  const d=(await list())[0];
  assert.ok(d.automatic&&d.draft&&d.early);
  assert.equal(d.terms.from,config.intake.from);
  assert.equal(d.terms.details,'');
  assert.equal(db.DPU_Contracts,undefined);
  const pref={id:d.id,action:'preference',individual:true,early:true,policy:d.timing.policy,termsHash:d.termsHash};
  assert.equal((await call(contracts,learner,pref)).code,200);
  assert.equal((await list())[0].preference.status,'requested');
  assert.equal(a[12],'');
  const my={ApplicationID:'A1',FullName:'Ім’я',ProgramID:first.id,_row:2,createdSerial:a[1]};
  assert.equal(intake.options(my,first,'спільні').details,'спільні');
  assert.equal(intake.options(my,first,'').details,intake.defaultBank);
  await edit({details:'Окремий рахунок',from:date(7),purpose:'Курс {програма} {номер} {ПІБ}'});
  const second=(await call()).body.courses[0];
  const opts=intake.options(my,second,'спільні');
  assert.equal(opts.details,'Окремий рахунок');
  assert.equal(opts.purpose,'Курс Моя програма A1 Ім’я');
  assert.equal((await call(contracts,learner,pref)).code,409);
  const changed=(await list())[0];
  assert.equal(changed.terms.from,date(7));assert.equal(changed.preference,undefined);
  assert.equal((await call(contracts,learner,{...pref,termsHash:changed.termsHash})).code,200);
  assert.equal((await list()).length,1);
  await edit({newIntake:true});
  assert.equal((await call()).body.courses[0].intake.firstRow,4);
  assert.equal((await list())[0].terms.from,date(7));
});
test('Строк реєстрації включає весь останній київський день незалежно від часового поясу таблиці',()=>{
  const sec=(date)=>Date.parse(date)/1000-Date.UTC(1899,11,30)/1000;
  assert.equal(intake.cutoff('2026-12-19','UTC'),sec('2026-12-19T22:00Z'));
  assert.equal(intake.cutoff('2026-07-19','UTC'),sec('2026-07-19T21:00Z'));
  assert.equal(intake.cutoff('2026-07-19','Europe/Kyiv'),sec('2026-07-20T00:00Z'));
});
function cohort(db,end){
  const scope={id:'winter',firstRow:2,from:'2026-12-16',to:end,close:'2026-12-15',due:'2026-12-15',
    cutoff:intake.cutoff('2026-12-15','Europe/Kyiv')};
  db.Programs=makeTable([...headers.programs,'Cover','DPU_Intake'],[{id:'excel',title:'Практичний курс Excel',status:'closed',DPU_Intake:JSON.stringify(scope)}]);
  for(const a of db.Enrollments.slice(1)){
    a[1]=scope.cutoff/86400-1;a[7]='Практичний курс Excel';a[9]='Зараховано';a[10]='Оплачено';a[16]='excel';
  }
  db.Enrollments[1][3]='Зразок Олена Сергіївна';
  return scope;
}
const lesson={course:'excel',intake:'winter'};
const testQuiz={action:'quiz',...lesson,title:'Розрахунки',threshold:70,limit:2,state:'published',
  questions:[{prompt:'Два плюс два?',options:['4','7'],key:0,note:'Додавання'}]};
function studyAPI(t,now='2026-12-20T12:00:00Z'){
  const {call,db,writes}=setup(t);
  const scope=cohort(db,'2026-12-20');
  const setTime=s=>t.mock.method(Date,'now',()=>Date.parse(s));
  setTime(now);
  const send=(email,body)=>call(learning,email,body);
  async function ok(body,email=owner){
    const r=await send(email,body);
    assert.equal(r.code,200,r.body.error);
    return r.body;
  }
  const dashboard=()=>ok({action:'dashboard',...lesson});
  const mine=async(email=learner)=>(await ok({action:'mine'},email)).items[0];
  const submit=(q,choice=0,app='A1')=>({action:'answer',app,rev:q.rev,quiz:q.quiz,used:q.used,answers:[choice]});
  return {db,scope,send,ok,dashboard,mine,submit,writes,setTime};
}
test('Тести. Підтверджений слухач і початок останнього дня за Києвом. Сервер приховує запитання та ключі',async t=>{
  const {db,send,ok,mine,writes}=studyAPI(t,'2026-12-19T21:59:59.999Z');
  assert.equal((await send(null,testQuiz)).code,401);
  assert.equal((await send(learner,testQuiz)).code,403);
  assert.deepEqual((await mine()).tests,[]);
  assert.equal(writes(),0);
  await ok({...testQuiz,state:'draft'});
  assert.deepEqual((await mine()).tests,[]);
  await ok(testQuiz);
  const s=await mine(),q=s.tests[0];
  assert.equal(s.tests.length,1);assert.equal(s.open,false);
  assert.equal(q.questions,undefined);
  const attack={action:'answer',app:'A1',quiz:q.quiz,rev:q.rev,answers:[0],used:0,score:100,open:true};
  assert.equal((await send(learner,attack)).code,403);
  assert.equal((await send(learner,{action:'issue',app:'A1'})).code,403);
  Date.now.mock.mockImplementation(()=>Date.parse('2026-12-19T22:00:00Z'));
  assert.deepEqual((await mine()).tests[0].questions,[{prompt:'Два плюс два?',options:['4','7']}]);
  assert.equal((await send(learner,{...attack,app:'A2'})).code,403);
  assert.equal((await send(learner,{...attack,answers:[]})).code,400);
  db.Enrollments[1][8]='other-uid';
  assert.equal(await mine(),undefined);
  db.Enrollments[1][8]='';db.Enrollments[1][9]='На розгляді';
  assert.equal(await mine(),undefined);
  assert.equal((await send(learner,attack)).code,403);
  assert.equal((await send(learner,{...lesson,action:'dashboard'})).code,403);
  assert.equal((await send(learner,{...lesson,action:'background'})).code,403);
  assert.equal(writes(),2);
});
test('Тести. Через 45 днів із новим набором зберігаються старі спроби та відкривається додаткова',async t=>{
  const {db,scope,send,ok,dashboard,mine,submit}=studyAPI(t);
  await ok(testQuiz);
  const q=(await mine()).tests[0],answer=submit(q,1);
  const one=await ok({...answer,score:100,passed:true},learner);
  assert.equal(one.result.passed,false);assert.deepEqual(one.result.notes,[]);
  assert.equal((await send(learner,answer)).code,409);
  assert.equal((await send(learner,{action:'issue',app:'A1'})).code,409);
  const next=intake.settings({newIntake:true,from:'2027-03-01',to:'2027-03-05',close:'2027-02-25'},scope,{status:'active'},4);
  next.cutoff=intake.cutoff(next.close,'Europe/Kyiv');
  db.Programs[1][14]=JSON.stringify(next);
  const second=[...db.Enrollments[1]];
  second[0]='A3';second[1]=next.cutoff/86400-20;db.Enrollments.push(second);
  await ok({...testQuiz,title:'Березень',intake:next.id});
  Date.now.mock.mockImplementation(()=>Date.parse('2027-02-03T12:00:00Z'));
  const items=(await ok({action:'mine'},learner)).items;
  assert.deepEqual(items.map(r=>[r.app,r.open,r.tests[0].title]),[['A1',true,'Розрахунки'],['A3',false,'Березень']]);
  const two=await ok(submit(items[0].tests[0],1),learner);
  assert.equal(two.tests[0].blocked,true);assert.equal(two.tests[0].questions,undefined);
  assert.equal((await send(learner,submit(two.tests[0]))).code,409);
  const extra={action:'extra',...lesson,app:'A1',quiz:q.quiz,rev:q.rev,extra:0};
  assert.equal((await send(learner,extra)).code,403);
  await ok(extra);
  assert.equal((await send(owner,extra)).code,409);
  const done=await ok(submit((await mine()).tests[0]),learner);
  assert.equal(done.complete,true);assert.equal(done.ready,false);assert.equal(done.result.used,3);
  assert.equal((await dashboard()).students[0].tests[0].passed,true);
  assert.equal((await send(learner,{action:'issue',app:'A1'})).code,409);
});
test('Тести. Редагування, застарілі запити, відсутність ліміту та обов’язкове проходження кожного тесту',async t=>{
  const {send,ok,dashboard,mine,submit}=studyAPI(t);
  await ok(testQuiz);
  const old=(await dashboard()).tests[0],before=(await mine()).tests[0];
  const update={...testQuiz,quiz:old.quiz,rev:old.id,threshold:0,limit:0};
  await ok(update);
  assert.equal((await send(owner,update)).code,409);
  assert.equal((await send(learner,submit(before))).code,409);
  await ok({...testQuiz,title:'Наступний'});
  const after=(await mine()).tests[0];
  assert.equal(after.max,0);
  const partial=await ok(submit(after,1),learner);
  assert.equal(partial.result.passed,true);
  assert.equal(partial.complete,false);
  assert.equal((await send(learner,{action:'issue',app:'A1'})).code,409);
  const finished=await ok(submit(partial.tests[1]),learner);
  assert.equal(finished.complete,true);
});
const blank='/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/wAALCAADAAQBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==';
const field={x:50,y:50,size:25,color:'#102b55'};
const template={...lesson,action:'template',first:25,prefix:'ПК 44550814',suffix:'-{рік}',basis:'pass',active:true,rev:'',jpg:blank,
  fields:{name:field,number:{...field,x:30,y:80},date:{...field,x:75,y:80}}};
test('Сертифікати. Паралельна видача, незмінні номер, ПІБ та версія бланка, приватний PDF',async t=>{
  const {db,send,ok,dashboard,mine,submit}=studyAPI(t,'2026-12-28T13:00:00Z');
  await ok({...template,active:false});
  const issue={action:'issue',app:'A1'};
  assert.equal((await send(learner,issue)).code,409);
  await ok(testQuiz);
  const other='else@example.org';
  const input=submit((await mine()).tests[0]);
  const two=await Promise.all([send(learner,input),send(learner,input)]);
  assert.equal(two.filter(r=>r.code===200).length,1);
  assert.equal((await mine()).tests[0].used,1);
  await ok(submit((await mine(other)).tests[0],0,'A2'),other);
  assert.equal((await dashboard()).registry.length,0);
  await ok({...template,jpg:'',rev:(await dashboard()).template.id});
  const [a,b,c]=await Promise.all([ok(issue,learner),ok({...issue,app:'A2'},other),ok(issue,learner)]);
  assert.deepEqual(a.certificate,c.certificate);
  assert.equal(a.certificate.date,'2026-12-28');
  assert.deepEqual([a.certificate.number,b.certificate.number].sort(),['ПК 44550814/000025-26','ПК 44550814/000026-26']);
  const d=await dashboard();
  assert.equal(d.registry.length,2);assert.equal(d.next,'ПК 44550814/000027-26');
  const doc={action:'pdf',id:a.certificate.id};
  assert.equal((await send(other,doc)).code,403);
  assert.equal((await send(learner,{...doc,action:'adminPdf'})).code,403);
  const pdf=await ok(doc,learner);
  assert.equal(Buffer.from(pdf.pdf,'base64').subarray(0,5).toString(),'%PDF-');
  db.Enrollments[1][3]='Інше ім’я';
  await ok({...template,rev:d.template.id,prefix:'СК',basis:'end',active:false,jpg:''});
  assert.deepEqual((await mine()).certificate,a.certificate);
  assert.equal((await dashboard()).registry.find(r=>r.id===doc.id).name,'Зразок Олена Сергіївна');
  assert.ok((await ok(doc,learner)).pdf);
  assert.ok((await ok({...doc,action:'adminPdf'})).pdf);
  assert.equal((await dashboard()).registry.length,2);
});
test('Сертифікати. Видача на сервері з датою кінця навчання. Дубль анкети не створює другого номера',async t=>{
  const {db,ok,mine,dashboard,submit}=studyAPI(t,'2027-01-15T22:00:00Z');
  const copy=[...db.Enrollments[1]];copy[0]='A3';db.Enrollments.push(copy);
  await ok({...template,basis:'end'});
  await ok(testQuiz);
  const answer=await ok(submit((await mine()).tests[0]),learner);
  assert.equal(answer.certificate.date,'2026-12-20');
  assert.equal(answer.certificate.number,'ПК 44550814/000025-26');
  const reg=(await dashboard()).registry;
  assert.equal(reg.length,1);assert.equal(reg[0].passed,'2027-01-16');
  const second=await ok({action:'issue',app:'A3'},learner);
  assert.deepEqual(second.certificate,answer.certificate);
  assert.equal((await dashboard()).registry.length,1);
});

test('Сертифікати. Дата українською за всі місяці і числовий формат старих бланків',()=>{
  const {format}=certificateDate;
  assert.equal(format('2026-01-03'),'03.01.2026');
  assert.equal(format('2026-12-20','numeric'),'20.12.2026');
  assert.equal(format('2026-12-20','long'),'20 грудня 2026 року');
  assert.equal(format('2026-12-20','short'),'20 грудня 2026 р.');
  assert.equal(format('2026-12-20','quoted'),'«20» грудня 2026 року');
  assert.equal(format('2028-02-29','long'),'29 лютого 2028 року');
  const months='січня лютого березня квітня травня червня липня серпня вересня жовтня листопада грудня'.split(' ');
  months.forEach((name,i)=>{
    const iso='2027-'+String(i+1).padStart(2,'0')+'-05';
    assert.equal(format(iso,'long'),'5 '+name+' 2027 року');
  });
});

test('Сертифікати. Формат дати зберігається з версією шаблону, зразок не змінює реєстр',async t=>{
  const {send,ok,dashboard,mine,submit}=studyAPI(t,'2027-01-15T09:00:00Z');
  const render=t.mock.method(certificate,'pdf');
  assert.equal((await send(owner,{...template,dateFormat:'arbitrary'})).code,400);
  await ok({...template,basis:'end',dateFormat:'long'});
  const saved=(await dashboard()).template;
  assert.equal(saved.dateFormat,'long');
  const edit={...template,rev:saved.id,jpg:''};
  await ok({...edit,action:'preview',dateFormat:'short'});
  assert.equal(render.mock.calls.at(-1).arguments[0].dateFormat,'short');
  assert.equal((await dashboard()).template.id,saved.id);
  assert.equal((await dashboard()).registry.length,0);
  await ok(testQuiz);
  const result=await ok(submit((await mine()).tests[0]),learner);
  const {id,date,number}=result.certificate;
  assert.equal(date,'2026-12-20');
  assert.equal(number,'ПК 44550814/000025-26');
  await ok({...edit,dateFormat:'quoted'});
  assert.equal((await dashboard()).template.dateFormat,'quoted');
  for(const [action,who] of [['pdf',learner],['adminPdf',owner]]){
    assert.ok((await ok({action,id},who)).pdf);
    const [version,doc]=render.mock.calls.at(-1).arguments;
    assert.equal(version.id,saved.id);
    assert.equal(certificateDate.format(doc.date,version.dateFormat),'20 грудня 2026 року');
  }
  // A browser that loaded the old editor must not erase the chosen format.
  await ok({...edit,rev:(await dashboard()).template.id});
  assert.equal((await dashboard()).template.dateFormat,'quoted');
  assert.equal((await dashboard()).registry.length,1);
});

test('Мої програми. Теми лише для зарахованих, версія, порядок та порожній блок тестів',async t=>{
  const {db,mine,ok,send,dashboard}=studyAPI(t);
  assert.equal((await mine()).opens,'2026-12-20');
  const input={...lesson,action:'topics',rev:'',topics:[{title:'День 1',body:'Облік',links:[]},
    {title:'День 2',body:'',links:[{title:'Файл',url:'https://example.org/x',kind:'link'}]}]};
  assert.equal((await send(learner,input)).code,403);
  await ok(input);
  assert.deepEqual((await mine()).topics,input.topics);
  assert.equal((await send(owner,input)).code,409);
  input.rev=(await dashboard()).topicRev;
  input.topics.reverse();
  await ok(input);
  assert.deepEqual((await mine()).topics,input.topics);
  input.rev=(await dashboard()).topicRev;
  input.topics[0].links[0].url='javascript:bad';
  assert.equal((await send(owner,input)).code,400);
  db.Enrollments[1][9]='На розгляді';
  assert.equal(await mine(),undefined);
});
test('Мої програми. Адміністратор прив’язує стару підтверджену заявку лише до власної програми',async t=>{
  const {db,mine,ok,send,dashboard}=studyAPI(t);
  db.Enrollments[1][1]='';db.Enrollments[1][16]='';
  assert.equal(await mine(),undefined);
  const [p]=(await dashboard()).unassigned;
  const bind={action:'bind',...lesson,...p};
  assert.equal((await send(learner,bind)).code,403);
  assert.equal((await send(owner,{...bind,app:'A2'})).code,409);
  await ok(bind);
  await ok(testQuiz);
  assert.equal((await mine()).tests.length,1);
  assert.equal((await send(owner,bind)).code,409);
  db.Enrollments[1][9]='Відхилено';
  assert.equal(await mine(),undefined);
});
test('Індивідуальне відкриття тільки для обраного слухача, повернення до графіка, без раннього PDF',async t=>{
  const {db,send,ok,dashboard,mine,submit}=studyAPI(t,'2026-12-19T12:00:00Z');
  await ok(testQuiz);await ok(template);
  const q=(await mine()).tests[0];
  const grant={...lesson,action:'access',app:'A1',quiz:q.quiz,rev:q.rev,accessRev:'',enabled:true};
  assert.equal((await send(learner,grant)).code,403);
  await ok(grant);
  assert.equal((await mine()).tests[0].open,true);
  assert.equal((await mine(db.Enrollments[2][2])).tests[0].open,false);
  const rev=() => dashboard().then(d=>d.students[0].tests[0].accessRev);
  await ok({...grant,enabled:false,accessRev:await rev()});
  assert.equal((await mine()).tests[0].open,false);
  await ok({...grant,accessRev:await rev()});
  const result=await ok(submit(q),learner);
  assert.equal(result.result.passed,true);
  assert.equal(result.ready,false);
  assert.equal((await send(learner,{action:'issue',app:'A1'})).code,403);
  Date.now.mock.mockImplementation(()=>Date.parse('2026-12-19T22:00:00Z'));
  assert.equal((await mine()).ready,true);
});
test('Призначений тест не показується всій групі, доступ не дає нових спроб',async t=>{
  const {db,send,ok,mine,dashboard,submit}=studyAPI(t);
  await ok({...testQuiz,audience:'assigned',limit:1});
  const q=(await dashboard()).tests[0];
  const ref={app:'A1',quiz:q.quiz,rev:q.id};
  assert.equal((await mine()).tests.length,0);
  assert.equal((await send(learner,{...ref,action:'start',used:0})).code,403);
  await ok({...lesson,...ref,action:'access',accessRev:'',enabled:true});
  assert.equal((await mine(db.Enrollments[2][2])).tests.length,0);
  const done=await ok(submit((await mine()).tests[0],1),learner);
  assert.equal(done.tests[0].blocked,true);
});
test('Час за Києвом. Літній час, перевірка дат, спроба закривається за загальним строком',async t=>{
  const {ok,send,mine,submit,dashboard}=studyAPI(t,'2027-06-14T20:59:59Z');
  const opens='2027-06-15T00:00',closes='2027-06-15T00:05';
  for(const patch of [{opens,closes:opens},{opens:'2027-02-30T10:00'},{minutes:-1},{minutes:1441},{minutes:0.5}]){
    assert.equal((await send(owner,{...testQuiz,...patch})).code,400);
  }
  await ok({...testQuiz,opens,closes,minutes:20});
  const q=(await mine()).tests[0],req={...submit(q),action:'start'};
  assert.equal(q.open,false);
  assert.equal((await send(learner,req)).code,403);
  Date.now.mock.mockImplementation(()=>Date.parse('2027-06-14T21:00:00Z'));
  const s=(await ok(req,learner)).tests[0];
  assert.equal(s.expires,Date.parse('2027-06-14T21:05:00Z'));
  Date.now.mock.mockImplementation(()=>s.expires);
  assert.equal((await dashboard()).students[0].tests[0].used,1);
  const state=await ok({...submit(q),session:s.session},learner);
  assert.equal(state.result.passed,false);assert.equal(state.result.expired,true);
  assert.equal(state.tests[0].open,false);
  assert.equal((await send(learner,{...req,used:1})).code,403);
});
test('Серверний таймер. Оновлення та дві вкладки, автоматична оцінка збереженої відповіді, захист від пізнього редагування',async t=>{
  const {ok,send,mine,submit,dashboard}=studyAPI(t);
  await ok({...testQuiz,minutes:1});
  const q=(await mine()).tests[0],req={...submit(q),action:'start'};
  assert.equal(q.questions,undefined);assert.equal(q.expires,null);
  assert.equal((await send(learner,submit(q))).code,409);
  const [a,b]=await Promise.all([ok(req,learner),ok(req,learner)]);
  const s=a.tests[0];
  assert.equal(s.session,b.tests[0].session);
  assert.equal(s.expires,Date.now()+60000);
  assert.equal(s.questions[0].key,undefined);
  const draft={...submit(q,1),action:'draft',session:s.session};
  await ok(draft,learner);
  Date.now.mock.mockImplementation(()=>s.expires-1);
  assert.equal((await ok(req,learner)).tests[0].expires,s.expires);
  assert.deepEqual((await mine()).tests[0].draft,[1]);
  Date.now.mock.mockImplementation(()=>s.expires);
  const late=await ok({...submit(q),session:s.session,expires:s.expires+600000},learner);
  assert.equal(late.result.score,0);assert.equal(late.result.expired,true);
  assert.equal((await send(learner,draft)).code,409);
  const next=(await ok({...req,used:1},learner)).tests[0];
  await ok({...draft,used:1,answers:[0],session:next.session},learner);
  Date.now.mock.mockImplementation(()=>next.expires+90000);
  assert.equal((await mine()).tests[0].passed,true);
  assert.deepEqual((await dashboard()).students[0].tests[0].history.map(a=>a.score),[0,100]);
});
test('Зміни під час відліку діють для наступної спроби, відкрита спроба зберігає попередню редакцію',async t=>{
  const {db,ok,dashboard,mine,submit}=studyAPI(t);
  await ok({...testQuiz,minutes:2});
  const q=(await mine()).tests[0],ref={...submit(q),action:'start'};
  const started=(await ok(ref,learner)).tests[0];
  const changed={...testQuiz,quiz:q.quiz,rev:q.rev,minutes:7,threshold:0,title:'Нова редакція'};
  await ok(changed);
  const resumed=(await mine()).tests[0];
  assert.equal(resumed.rev,q.rev);
  assert.equal(resumed.expires,started.expires);
  assert.equal((await mine(db.Enrollments[2][2])).tests[0].minutes,7);
  assert.equal((await dashboard()).students[0].tests[0].session,started.session);
  const failed=await ok({...submit(q,1),session:started.session},learner);
  assert.equal(failed.result.passed,false);
  assert.equal(failed.tests[0].title,'Нова редакція');
  assert.equal(failed.tests[0].minutes,7);
  assert.equal(failed.tests[0].used,1);
});

test('Сторінка «Мої програми» повертає тільки власні підтверджені програми без рахунків і персональних даних',async t=>{
  const {db,ok}=studyAPI(t);
  db.Programs[1][12]=JSON.stringify([{title:'Конспект',access:'enrolled',kind:'text',text:'Нотатки'}]);
  const mine=async()=>ok({action:'mine'},learner);
  const before=await mine();
  assert.equal(before.canAdmin,false);
  assert.deepEqual(before.programs,[{applicationId:'A1',programTitle:'Практичний курс Excel',hours:'',
    materials:[{kind:'text',access:'enrolled',title:'Конспект',text:'Нотатки'}]}]);
  db.Enrollments[1][9]='На розгляді';
  assert.deepEqual((await mine()).programs,[]);
  db.Enrollments[1][9]='Зараховано';db.Enrollments[1][8]='another-account';
  assert.deepEqual((await mine()).programs,[]);
  db.Enrollments[1][8]='';db.Enrollments[1][1]='';
  const pending=await mine();
  assert.equal(pending.programs.length,1);
  assert.deepEqual(pending.items,[]);
});

test('Головний банер зберігає фото при зміні режиму й підтримує попередні макети',()=>{
  const data=sample(),b=data.blocks[0];
  b.photo='data:image/jpeg;base64,/9j/AA==';
  const read=()=>decodePage(encodePage(cleanPage(data))).blocks[0];
  assert.equal(read().media,'campus');
  b.clip='https://assets.example.org/intro.mp4?version=3';
  for(const mode of ['video','photo','none','campus']){
    b.media=mode;
    const result=read();
    assert.equal(result.media,mode);
    assert.equal(result.clip,b.clip);
    assert.equal(result.photo,b.photo);
  }
});
test('Банер відхиляє непридатні відеопосилання, невідомі режими та порожнє фото',()=>{
  const data=sample(),b=data.blocks[0];
  for(const m of ['banner','photo','video']){
    b.media=m;assert.throws(()=>cleanPage(data));
  }
  for(const clip of ['http://a.example/b.mp4','https://a.example/b.mp4/test','javascript:alert(1)','https://youtube.com/watch?v=clip.mp4','https://name:pass@a.example/b.mp4']){
    b.clip=clip;assert.throws(()=>cleanPage(data));
  }
  b.clip='https://a.example/test.WebM';
  assert.equal(cleanPage(data).blocks[0].clip,b.clip);
});
