import agreements from '../lib/agreements.js';
agreements.validateArchive();
import {copyFileSync,mkdirSync} from 'node:fs';
mkdirSync('public/assets',{recursive:true});
for(const file of ['oferta.html','oferta.js','contracts.js','contracts.css','index.html','portal.html','my-programs.html','admin.html','admin.css','admin.js','certificate-date.js','learning.js','learning.css','shared.js','layout.js','page-editor.js','shared.css','styles.css','portal.css','config.js','app.js','portal.js','assets/favicon.svg','banner.js','banner.css','effects.js','effects.css','assets/dpu-campus.webp','assets/dpu-campus.mp4']) {
  copyFileSync(file,'public/'+file);
}

// Verify the intake editor and catalog before either preview or production receives traffic.
if(process.env.VERCEL_ENV) await import('./smoke.mjs');
