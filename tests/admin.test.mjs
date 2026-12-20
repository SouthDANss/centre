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
    const [,name,col,row,col2,row2]=s.match(/^(\w+)!([A-Z])(\d*)(?::([A-Z])(\d*))?$/);
    return {tab:db[name],x:col.charCodeAt()-65,y:Number(row||1)-1,x2:(col2||col).charCodeAt()-64,y2:+row2||db[name].length};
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
  assert.equal((await mine()).materials.length,3);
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
