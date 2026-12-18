import {spawnSync} from 'node:child_process';
import {createHash,randomBytes} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync,renameSync,copyFileSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {homedir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {createInterface} from 'node:readline/promises';
import {setTimeout as wait} from 'node:timers/promises';
import helper from '../lib/google.js';

const here=dirname(fileURLToPath(import.meta.url));
const sources=join(here,'..','google-apps-script');
const repo='SouthDANss/centre';
const names=['FIREBASE_WEB_API_KEY','APPS_SCRIPT_URL','APPS_SCRIPT_SHARED_SECRET'];
const packages={firebase:'firebase-tools@latest',clasp:'@google/clasp@3',vercel:'vercel@latest'};
const jsonFile=f=>JSON.parse(readFileSync(f,'utf8'));
const fail=m=>{throw new Error(m);};

export function checkLink(project) {
  const link=project?.link;
  if (!/^prj_[A-Za-z0-9_-]+$/.test(project?.id||'') || link?.type!=='github' ||
     (link.org+'/'+link.repo).toLowerCase()!==repo.toLowerCase()) {
    fail('Vercel не підтвердив прив’язку до '+repo+'. Перевірте Team і назву проєкту. Змінні не записано.');
  }
  return project.id;
}
export function sdkConfig(result,projectId) {
  const config=result?.sdkConfig||result?.config||result;
  if (!config || config.projectId!==projectId || !/^1:\d+:web:[a-z0-9]+$/i.test(config.appId||'') ||
      !/^[\w-]{20,}$/.test(config.apiKey||'')) fail('Не вдалося перевірити Firebase Web App.');
  return {apiKey:config.apiKey,projectId,appId:config.appId};
}
export function deploymentId(output,label) {
  const row=output.split(/\r?\n/).find(line=>line.includes(label) && !line.includes('@HEAD'));
  const match=row?.match(/\b(AKfy[\w-]{20,})/);
  if (!match) fail('Перевірте розгортання у редакторі Apps Script. Збережіть його опис '+label+' та повторіть запуск.');
  return match[1];
}
export function checkEnv(envs,state) {
  if (!Array.isArray(envs)) fail('Не вдалося перевірити змінні Vercel.');
  const existing=envs.filter(e=>e.target?.includes('production') && names.includes(e.key));
  for (const e of existing) if (!e.id || state.saved[e.key]!==e.id) {
    fail(e.key+' уже є у Production. Майстер не змінює наявні значення. Перевірте їх у Vercel.');
  }
  return existing.map(e=>e.key);
}
function cmd(cwd,cli,args,options={}) {
  const npm=process.env.npm_execpath;
  if (!npm || !existsSync(npm)) fail('Скористайтеся командою npm run setup.');
  const env={...process.env,NO_COLOR:'1',npm_config_loglevel:'error'};
  for (const k of ['VERCEL_PROJECT_ID','VERCEL_ORG_ID','VERCEL_TOKEN','FIREBASE_TOKEN','GOOGLE_APPLICATION_CREDENTIALS','npm_config_local_prefix','npm_config_prefix']) delete env[k];
  const r=spawnSync(process.execPath,[npm,'exec','--yes','--package='+packages[cli],'--',cli,...args],{
    cwd,encoding:'utf8',shell:false,env,maxBuffer:20*1024*1024,
    stdio:options.input!==undefined?['pipe','pipe','pipe']:options.read?['inherit','pipe','pipe']:'inherit',
    input:options.input
  });
  if (r.status!==0) {
    if (options.optional) return null;
    fail(options.hint || 'Помилка '+cli+' '+args[0]+'. Перевірте вхід, дозволи й мережу, потім повторіть запуск.');
  }
  return (r.stdout||'').trim();
}
function parse(raw,label) {
  try {return JSON.parse(raw);} catch {fail('Не вдалося прочитати відповідь '+label+'. Перевірте вхід і повторіть запуск.');}
}
async function ask(text,def='') {
  const rl=createInterface({input:process.stdin,output:process.stdout});
  try {return (await rl.question(text+(def?' ['+def+']':'')+' > ')).trim()||def;}
  finally {rl.close();}
}
async function main() {
  if (+process.versions.node.split('.')[0]<22) fail('Оновіть Node.js до 24 LTS.');
  console.log('ДПУ • '+repo+'\nВхід виконується в офіційних вікнах Vercel, Firebase і Google. Не вставляйте секрети в чат.');
  const base=join(homedir(),'.dpu-centre','SouthDANss-centre');
  const gas=join(base,'script'), fb=join(base,'firebase'), vc=join(base,'vercel');
  for (const dir of [base,gas,fb,vc]) mkdirSync(dir,{recursive:true,mode:0o700});
  const file=join(base,'progress.json');
  const state=existsSync(file)?jsonFile(file):{saved:{}};
  function save() {
    writeFileSync(file+'.tmp',JSON.stringify(state,null,2),{mode:0o600});
    renameSync(file+'.tmp',file);
  }
  console.log('1/5 • Перевірка проєкту Vercel. Бажано ввійти до облікового запису ДПУ.');
  if (cmd(vc,'vercel',['whoami'],{read:true,optional:true})===null) cmd(vc,'vercel',['login']);
  const name=await ask('Назва або ID вже імпортованого проєкту Vercel',state.name||'centre');
  const scope=await ask('Команда Vercel (slug), Enter для поточної',state.scope||'');
  if (![name,scope||'default'].every(x=>/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(x))) fail('Потрібні короткі назви, без посилань.');
  const scoped=scope?['--scope',scope]:[];
  const api=path=>parse(cmd(vc,'vercel',['api',path,'--raw',...scoped],{read:true,hint:'Не вдалося прочитати проєкт Vercel. Перевірте назву, команду і доступ. Імпорт — https://vercel.com/new'}),'Vercel');
  const project=api('/v9/projects/'+name), vid=checkLink(project);
  if (state.vid && state.vid!==vid) fail('Цей запуск прив’язаний до іншого проєкту Vercel.');
  const readVars=()=>api('/v10/projects/'+vid+'/env').envs;
  const recorded=checkEnv(readVars(),state);
  if (recorded.length===3 && state.done) {
    console.log('Три змінні вже є. Відкрийте https://script.google.com/home/projects/'+state.scriptId+'/edit');return;
  }
  state.vid=vid;state.name=name;state.scope=scope;
  if(!state.pid) state.pid='dpu-centre-'+randomBytes(5).toString('hex');
  save();
  console.log('Підтверджено '+repo+' → '+project.name+' ('+vid+'). Firebase — '+state.pid);
  console.log('2/5 • Створення проєкту Firebase, вебзастосунку та ввімкнення Email/Password');
  copyFileSync(join(here,'firebase.json'),join(fb,'firebase.json'));
  cmd(fb,'firebase',['login']);
  const firebase=(args)=>parse(cmd(fb,'firebase',[...args,'--json','--non-interactive'],{read:true}),'Firebase').result;
  if (!state.projectCreated) {
    const list=firebase(['projects:list']);
    const found=(Array.isArray(list)?list:list?.projects||[]).find(p=>p.projectId===state.pid);
    if(!found) cmd(fb,'firebase',['projects:create',state.pid,'--display-name','DPU Centre']);
    state.projectCreated=true;save();
  }
  const target=['--project',state.pid];
  if (!state.auth) {
    cmd(fb,'firebase',['deploy','--only','auth',...target],{hint:'Не вдалося ввімкнути Email/Password. Перевірте обліковий запис у https://console.firebase.google.com/project/'+state.pid+'/authentication/providers та повторіть запуск.'});
    state.auth=true;save();
  }
  const getApps=()=>{
    const result=firebase(['apps:list','WEB',...target]);
    const list=Array.isArray(result)?result:result?.apps;
    if (!Array.isArray(list)) fail('Перевірте список вебзастосунків Firebase.');
    return list.filter(x=>x.displayName==='DPU-centre');
  };
  let apps=getApps();
  if (!apps.length){
    cmd(fb,'firebase',['apps:create','WEB','DPU-centre',...target]);
    apps=getApps();
  }
  if (apps.length!==1 || !apps[0].appId) fail('Перевірте вебзастосунок DPU-centre у Firebase.');
  const sdk=sdkConfig(firebase(['apps:sdkconfig','WEB',apps[0].appId,...target]),state.pid);
  if (!state.secret) {state.secret=randomBytes(32).toString('hex');save();}
  const hash=createHash('sha256').update(state.secret).digest('hex');
  console.log('3/5 • Apps Script. Увімкніть Google Apps Script API в обліковому записі власника.');
  console.log('https://script.google.com/home/usersettings');
  await ask('Коли API ввімкнено, натисніть Enter');
  const clasp=(args,options)=>cmd(gas,'clasp',args,options);
  if (!state.claspLogin) {clasp(['login']);state.claspLogin=true;save();}
  const cp=join(gas,'.clasp.json');
  if (!existsSync(cp)) {
    if(state.scriptId) fail('Втрачено локальний зв’язок зі скриптом. Перевірте '+gas);
    clasp(['create-script','--title','DPU-centre-'+state.pid,'--type','standalone']);
  }
  const sid=jsonFile(cp).scriptId;
  if (!/^[\w-]{20,}$/.test(sid||'') || (state.scriptId && state.scriptId!==sid)) fail('Неочікуваний ID скрипту.');
  state.scriptId=sid;save();
  if (!state.pushed){
    const source=readFileSync(join(sources,'Code.gs'),'utf8').replace('const DPU_BOOT = null;', 'const DPU_BOOT = '+JSON.stringify({...sdk,hash})+';');
    if(!source.includes(hash)) fail('Перевірте шаблон Code.gs.');
    writeFileSync(join(gas,'Code.gs'),source);
    copyFileSync(join(sources,'appsscript.json'),join(gas,'appsscript.json'));
    clasp(['push','--force']);
    state.pushed=true;save();
  }
  console.log('4/5 • Форма, таблиця, тригери й розгортання');
  console.log('https://script.google.com/home/projects/'+sid+'/edit');
  if (!state.deployment) {
    clasp(['open-script'],{optional:true});
    await ask('У редакторі запустіть setupDpu, надайте дозволи. Після успішного виконання натисніть Enter');
    const label='DPU-'+state.pid;
    const list=()=>clasp(['list-deployments'],{read:true});
    if (!list().includes(label)) clasp(['create-deployment','--description',label]);
    state.deployment=deploymentId(list(),label);save();
  }
  const url='https://script.google.com/macros/s/'+state.deployment+'/exec';
  process.env.APPS_SCRIPT_URL=url;
  process.env.APPS_SCRIPT_SHARED_SECRET=state.secret;
  let health;
  for (let i=0;i<4;i++) {
    try {health=await helper.google('health');break;} catch {if(i<3)await wait(2500);}
  }
  delete process.env.APPS_SCRIPT_SHARED_SECRET;
  delete process.env.APPS_SCRIPT_URL;
  if (!health?.linked || !health.trigger || !health.sync || health.projectId!==state.pid)
    fail('Перевірте виконання setupDpu, доступ «Усі» до вебзастосунку й тригери. Повторний запуск не дублює ресурси.');
  console.log('Форма — '+health.form+'\nТаблиця — '+health.sheet+'\nТригери та зв’язок з таблицею перевірено.');
  console.log('5/5 • Три змінні Vercel, тільки Production');
  if (checkLink(api('/v9/projects/'+vid))!==vid) fail('Змінився проєкт Vercel.');
  cmd(vc,'vercel',['link','--project',vid,'--yes',...scoped]);
  if (jsonFile(join(vc,'.vercel','project.json')).projectId!==vid) fail('Неправильна прив’язка Vercel.');
  const values=[sdk.apiKey,url,state.secret];
  for (const [i,key] of names.entries()) {
    if (checkEnv(readVars(),state).includes(key)) continue;
    cmd(vc,'vercel',['env','add',key,'production','--sensitive','--yes',...scoped],{input:values[i],hint:'Vercel не підтвердив запис '+key+'. Перевірте Settings → Environment Variables.'});
    const entry=readVars().find(e=>e.key===key && e.target.includes('production'));
    if (!entry?.id) fail('Не вдалося підтвердити запис '+key+'.');
    state.saved[key]=entry.id;
    save();
    console.log('Додано '+key);
  }
  if(checkEnv(readVars(),state).length!==3) fail('У Vercel відсутні змінні.');
  state.done=true;save();
  console.log('Налаштування записано. Публічні дані підхопить config.js після нового розгортання коду з GitHub.');
  console.log('Форма закрита до публікації власником. Перевірте програми та виконайте тест за README.md.');
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  main().catch(error=>{console.error('Зупинено. '+error.message);process.exitCode=1;});
}
