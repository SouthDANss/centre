const {fail}=require('./identity');
const {createHash}=require('node:crypto');
const headers={
  programs:['id','title','category','hours','format','audience','description','shortDescription','results','featured','status','price','materials'],
  roles:['Email','State','ChangedBy','ChangedAt'],
  posts:['ID','Title','Body','Link','State','Created','Updated'],
  brand:['Primary','Accent','Logo','InvoiceTemplate'],
  enrollments:['ApplicationID','CreatedAt','Email','FullName','Institution','Position','Phone','ProgramTitle','FirebaseUID','EnrollmentStatus','PaymentStatus','Amount','InvoiceNumber','InvoiceUrl','ResponseID','AccountState','ProgramID','InvoiceDetails'],
  site:['googleFormUrl','entry','SyncedPrograms']
};
function table([header,...rows],fields) {
  if(header?.join('|')!==fields.join('|')) throw Error('Sheet headings');
  return rows.map((row,i)=>Object.assign({_row:i+2},Object.fromEntries(fields.map((k,j)=>[k,String(row[j]??'').trim()]))));
}
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,24);
function text(s,n=200,required=false){
  if (s==null) s='';
  if(typeof s!=='string'||s.trim().length>n||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s))fail(400,'Перевірте формат і довжину тексту.');
  if(required&&!s.trim())fail(400,'Заповніть обов’язкові поля.');
  return s.trim();
}
function choice(v,values){
  if(!values.includes(v))fail(400,'Виберіть коректне значення зі списку.');
  return v;
}
function mail(v){
  const s=text(v,254,true).toLowerCase();
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))fail(400,'Вкажіть коректну адресу електронної пошти.');
  return s;
}
function link(value,required=false){
  const s=text(value,2000,required);
  if(!s)return '';
  try{
    const u=new URL(s);
    if(u.protocol==='https:'&&!u.username&&!u.password&&u.hostname.includes('.'))return u.href;
  }catch{}
  fail(400,'Використовуйте повне посилання HTTPS.');
}
// Google Sheets may return formatted numbers such as "3 500,00".
function sheetAmount(v){
  const s=String(v??'').trim().replace(/\s*(грн\.?|₴)$/i,'').replace(',','.');
  return /^\d{1,3}(?:[ \u00a0\u202f]\d{3})+(\.\d{1,2})?$/.test(s)?s.replace(/\s/g,''):s;
}
function price(v,required=false){
  const s=sheetAmount(v);
  if(!s&&!required)return '';
  if(!/^\d{1,8}(?:\.\d{1,2})?$/.test(s)||required&&Number(s)<=0) fail(400,'Перевірте суму у гривнях. Для рахунку вона повинна бути більшою за нуль.');
  return String(Number(s));
}
function material(m){
  const kind=choice(m.kind,['video','test','link','text']);
  const access=choice(m.access,['public','enrolled']);
  const title=text(m.title,160,true);
  if(kind==='text')return {kind,access,title,text:text(m.text,6000,true)};
  const url=link(m.url,true),u=new URL(url);
  if(kind==='test'&&!((u.hostname==='docs.google.com'&&u.pathname.startsWith('/forms/')&&!/\/edit(?:\/|$)/.test(u.pathname))||u.hostname==='forms.gle'))fail(400,'Додайте посилання для респондентів із Google Форми.');
  return {kind,access,title,url};
}
function packMaterials(items){
  if(!Array.isArray(items)||items.length>32)fail(400,'Додайте до 32 матеріалів на програму.');
  const s=JSON.stringify(items.map(material));
  if(s.length>44000)fail(400,'Забагато тексту. Скоротіть матеріали або додайте посилання.');
  return s;
}
function materials(s,allowPrivate=false){
  if(!s)return [];
  let values;
  try{values=JSON.parse(s);}catch{return [];}
  if(!Array.isArray(values))return [];
  const out=[];
  for(const v of values.slice(0,32)){
    try{const item=material(v);if(allowPrivate||item.access==='public')out.push(item);}catch{}
  }
  return out;
}
function logo(value){
  const s=text(value,46000);
  if(!s)return '';
  const m=/^data:image\/(webp|png|jpeg);base64,([A-Za-z0-9+/]+=*)$/.exec(s);
  if(!m)fail(400,'Завантажте емблему у форматі PNG, JPEG або WebP.');
  const bytes=Buffer.from(m[2],'base64');
  const correct={png:bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a',
    jpeg:bytes.subarray(0,3).toString('hex')==='ffd8ff',
    webp:bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP'};
  if(!correct[m[1]])fail(400,'Не вдалося прочитати емблему.');
  return s;
}
function colour(v,defaultColour){
  if(!v&&defaultColour)return defaultColour;
  if(!/^#[a-f0-9]{6}$/i.test(v))fail(400,'Виберіть колір.');
  return v;
}
function theme(b={}){
  let icon='';
  try{icon=logo(b.Logo);}catch{}
  return {primary:/^#[a-f0-9]{6}$/i.test(b.Primary)?b.Primary:'#102b55',
    accent:/^#[a-f0-9]{6}$/i.test(b.Accent)?b.Accent:'#d5ad58',logo:icon};
}
function roleFor(email,entries) {
  const owner=String(process.env.DPU_OWNER_EMAIL||'').trim().toLowerCase();
  if(!owner||!email)return '';
  if(email===owner)return 'owner';
  return entries.findLast(r=>r.Email.toLowerCase()===email)?.State==='active'?'admin':'';
}
function approved(value){return /^(зараховано|підтверджено|схвалено)$/i.test(value.trim());}
function invoiceInfo(raw){
  if(!raw)return null;
  try{const v=JSON.parse(raw);return {date:text(v.date,40,true),details:text(v.details,4500,true),payer:text(v.payer,300,true)};}
  catch{return null;}
}
// Existing installations may not have an image column until the first illustrated record.
function illustrated(rows,keys){
  const n=keys.length;
  const hasColumn=rows[0]?.[n]==='Cover';
  const base=table(rows.map(r=>r.slice(0,n)),keys);
  return base.map((r,i)=>{
    let cover='';
    if(hasColumn){try{cover=logo(rows[i+1]?.[n]);}catch{}}
    return {...r,cover};
  });
}
module.exports={sheetAmount,illustrated,headers,table,hash,text,choice,mail,link,price,packMaterials,materials,logo,colour,theme,roleFor,approved,invoiceInfo};
