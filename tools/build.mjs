import {copyFileSync,mkdirSync} from 'node:fs';
mkdirSync('public/assets',{recursive:true});
for(const file of ['index.html','portal.html','styles.css','portal.css','config.js','app.js','portal.js','assets/favicon.svg']) {
  copyFileSync(file,'public/'+file);
}
