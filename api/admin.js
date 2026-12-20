const intake=require('../lib/intake'),payments=require('../lib/payments');
const {editor,savePage}=require('../lib/page');
const {randomUUID}=require('node:crypto');
const {verifyUser,ApiError,fail}=require('../lib/identity');
const {read,batch,append,permissions}=require('../lib/google');
const {sheetAmount,illustrated,headers,table,hash,text,choice,mail,link,price,packMaterials,materials,logo,colour,theme,roleFor,invoiceInfo}=require('../lib/model');

const courseRange='Programs!A:O', applicantRange='Enrollments!A:S', postRange='Posts!A:H';
const now=()=>new Date().toISOString();
const flag=value=>String(value).toLowerCase()==='true';
const conflict=()=>fail(409,'Запис змінився. Оновіть дані й повторіть дію.');
function select(rows,key,id,version){
  const matches=rows.filter(r=>r[key]&&r[key]===id);
  if(matches.length!==1||hash(matches[0])!==version)conflict();
  return matches[0];
}
async function ensureCover(rows,keyCount,range){
  if(rows[0]?.[keyCount]==='Cover')return;
  if(rows.some(r=>r[keyCount]))fail(409,'Додатковий стовпець уже зайнятий. Звірте структуру таблиці.');
  await batch([[range,['Cover']]]);
}
function toCourse(r){
  return {...Object.fromEntries(headers.programs.map(k=>[k,r[k]])),price:sheetAmount(r.price),featured:flag(r.featured),
    intake:r.intake,dates:intake.dates(r.intake,r.status),cover:r.cover,materials:materials(r.materials,true),version:hash(r)};
}
function toStudent(r){
  return {...payments.info(r,true),id:r.ApplicationID,created:r.CreatedAt,email:r.Email,name:r.FullName,org:r.Institution,position:r.Position,phone:r.Phone,
    course:r.ProgramTitle,courseId:r.ProgramID,status:r.EnrollmentStatus,payment:r.PaymentStatus,amount:r.Amount,number:r.InvoiceNumber,
    url:r.InvoiceUrl,invoice:invoiceInfo(r.InvoiceDetails),account:r.AccountState,version:hash(r)};
}
function admins(entries){
  const owner=process.env.DPU_OWNER_EMAIL.trim().toLowerCase();
  const users=new Map();
  for(const item of entries){
    const email=item.Email.toLowerCase();
    if(!email||email===owner)continue;
    if(item.State==='active')users.set(email,{email,since:item.ChangedAt});
    else users.delete(email);
  }
  return [{email:owner,owner:true},...users.values()];
}
async function snapshot(user,role,entries){
  const [en,co,po,branding,site]=await read([applicantRange,courseRange,postRange,'Brand!A1:D2','Site!A1:C2']);
  const courses=intake.programs(co).filter(r=>r.id).map(toCourse);
  const current=table(site,headers.site)[0];
  const [prefs]=table(branding,headers.brand);
  const active=courses.filter(p=>p.status.toLowerCase()==='active');
  const synced=current?.SyncedPrograms===JSON.stringify(active.map(c=>[c.id,c.title]));
  return {role,email:user.email,courses,
    applications:payments.rows(en).filter(r=>r.ApplicationID).map(toStudent).reverse(),
    posts:illustrated(po,headers.posts).filter(r=>r.ID).map(r=>({id:r.ID,title:r.Title,body:r.Body,cover:r.cover,link:r.Link,state:r.State,created:r.Created,version:hash(r)})).reverse(),
    brand:{...theme(prefs),invoiceTemplate:prefs?.InvoiceTemplate||intake.defaultBank,defaultInvoice:!prefs?.InvoiceTemplate,version:hash(prefs||{})},
    admins:role==='owner'?admins(entries):[],synced,accepting:!!current?.googleFormUrl&&synced&&active.length>0};
}
async function mutate(user,role,entries,b){
  if(!b||Array.isArray(b)||typeof b!=='object')fail(400,'Некоректний запит.');
  const key=b.id, version=b.version;
  if(b.action==='role'){
    if(role!=='owner')fail(403,'Лише власник може керувати адміністраторами.');
    const email=mail(b.email),state=choice(b.state,['active','revoked']);
    if(email===user.email)fail(403,'Права власника постійні.');
    if((roleFor(email,entries)==='admin')===(state==='active'))conflict();
    await append('Access!A:D',[email,state,user.email,now()]);
    return;
  }
  if(b.action==='course'){
    const [co]=await read([courseRange]);
    const all=intake.programs(co);
    const old=key?select(all,'id',key,version):null;
    const title=text(b.title,220,true),id=old?.id||randomUUID();
    if(title==='Набір поки закрито'||all.some(c=>c.id!==id&&c.title.toLowerCase()===title.toLowerCase()))fail(400,'Обирайте унікальні назви програм.');
    if(/^[=+@-]/.test(title))fail(400,'Назва програми має починатися з літери або цифри.');
    const values=[id,title,text(b.category,100),text(b.hours,100),text(b.format,100),text(b.audience,1600),
      text(b.description,9500),text(b.shortDescription,420),text(b.results,4000),b.featured===true?'TRUE':'FALSE',
      choice(b.status,['active','hidden']),price(b.price),packMaterials(b.materials||[]),logo(b.cover??old?.cover)];
    if(!b.intake&&!old?.intake&&values[10]==='active'&&old&&old.status==='hidden')fail(400,'Вкажіть дати нового набору.');
    await ensureCover(co,headers.programs.length,'Programs!N1');
    if(b.intake||old?.intake){
      const [ids]=await read(['Enrollments!A:A']);
      const s=intake.settings(b.intake,old?.intake,{status:values[10],price:values[11],hours:values[3],format:values[4]},ids.length+1);
      await intake.writeCourse(co,old,values,s);
    }else if(old)await batch([['Programs!A'+old._row+':N'+old._row,values]]);
    else await append('Programs!A:N',values);
    return;
  }
  if(b.action==='post'){
    const [po]=await read([postRange]);
    const old=key?select(illustrated(po,headers.posts),'ID',key,version):null;
    const values=[old?.ID||randomUUID(),text(b.title,170,true),text(b.body,6000,true),link(b.link),
      choice(b.state,['published','draft']),old?.Created||now(),now(),logo(b.cover??old?.cover)];
    await ensureCover(po,headers.posts.length,'Posts!H1');
    if(old)await batch([['Posts!A'+old._row+':H'+old._row,values]]);
    else await append(postRange,values);
    return;
  }
  if(b.action==='brand'){
    const [br]=await read(['Brand!A1:D2']);
    const [old]=table(br,headers.brand);
    if(hash(old||{})!==version)conflict();
    const values=[colour(b.primary),colour(b.accent),logo(b.logo),text(b.invoiceTemplate,3500)];
    if(!values[3])fail(400,'Вкажіть спільні реквізити для оплати.');
    await batch([['Brand!A2:D2',values]]);
    return;
  }
  choice(b.action,['enrollment','payment','invoice','contact']);
  const [en]=await read([applicantRange]);
  const all=payments.rows(en);
  const current=select(all,'ApplicationID',key,version),n=current._row;
  if(b.action==='contact'){
    const values=[text(b.name,250,true),text(b.org,350),text(b.position,250),text(b.phone,60)];
    const affected=all.filter(r=>r.ApplicationID&&current.Email&&r.Email.toLowerCase()===current.Email.toLowerCase());
    if(!affected.length)conflict();
    await batch(affected.map(r=>['Enrollments!D'+r._row+':G'+r._row,values]));
  }else if(b.action==='enrollment'){
    const status=choice(b.status,['Зараховано','Відхилено','На розгляді']);
    await batch([['Enrollments!J'+n,[status]]]);
  }else if(b.action==='payment'){
    const payment=choice(b.payment,['Оплачено','Очікує оплати','Безоплатно','Очікує рахунку']);
    if(payment==='Оплачено'&&(!current.Amount||!(current.InvoiceNumber||current.InvoiceUrl||current.InvoiceDetails)||current.PaymentStatus==='Безоплатно'))fail(400,'Спочатку виставте рахунок із сумою.');
    if(payment==='Безоплатно'&&(current.InvoiceNumber||current.InvoiceUrl||current.InvoiceDetails))fail(400,'Для цієї заявки вже виставлено рахунок.');
    const pending=current.PaymentStatus===payments.waiting;
    if(payment==='Оплачено'&&(!payments.issued(current)||payments.paid(current)||current.EnrollmentStatus==='Відхилено'||!price(current.Amount,true)))fail(409,'Перевірте заявку та статус оплати.');
    if(pending&&payment!=='Оплачено'&&payment!=='Очікує оплати')fail(409,'Спочатку перевірте надходження.');
    if(payment==='Очікує оплати'&&!pending&&!payments.paid(current))fail(409,'Немає оплати для перегляду.');
    if(payment==='Очікує рахунку'&&payments.issued(current))fail(409,'Рахунок вже виставлено.');
    const event=payment==='Оплачено'?'confirm':payment==='Безоплатно'?'free':pending?'return':'reset';
    const changes=[[10,[payment]]];
    if(payment==='Безоплатно')changes.push([11,['0 грн']]);
    await payments.write(en,current,user,{action:event,reason:event==='return'?text(b.reason,250,true):''},changes);
  }else{
    if(current.PaymentStatus===payments.waiting)fail(409,'Спочатку перевірте повідомлення про оплату.');
    if(/^(Оплачено|Сплачено)$/i.test(current.PaymentStatus))fail(409,'Спочатку скасуйте позначку про оплату цього рахунку.');
    if(/^CPR-[0-9]{4}-[A-F0-9]{12}$/.test(current.InvoiceNumber))fail(409,"Рахунок за підписаною заявою не можна замінити.");
    const amount=price(b.amount,true)+' грн', number=text(b.number,100,true), url=link(b.url);
    const details=text(b.details,4500);
    if(!url&&!details)fail(400,'Додайте реквізити для друку або посилання на готовий рахунок.');
    const invoice=details?JSON.stringify({date:now(),payer:text(b.payer,300,true),details}):'';
    await payments.write(en,current,user,{action:'invoice',number,amount},[[10,['Очікує оплати',amount,number,url]],[17,[invoice]]]);
  }
}
module.exports=async function admin(req,res){
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('Vary','Authorization');
  const send=(status,error)=>res.status(status).json({error});
  try{
    if(!['GET','POST'].includes(req.method))return send(405,'Дозволено GET та POST.');
    const user=await verifyUser(req);
    const entries=await permissions();
    const role=roleFor(user.email,entries);
    if(!role)return send(403,'Для цієї адреси доступ до керування не надано.');
    if(req.method==='GET'&&req.query?.view==='page')return res.status(200).json(await editor());
    if(req.method==='GET')return res.status(200).json(await snapshot(user,role,entries));
    if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return send(415,'Потрібен JSON.');
    const body=req.body;
    if(!body||typeof body!=='object'||Buffer.byteLength(JSON.stringify(body))>(body.action==='page'?1500000:200000))return send(400,'Перевірте розмір та формат даних.');
    if(body.action==='page')return res.status(200).json(await savePage(body));
    await mutate(user,role,entries,body);
    return res.status(200).json({ok:true});
  }catch(error){
    if(error instanceof ApiError)return send(error.status,error.message);
    return send(503,'Перевірте зв’язок із таблицею. Оновіть дані перед повторною спробою.');
  }
};
