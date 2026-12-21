const {fail}=require('./identity');
const {text,colour,choice,hash,link}=require('./model');
const {read,batch}=require('./google');
const {deflateRawSync,inflateRawSync}=require('node:zlib');
const live='Brand!A3:D12',draft='Brand!A13:D22';
const slots=['hero','stats','news','about','catalog','how','contacts'];
const maxBytes=1350000;
function photo(input) {
  const s=text(input,320000);
  if(!s)return '';
  const match=/^data:image\/(webp|jpeg|png);base64,([a-zA-Z0-9+/]+=*)$/.exec(s);
  if(match){
    const start=Buffer.from(match[2].slice(0,32),'base64');
    if(match[1]==='webp'&&start.toString('ascii',0,4)==='RIFF'&&start.toString('ascii',8,12)==='WEBP'||
       match[1]==='jpeg'&&start.subarray(0,3).toString('hex')==='ffd8ff'||
       match[1]==='png'&&start.subarray(0,8).toString('hex')==='89504e470d0a1a0a')return s;
  }
  fail(400,'Перевірте формат фотографії.');
}
function destination(raw){
  const s=text(raw,1000,true);
  if(/^(?:#[-\w]+|\/(?:portal|admin|oferta|my-programs)?(?:#[\w-]+)?|mailto:[\w.+-]+@[\w.-]+\.[a-z]{2,}|tel:\+?[\d -]{6,30})$/i.test(s))return s;
  return link(s,true);
}
function cleanPage(input){
  if(!input||!Array.isArray(input.blocks)||input.blocks.length>30||!Array.isArray(input.menu)||input.menu.length>18)fail(400,'На сторінці може бути до 30 розділів та 18 вкладок.');
  const menu=input.menu.map(m=>({label:text(m.label,72,true),href:destination(m.href),button:!!m.button}));
  const used=new Set();
  const blocks=input.blocks.map(b=>{
    const id=text(b.id,44,true);
    if(used.has(id)||(!slots.includes(id)&&!/^section-[a-z0-9-]{4,36}$/.test(id)))fail(400,'Перевірте назви розділів.');
    used.add(id);
    const hero={};
    if(id==='hero'){
      hero.media=choice(b.media||'campus',['campus','photo','video','none']);
      hero.clip=link(b.clip,hero.media==='video');
      if(hero.clip&&!/\.(mp4|webm)$/i.test(new URL(hero.clip).pathname))fail(400,'Вкажіть пряме HTTPS-посилання на файл MP4 або WebM.');
      if(hero.media==='photo'&&!b.photo)fail(400,'Додайте зображення для статичної заставки.');
    }
    return {id,...hero,hidden:!!b.hidden,photo:photo(b.photo),alt:text(b.alt,250),position:choice(b.position||'right',['right','left','wide']),
      title:text(b.title,220),text:text(b.text,16000),label:text(b.label,90),href:b.href?destination(b.href):'',
      background:b.background?colour(b.background):'',ink:b.ink?colour(b.ink):''};
  });
  if(slots.some(k=>!used.has(k)))fail(400,'Оновіть редактор, щоб завантажити всі розділи.');
  if(!blocks.some(b=>!b.hidden))fail(400,'Залиште хоча б один видимий розділ.');
  const fields={};
  for(const [k,v] of Object.entries(input.fields||{})){
    if(!/^[a-z][a-zA-Z0-9]{0,44}$/.test(k)||Object.keys(fields).length>=160)fail(400,'Некоректне поле.');
    fields[k]=k.endsWith('Url')?destination(v):text(v,6000);
  }
  const result={blocks,menu,fields,footerLogo:photo(input.footerLogo),headerLogo:photo(input.headerLogo),
    hideTop:!!input.hideTop,hideFooter:!!input.hideFooter,hideDecoration:!!input.hideDecoration};
  if(Buffer.byteLength(JSON.stringify(result))>maxBytes)fail(400,'Зменште розмір зображень. Для сторінки доступно 1,35 МБ.');
  return result;
}
// Ten rows per version. Chunks contain Base64 only. The digest detects partial or manual changes.
function encodePage(page){
  const data=deflateRawSync(Buffer.from(JSON.stringify(page))).toString('base64');
  const cells=[hash(data),...data.match(/.{1,43000}/g)];
  if(cells.length>40)fail(400,'Зменште розмір фотографій.');
  while(cells.length<40)cells.push('');
  return Array.from({length:10},(_,i)=>cells.slice(i*4,i*4+4));
}
function decodePage(rows){
  const [signature,...cells]=rows.flat();
  if(!signature&&!cells.length)return null;
  const data=cells.join('');
  if(signature!==hash(data))throw Error('Page integrity');
  return cleanPage(JSON.parse(inflateRawSync(Buffer.from(data,'base64'),{maxOutputLength:maxBytes}).toString('utf8')));
}
async function publicPage(){
  return decodePage((await read([live]))[0]);
}
async function editor(){
  const [a,b]=await read([live,draft]);
  return {published:decodePage(a),draft:decodePage(b),version:hash([a,b])};
}
async function savePage(input){
  const state=choice(input.state,['publish','draft','discard']);
  const next=state==='discard'?null:cleanPage(input.page);
  const [a,b]=await read([live,draft]);
  if(hash([a,b])!==input.version)fail(409,'Сторінку вже змінено. Завантажте актуальну версію.');
  const chunks=next?encodePage(next):null;
  const rows=[];
  if(state==='publish')chunks.forEach((r,i)=>rows.push(['Brand!A'+(i+3)+':D'+(i+3),r]));
  for(let i=0;i<10;i++)rows.push(['Brand!A'+(i+13)+':D'+(i+13),state==='draft'?chunks[i]:['','','','']]);
  await batch(rows);
  const check=await editor();
  if((state==='draft'?hash(check.draft)!==hash(next):check.draft!==null)||(state==='publish'&&hash(check.published)!==hash(next)))fail(409,'Зміни не вдалося підтвердити. Завантажте актуальну версію.');
  return {ok:true,version:check.version};
}
module.exports={publicPage,editor,savePage,cleanPage,encodePage,decodePage};
