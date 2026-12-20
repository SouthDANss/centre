import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash,randomUUID,randomBytes} from 'node:crypto';

import portal from '../api/portal.js';
import catalog from '../api/catalog.js';
const secret=randomBytes(32).toString('hex');
const sdk={projectId:'test-project',apiKey:'fake-key-not-for-live-usage',appId:'1:123:web:abc'};
const source=readFileSync(new URL('../google-apps-script/Code.gs',import.meta.url),'utf8')
  .replace('const DPU_BOOT = null;', 'const DPU_BOOT = '+JSON.stringify({...sdk,hash:createHash('sha256').update(secret).digest('hex')})+';');
function fakeGoogle(){
  const state={props:{},forms:0,books:0,sheets:{},items:[],triggers:[],auth:[]};
  const chain=(x={})=>new Proxy(x,{get:(t,k,p)=>k in t?t[k]:()=>p});
  function sheet(name) {
    const rows=[];
    const tab=chain({rows,getLastRow:()=>rows.length,
      setName(n){delete state.sheets[name];state.sheets[n]=this;},
      appendRow(v){rows.push([...v]);},
      getRange:(i,j,r=1,c=1)=>chain({
        setValues(v){v.forEach((row,n)=>{rows[i-1+n]=[...row];});return this;},
        getDisplayValue(){return this.getDisplayValues()[0]?.[0]||"";},
        getDisplayValues(){return rows.slice(i-1,i+r-1).map(row=>row.slice(j-1,j+c-1).map(String));},
        setValue(v){rows[i-1][j-1]=v;}
      })});
    state.sheets[name]=tab;return tab;
  }
  const ss=chain({getId:()=>'book',getUrl:()=>'private-sheet',insertSheet:sheet,getSheets:()=>Object.values(state.sheets),
    getSheetByName:k=>state.sheets[k]});
  const item=type=>{
    let title='';
    const q=chain({type,setTitle(t){title=t;return this;},getTitle:()=>title,asListItem(){return this;},
      setChoiceValues(names){state.choices=[...names];return this;}});
    state.items.push(q);return q;
  };
  const form=chain({getId:()=>'form',getEditUrl:()=>'private-form',getItems:type=>state.items.filter(q=>!type||type===q.type),
    getPublishedUrl:()=>'https://docs.google.com/forms/d/e/fake/viewform',isPublished:()=>!!state.published,
    isAcceptingResponses:()=>!!state.open,setAcceptingResponses:v=>{state.open=v;},getDestinationType:()=>state.dest,
    getDestinationId:()=>state.dest,setDestination:(_,id)=>{state.dest=id;},addTextItem:()=>item('TEXT'),addListItem:()=>item('LIST'),
    createResponse:()=>chain({toPrefilledUrl:()=>'?entry.123=value'})});
  const ctx=vm.createContext({
    console:{log(){},warn(){}},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>state.props[k],setProperty:(k,v)=>state.props[k]=v,
      setProperties:x=>Object.assign(state.props,x)})},
    SpreadsheetApp:{create(){state.books++;sheet('first');return ss;},openById:()=>ss,flush(){}},
    FormApp:{create(t,p){state.forms++;state.published=p;return form;},DestinationType:{SPREADSHEET:1},ItemType:{LIST:'LIST'},
      openById:()=>form,createTextValidation:()=>chain()},
    ScriptApp:{getProjectTriggers:()=>state.triggers,newTrigger(name){
      let id;return chain({forForm(f){id=f.getId();return this;},forSpreadsheet(s){id=s.getId();return this;},
        create(){state.triggers.push({getHandlerFunction:()=>name,getTriggerSourceId:()=>id});}});}},
    ContentService:{MimeType:{JSON:1},createTextOutput:text=>({setMimeType:()=>JSON.parse(text)})},
    LockService:{getScriptLock:()=>chain()},
    Utilities:{formatDate:(date,timeZone,fmt)=>{
      assert.equal(fmt,'yyyy-MM-dd');return date.toLocaleDateString('sv-SE',{timeZone});
    },DigestAlgorithm:{},Charset:{},computeDigest:(_,s)=>[...createHash('sha256').update(s).digest()],getUuid:randomUUID},
    UrlFetchApp:{fetch(url){
      state.auth.push(url.split(':').at(-1).split('?')[0]);return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({localId:'uid-A'})};
    }}
  });
  const run=src=>vm.runInContext(src,ctx);
  run(source);run('setupDpu();setupDpu();');
  const post=body=>{ctx.event={postData:{contents:JSON.stringify(body)}};return run('doPost(event)');};
  const submit=(id,email,title='Тестова програма ДПУ',when=new Date())=>{
    const data={'ПІБ':'=1+2','Електронна пошта':email,'Навчальна програма':title};
    ctx.event={source:form,response:{getId:()=>id,getTimestamp:()=>when,getItemResponses:()=>Object.keys(data).map(k=>({
      getItem:()=>({getTitle:()=>k}),getResponse:()=>data[k]}))}};
    run('onRegistrationFormSubmit(event)');
  };
  return {run,state,post,submit,activate(){
    state.sheets.Programs.rows[1][10]='active';state.published=true;run('syncPrograms()');
  }};
}
test('Зв’язок, приватна чернетка, повторне налаштування, синхронізація',()=>{
  const {state,post,run,activate}=fakeGoogle();
  assert.equal(state.forms,1);assert.equal(state.books,1);assert.equal(state.items.length,6);assert.equal(state.published,false);
  assert.equal(state.triggers.length,2);assert.equal(post({action:'health',secret}).linked,true);
  assert.equal(post({action:'catalog',secret}).programs.length,0);
  assert.equal(post({action:'health',secret:'wrong'}).error,'denied');
  assert.equal(run('doGet()').programs,undefined);
  activate();assert.deepEqual(state.choices,['Тестова програма ДПУ']);assert.equal(post({action:'catalog',secret}).entry,'entry.123');
});
test('Один запис на подію, пароль не потрапляє до таблиці, різні заявки, приватні поля',()=>{
  const {state,post,submit,activate}=fakeGoogle();activate();
  submit('r1','A@Example.org');submit('r1','a@example.org');submit('r2','a@example.org');
  const rows=state.sheets.Enrollments.rows;
  assert.equal(rows.length,3);assert.equal(rows[1][3],"'=1+2");
  assert.deepEqual(state.auth,['signUp','sendOobCode']);
  rows[1][13]='https://example.org/invoice';
  const get=(uid,email)=>post({secret,action:'myEnrollments',email,uid}).enrollments;
  assert.equal(get('uid-A','a@example.org').length,2);
  assert.equal(get('uid-A','a@example.org')[0].invoiceUrl,rows[1][13]);
  assert.equal(get('uid-B','a@example.org').length,0);
  assert.equal(get('uid-A','b@example.org').length,0);
  const publicText=JSON.stringify(post({secret,action:'catalog'}));
  for (const x of ['@example.org','invoice',secret,'private-sheet']) assert.equal(publicText.includes(x),false);
});
test('Закрита програма з активним статусом у таблиці зникає з форми. Стара вкладка не створює заявку',()=>{
  const {state,run,submit,activate}=fakeGoogle();activate();
  const rows=state.sheets.Programs.rows;
  rows[0][14]='DPU_Intake';
  const dated=(id,title,close)=>{const row=[...rows[1]];row[0]=id;row[1]=title;
    row[14]=JSON.stringify({id,close,details:'private'});rows.push(row);return row;};
  const expired=dated('old','Минулий набір','2025-12-19');
  dated('new','Чинний набір','2099-12-19');
  dated('bad','Некоректна дата','2099-02-31');
  run('syncAdminChanges()');
  assert.deepEqual(state.choices,['Тестова програма ДПУ','Чинний набір']);
  assert.ok(!JSON.stringify(run('programs_(book_())')).includes('private'));
  const applicants=state.sheets.Enrollments.rows;
  submit('late','late@example.org','Минулий набір',new Date('2025-12-19T22:00:00Z'));
  submit('bad','bad@example.org','Некоректна дата');
  assert.equal(applicants.length,1);
  assert.deepEqual(state.auth,[]);
  expired[10]='closed';
  submit('timely','a@example.org','Минулий набір',new Date('2025-12-19T21:59:59.999Z'));
  assert.equal(applicants[1][16],'old');
  submit('new','b@example.org','Чинний набір');
  assert.equal(applicants[2][16],'new');
  rows[1][10]=rows[3][10]='hidden';
  run('syncAdminChanges()');
  assert.equal(state.open,false);
  assert.deepEqual(state.choices,['Набір поки закрито']);
  submit('hidden','hidden@example.org','Чинний набір');
  assert.equal(applicants.length,3);
});
async function request(fn,token='token'){
  const res={setHeader(){},status(code){this.code=code;return this;},json(body){this.body=body;}};
  await fn({headers:{authorization:token?'Bearer '+token:''},method:'GET',query:{email:'other@example.org'}},res);
  return res;
}
test('Маніфест залишає вебдодаток приватним',()=>{
  const manifest=JSON.parse(readFileSync(new URL('../google-apps-script/appsscript.json',import.meta.url),'utf8'));
  assert.equal(manifest.webapp.access,'MYSELF');
  assert.ok(!manifest.oauthScopes.some(scope=>/auth\/(iam|service.management)/.test(scope)));
});
test('Сайт читає лише дозволені поля. Вхід, ізоляція заявок, рахунки та закриття набору',async t=>{
  const {activate,run,submit,state}=fakeGoogle();
  assert.equal(state.sheets.Site.rows[1][0],'');
  activate();submit('r1','a@example.org');submit('r2','b@example.org');
  const db=state.sheets;
  db.Enrollments.rows[0].push('ProgramID','InvoiceDetails');
  db.Programs.rows[0].push('price','materials');
  db.Site.rows[0].push('SyncedPrograms');
  db.Enrollments.rows[1][10]='Оплачено';
  db.Enrollments.rows[1][13]='https://example.org/invoice-a';
  db.Enrollments.rows[2][13]='https://example.org/invoice-b';
  const prev=global.fetch;t.after(()=>{global.fetch=prev;});
  const id='test-sheet-dpu-1234567890';
  const token=claims=>'header.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.signature';
  const oidc=token({iss:'https://oidc.vercel.com/southdanss-projects',sub:'owner:southdanss-projects:project:centre:environment:production'});
  Object.assign(process.env,{NODE_ENV:'test',FIREBASE_WEB_API_KEY:sdk.apiKey,DPU_SHEET_ID:id,TEST_OIDC:oidc});
  delete process.env.VERCEL_ENV;delete process.env.VERCEL;
  let calls=0,verified=false,uid='uid-A';
  global.fetch=async (url,options)=>{
    const uri=new URL(url);
    assert.equal(options.redirect,'error');
    if(uri.hostname==='identitytoolkit.googleapis.com')return Response.json({users:[{localId:uid,email:'a@example.org',emailVerified:verified}]});
    calls++;
    if(uri.hostname==='sts.googleapis.com'){
      assert.equal(JSON.parse(options.body).subjectToken,oidc);
      return Response.json({access_token:'test-sts'});
    }
    if(uri.hostname==='iamcredentials.googleapis.com'){
      assert.equal(options.headers.Authorization,'Bearer test-sts');
      assert.deepEqual(JSON.parse(options.body).scope,['https://www.googleapis.com/auth/spreadsheets.readonly']);
      return Response.json({accessToken:'test-sheets'});
    }
    assert.equal(uri.hostname,'sheets.googleapis.com');
    assert.equal(options.headers.Authorization,'Bearer test-sheets');
    const ranges=uri.searchParams.getAll('ranges');
    const sets={
      'Enrollments!Q:S':db.Enrollments.rows.map(r=>r.slice(16,19)),
      'Access!A:D':[['Email','State','ChangedBy','ChangedAt']],
      'Posts!A:H':[['ID','Title','Body','Link','State','Created','Updated']],
      'Brand!A1:C2':[['Primary','Accent','Logo']],
      'Programs!A:O':db.Programs.rows,'Site!A1:C2':db.Site.rows,
      'Enrollments!A:C':db.Enrollments.rows.map(r=>r.slice(0,3)),'Enrollments!H:N':db.Enrollments.rows.map(r=>r.slice(7,14))};
    assert.deepEqual(ranges,ranges[0].startsWith('Programs')?['Programs!A:O','Site!A1:C2','Brand!A1:C2','Posts!A:H']:['Enrollments!A:C','Enrollments!H:N','Enrollments!Q:S','Programs!A:O','Access!A:D']);
    return Response.json({spreadsheetId:id,valueRanges:ranges.map(k=>({values:sets[k]}))});
  };
  const access=()=>request(portal,token({aud:'centre-20930',iss:'https://securetoken.google.com/centre-20930',sub:uid,email:'a@example.org',email_verified:true}));
  assert.equal((await request(portal,'')).code,401);
  assert.equal((await access()).code,403);assert.equal(calls,0);
  verified=true;const mine=await access();
  assert.equal(mine.code,200);assert.equal(mine.body.enrollments.length,1);
  assert.equal(mine.body.enrollments[0].invoiceUrl,'https://example.org/invoice-a');
  assert.equal(mine.body.enrollments[0].paymentStatus,'Оплачено');
  uid='uid-B';assert.equal((await access()).body.enrollments.length,0);
  const r=await request(catalog);assert.equal(r.code,200);assert.equal(r.body.firebase.projectId,'centre-20930');
  assert.equal(r.body.programs.length,1);assert.equal(r.body.entry,'entry.123');
  for (const value of [secret,'@example.org','invoice-a','test-sheets',id,oidc]) assert.ok(!JSON.stringify(r.body).includes(value));
  const courses=db.Programs.rows;
  courses[0].push('Cover','DPU_Intake');
  const expired=[...courses[1]];expired[0]='old';expired[1]='Завершена програма';
  courses.push(expired);
  run('syncPrograms()');
  expired[14]=JSON.stringify({id:'prior',close:'2025-03-02',from:'2025-03-03',to:'2025-03-05',due:'2025-03-02'});
  const before=(await request(catalog)).body;
  assert.equal(before.googleFormUrl,'');
  assert.equal(before.programs[1].dates.closed,true);
  run('syncAdminChanges()');
  const after=(await request(catalog)).body;
  assert.equal(after.googleFormUrl,r.body.googleFormUrl);
  assert.ok(after.googleFormUrl);
  assert.equal(after.programs.length,2);
  assert.deepEqual(state.choices,['Тестова програма ДПУ']);
  courses.pop();
  db.Programs.rows[1][10]='hidden';run('syncPrograms()');
  const closed=(await request(catalog)).body;
  assert.equal(closed.googleFormUrl,'');assert.equal(closed.programs.length,0);
  db.Programs.rows[0][1]='unexpected';assert.equal((await request(catalog)).code,503);
  assert.equal((await request(portal,token({aud:'other'}))).code,401);
});
test('Клієнт підставляє вибрану програму в Google Form і вимикає реєстрацію для чернетки',async()=>{
  const nodes=new Map();
  function node(){
    return {classList:{toggle(){},add(){},remove(){},contains(){return true;}},events:{},setAttribute(){},focus(){},
      addEventListener(key,fn){this.events[key]=fn;},querySelector(){return node();},querySelectorAll(){return [];}};
  }
  function get(s) {if(!nodes.has(s))nodes.set(s,node());return nodes.get(s);}
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  for (const [,id] of html.matchAll(/id="(\w+)"/g)) get('#'+id);
  const button=node();button.dataset={open:'12'};
  get('#programGrid').querySelectorAll=()=>[button];
  const app=readFileSync(new URL('../app.js',import.meta.url),'utf8');
  const cfg={programs:[{id:'12',title:'Фінанси & право',category:'Категорія',format:'Очна'}],
    googleFormUrl:'https://docs.google.com/forms/d/e/example/viewform',entry:'entry.123'};
  const document={getElementById:id=>get('#'+id),querySelector:s=>s.startsWith('#')?get(s):null,querySelectorAll:()=>[],body:node(),addEventListener(){}};
  let latest=cfg;
  const simulate=async()=>{
    const fetch=async()=>({ok:true,json:async()=>latest});
    vm.runInNewContext(app,{document,URL,fetch,AbortSignal,window:{DPU_CONFIG_READY:cfg}});
    await new Promise(resolve=>setImmediate(resolve));
    button.events.click();
  };
  await simulate();await get('#modalRegister').events.click();
  const uri=new URL(get('#googleFormFrame').src);
  assert.equal(uri.searchParams.get('entry.123'),cfg.programs[0].title);
  assert.equal(uri.searchParams.get('embedded'),'true');
  assert.equal(new URL(get('#externalFormLink').href).searchParams.has('embedded'),false);
  latest={...cfg,googleFormUrl:''};
  get('#googleFormFrame').src='about:blank';
  await simulate();await get('#modalRegister').events.click();
  assert.equal(get('#googleFormFrame').src,'about:blank');
  cfg.googleFormUrl='';await simulate();
  assert.equal(get('#modalRegister').disabled,true);
});
