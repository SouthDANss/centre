// Окрема дія власника. Пряма публікація до centre-site та force push відсутні.
import {mkdtempSync, mkdirSync,copyFileSync,readFileSync,existsSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

const base='centre-site', branch='setup/dpu-google-firebase';
const SHA='068c39a276721a6364c97e96782bb2bf6ea75303';
const url='https://github.com/SouthDANss/centre';
const src=join(dirname(fileURLToPath(import.meta.url)),'..');
const files=[
  '.gitignore','.vercelignore','README.md','app.js','config.js','index.html','styles.css',
  'portal.html','portal.js','portal.css','api/portal.js','api/catalog.js','lib/google.js',
  'google-apps-script/Code.gs','google-apps-script/appsscript.json',
  'tools/firebase.json','tools/setup.mjs','tools/github.mjs','package.json','tests/flow.test.mjs','START-WINDOWS.cmd'
];
const dir=mkdtempSync(join(tmpdir(),'dpu-centre-'));
function git(...args) {
  const r=spawnSync('git',args,{cwd:dir,encoding:'utf8',stdio:['inherit','pipe','inherit']});
  if (r.status!==0) throw Error('Перевірте Git, авторизацію, ім’я та пошту автора. Робоча копія — '+dir);
  return r.stdout.trim();
}
try {
  console.log('Завантажую '+url+' → '+dir);
  git('clone','--branch',base,'--depth','1','--single-branch',url+'.git','.');
  if (git('rev-parse','HEAD')!==SHA) throw Error('Гілка змінилася. Звірте нові зміни перед інтеграцією. Нічого не надіслано.');
  git('switch','-c',branch);
  for (const file of files) {
    const from=join(src,file), dest=join(dir,file);
    if (!existsSync(from) || /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----|APPS_SCRIPT_SHARED_SECRET\s*[:=]\s*['\x22][a-z0-9_-]{32,}/i.test(readFileSync(from,'utf8'))) {
      throw Error('Перевірте файл '+file);
    }
    mkdirSync(dirname(dest),{recursive:true});
    copyFileSync(from,dest);
  }
  git('add','--',...files);
  git('commit','-m','Connect course registrations, Firebase email login and invoice portal');
  git('push','origin','HEAD:refs/heads/'+branch);
  console.log('Перевірте зміни перед об’єднанням гілок. '+url+'/compare/'+base+'...'+branch+'?expand=1');
} catch(e) {console.error(e.message);process.exitCode=1;}
