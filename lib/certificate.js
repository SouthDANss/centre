'use strict';
const {text,choice}=require('./model');
const {fail}=require('./identity');
const certificateDate=require('../certificate-date');
function integer(v,min,max){
  if(!Number.isInteger(v)||v<min||v>max)fail(400,'Перевірте числові параметри.');
  return v;
}
const single=(v,n)=>text(v,n).replace(/\s+/g,' ');
function layout(input,previousFormat='numeric'){
  const fields={};
  for(const key of ['name','number','date']){
    const f=input.fields?.[key];
    if(!/^#[a-f\d]{6}$/i.test(f?.color))fail(400,'Виберіть колір тексту.');
    fields[key]={x:integer(f.x,1,99),y:integer(f.y,1,99),size:integer(f.size,6,60),color:f.color};
  }
  return {fields,active:input.active===true,first:integer(input.first,1,99999999),prefix:single(input.prefix,60),
    suffix:single(input.suffix,30),basis:choice(input.basis,['pass','end']),
    dateFormat:choice(input.dateFormat??previousFormat,certificateDate.formats)};
}
function number(t,serial,date){
  return (t.prefix?t.prefix+'/':'')+String(serial).padStart(6,'0')+t.suffix.replaceAll('{рік}',date.slice(2,4));
}
async function documentWithImage(jpg){
  const {PDFDocument}=require('pdf-lib');
  const doc=await PDFDocument.create();
  const bytes=Uint8Array.from(Buffer.from(jpg,'base64'));
  const img=await doc.embedJpg(bytes);
  if(!img.height||!img.width||img.width*img.height>15000000||img.width/img.height<0.4||img.width/img.height>2.5)throw Error('Dimensions');
  return {doc,img};
}
async function validate(jpg){
  if(typeof jpg==='string'&&jpg.length<=1584000&&jpg.startsWith('/9j/')&&/^[A-Za-z0-9+/]+=*$/.test(jpg)){
    try{await documentWithImage(jpg);return;}catch{}
  }
  fail(400,'Завантажте інший бланк PNG або JPG. Не вдалося прочитати зображення.');
}
async function pdf(t,record,jpg){
  const {rgb}=require('pdf-lib'),{doc,img}=await documentWithImage(jpg);
  doc.registerFontkit(require('@pdf-lib/fontkit'));
  const font=await doc.embedFont(require('node:fs').readFileSync(require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf')),{subset:true});
  const scale=841.89/Math.max(img.width,img.height),width=img.width*scale,height=img.height*scale;
  const page=doc.addPage([width,height]);
  doc.setTitle('Сертифікат '+record.number);
  page.drawImage(img,{x:0,y:0,width,height});
  for(const [k,value] of Object.entries({name:record.name,number:record.number,date:certificateDate.format(record.date,t.dateFormat)})){
    const f=t.fields[k],x=width*f.x/100,y=height*(1-f.y/100);
    const size=Math.min(f.size,Math.min(x,width-x)*1.94/font.widthOfTextAtSize(value,1),Math.min(y,height-y)*1.7);
    const color=rgb(...f.color.slice(1).match(/../g).map(h=>parseInt(h,16)/255));
    page.drawText(value,{x:x-font.widthOfTextAtSize(value,size)/2,y:y-size*0.35,size,font,color});
  }
  return {pdf:Buffer.from(await doc.save()).toString('base64')};
}
module.exports={integer,layout,validate,number,pdf};
