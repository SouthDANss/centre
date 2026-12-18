import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash,randomUUID,randomBytes} from 'node:crypto';
import {checkLink,checkEnv,sdkConfig,deploymentId} from '../tools/setup.mjs';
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
    console:{log(){}},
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
    Utilities:{DigestAlgorithm:{},Charset:{},computeDigest:(_,s)=>[...createHash('sha256').update(s).digest()],getUuid:randomUUID},
    UrlFetchApp:{fetch(url){
      state.auth.push(url.split(':').at(-1).split('?')[0]);return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({localId:'uid-A'})};
    }}
  });
  const run=src=>vm.runInContext(src,ctx);
  run(source);run('setupDpu();setupDpu();');
  const post=body=>{ctx.event={postData:{contents:JSON.stringify(body)}};return run('doPost(event)');};
  const submit=(id,email)=>{
    const data={'ПІБ':'=1+2','Електронна пошта':email,'Навчальна програма':'Тестова програма ДПУ'};
    ctx.event={source:form,response:{getId:()=>id,getTimestamp:()=>new Date(),getItemResponses:()=>Object.keys(data).map(k=>({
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
test('Прив’язка Vercel і збереження наявних значень',()=>{
  const good={id:'prj_X',link:{org:'SouthDANss',repo:'centre',type:'github'}};
  assert.equal(checkLink(good),good.id);assert.throws(()=>checkLink({...good,link:{...good.link,org:'other'}}));
  const env=[{key:'APPS_SCRIPT_URL',id:'Ea',target:['production']}];
  assert.throws(()=>checkEnv(env,{saved:{}}));
  assert.deepEqual(checkEnv(env,{saved:{APPS_SCRIPT_URL:'Ea'}}),['APPS_SCRIPT_URL']);
  assert.deepEqual(sdkConfig({sdkConfig:sdk},sdk.projectId),sdk);
  assert.throws(()=>sdkConfig(sdk,'another-project'));
  const id='AKfy'+'0'.repeat(25);
  assert.equal(deploymentId('- '+id+' @1 - DPU-abc','DPU-abc'),id);
});
async function request(fn,token='token'){
  const res={setHeader(){},status(code){this.code=code;return this;},json(body){this.body=body;}};
  await fn({headers:{authorization:token?'Bearer '+token:''},method:'GET',query:{email:'other@example.org'}},res);
  return res;
}
test('Firebase перевіряє адресу до доступу, Vercel ігнорує email з URL, секрет не переходить за редиректом',async t=>{
  const {activate,post,submit,state}=fakeGoogle();activate();submit('r','a@example.org');
  state.sheets.Programs.rows[1].push('службова колонка');
  const prev=global.fetch;t.after(()=>{global.fetch=prev;});
  Object.assign(process.env,{FIREBASE_WEB_API_KEY:sdk.apiKey,APPS_SCRIPT_SHARED_SECRET:secret,APPS_SCRIPT_URL:'https://script.google.com/macros/s/TEST/exec'});
  let calls=0,verified=false,payload;
  global.fetch=async (url,options)=>{
    if(String(url).includes('identitytoolkit'))return Response.json({users:[{localId:'uid-A',email:'a@example.org',emailVerified:verified}]});
    if(String(url).startsWith('https://script.google.com/')){
      calls++;payload=post(JSON.parse(options.body));
      return new Response(null,{status:302,headers:{location:'https://script.googleusercontent.com/data'}});
    }
    assert.equal(options.body,undefined);return Response.json(payload);
  };
  assert.equal((await request(portal,'')).code,401);
  assert.equal((await request(portal)).code,403);assert.equal(calls,0);
  verified=true;assert.equal((await request(portal)).body.enrollments.length,1);
  const r=await request(catalog);assert.equal(r.code,200);assert.equal(r.body.firebase.projectId,sdk.projectId);
  assert.equal(r.body.programs.length,1);assert.equal(JSON.stringify(r.body).includes(secret),false);
  assert.equal(JSON.stringify(r.body).includes('службова колонка'),false);
  global.fetch=async()=>new Response(null,{status:302,headers:{location:'https://example.org'}});
  assert.equal((await request(catalog)).code,503);
});
test('Клієнт підставляє вибрану програму в Google Form і вимикає реєстрацію для чернетки',async()=>{
  const nodes=new Map();
  function node(){
    return {classList:{toggle(){},add(){},remove(){}},events:{},setAttribute(){},focus(){},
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
  const simulate=async()=>{
    vm.runInNewContext(app,{document,URL,window:{DPU_CONFIG_READY:cfg}});
    await new Promise(resolve=>setImmediate(resolve));
    button.events.click();
  };
  await simulate();get('#modalRegister').events.click();
  const uri=new URL(get('#googleFormFrame').src);
  assert.equal(uri.searchParams.get('entry.123'),cfg.programs[0].title);
  assert.equal(uri.searchParams.get('embedded'),'true');
  assert.equal(new URL(get('#externalFormLink').href).searchParams.has('embedded'),false);
  cfg.googleFormUrl='';await simulate();
  assert.equal(get('#modalRegister').disabled,true);
});
