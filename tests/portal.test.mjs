import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../portal.html',import.meta.url),'utf8');
const script=readFileSync(new URL('../portal.js',import.meta.url),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));

// Only expose elements which actually exist in the deployed template.
function setup({withoutRefresh=false,restore=false,verified=true,signIn,request,delayNotice=false,fastTimers=false}={}) {
  const nodes=new Map();
  for (const [tag,id] of html.matchAll(/<[a-z][^>]*?\bid="([^"]+)"[^>]*>/gi)) {
    if(withoutRefresh && id==='refreshAccount') continue;
    nodes.set('#'+id,{hidden:/\bhidden\b/.test(tag),value:'',textContent:'',innerHTML:'',disabled:false,
      events:{},addEventListener(name,cb){this.events[name]=cb;},
      replaceChildren(){this.innerHTML='';},setAttribute(){},
      fire(name){return this.events[name]({preventDefault(){},currentTarget:this});}});
  }
  const $=id=>nodes.get(id)??null;
  const doc={querySelector:$,querySelectorAll:()=>[]};
  let calls=0,listener,checks=0;
  const user={uid:'member',email:'listener@example.org',emailVerified:verified,
    async reload(){user.emailVerified=true;}, async getIdToken(){return 'test-token';}};
  const auth={
    currentUser:restore?user:null,
    onAuthStateChanged(callback){listener=callback;queueMicrotask(()=>callback(this.currentUser));},
    async signInWithEmailAndPassword(){
      checks++;
      if(signIn)return signIn();
      this.currentUser=user;
      if (!delayNotice) listener({...user});
      return {user};
    },
    async signOut(){this.currentUser=null;listener(null);}
  };
  const context={window:{DPU_CONFIG_READY:Promise.resolve({firebase:{apiKey:'test'}}),firebase:true},
    firebase:{apps:[1],auth:()=>auth},document:doc,URL,AbortController,AbortSignal,clearTimeout,
    setTimeout:fastTimers?(fn=>setTimeout(fn,5)):setTimeout,
    fetch:async (url,options)=>{
      calls++;
      assert.equal(url,'/api/portal');assert.equal(options.headers.Authorization,'Bearer test-token');
      if(request)return request();
      return Response.json({enrollments:[{programTitle:'Навчальна програма',invoiceUrl:'https://example.org/invoice'}]});
    }};
  return {$,calls:()=>calls,checks:()=>checks,start:async()=>{await vm.runInNewContext(script,context);await flush();}};
}

test('Кнопка оновлення існує у шаблоні кабінету',()=>{
  assert.match(html,/<button[^>]*id="refreshAccount"[^>]*>/);
});
test('Після входу відкриваються заявки. Повторне завантаження та вихід працюють',async()=>{
  const {start,$,calls}=setup();await start();
  await $('#loginForm').fire('submit');await flush();
  assert.equal($('#authCard').hidden,true);assert.equal($('#dashboard').hidden,false);
  assert.equal($('#accountEmail').textContent,'listener@example.org');
  assert.match($('#enrollmentList').innerHTML,/invoice-link/);
  assert.equal(calls(),1);
  await $('#refreshAccount').fire('click');assert.equal(calls(),2);
  await $('#logoutBtn').fire('click');assert.equal($('#dashboard').hidden,true);
  assert.equal($('#enrollmentList').innerHTML,'');assert.equal($('#authCard').hidden,false);
});
test('Збережений сеанс відновлюється навіть без додаткової кнопки',async()=>{
  const {start,$,calls}=setup({restore:true,withoutRefresh:true});await start();
  assert.equal($('#dashboard').hidden,false);assert.equal(calls(),1);
});
test('До підтвердження пошти заявки не завантажуються',async()=>{
  const {start,$,calls}=setup({verified:false});await start();
  await $('#loginForm').fire('submit');await flush();
  assert.equal($('#verification').hidden,false);assert.equal(calls(),0);
  await $('#checkVerify').fire('click');await flush();assert.equal(calls(),1);
  assert.equal($('#verification').hidden,true);assert.equal($('#dashboard').hidden,false);
});
test('Помилка пароля повертає зрозумілу відповідь без зависання',async()=>{
  const {start,$,calls}=setup({signIn:async()=>{throw {code:'auth/invalid-credential'};}});
  await start();await $('#loginForm').fire('submit');
  assert.match($('#authMessage').textContent,/пошта або пароль/);assert.equal(calls(),0);
  assert.equal($('#authCard').hidden,false);
});

test('Успішний вхід працює навіть коли сповіщення про сеанс затримується',async()=>{
  const {start,$,calls}=setup({delayNotice:true});await start();
  await $('#loginForm').fire('submit');await flush();
  assert.equal($('#authCard').hidden,true);assert.equal($('#dashboard').hidden,false);
  assert.equal(calls(),1);
});
test('Затримка Firebase не блокує повторну спробу. Подвійне натискання не дублює запит',async()=>{
  const {start,$,checks}=setup({signIn:()=>new Promise(()=>{}),fastTimers:true});await start();
  const first=$('#loginForm').fire('submit');
  assert.equal($('#signInButton').disabled,true);
  await $('#loginForm').fire('submit');
  assert.equal(checks(),1);await first;
  assert.equal($('#signInButton').disabled,false);
  assert.match($('#authMessage').textContent,/повторіть спробу/);
});
test('Якщо відповідь надійшла вже після виходу, дані не повертаються на екран',async()=>{
  let finish;
  const request=()=>new Promise(resolve=>{finish=resolve;});
  const {start,$}=setup({request});await start();
  await $('#loginForm').fire('submit');await flush();
  await $('#logoutBtn').fire('click');
  finish(Response.json({enrollments:[{programTitle:'private record'}]}));await flush();
  assert.equal($('#dashboard').hidden,true);assert.equal($('#enrollmentList').innerHTML,'');
});
