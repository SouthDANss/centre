'use strict';
const {PDFDocument,rgb}=require('pdf-lib');
const fontkit=require('@pdf-lib/fontkit');
const {readFileSync}=require('node:fs');
const {asset,edition}=require('./agreements');
const date=at=>new Date(at).toLocaleString('uk-UA',{timeZone:'Europe/Kyiv'});
const navy=rgb(.06,.17,.33),gold=rgb(.75,.55,.17);
async function documentFor(d,kind){
  const v=edition(d),t=d.terms,s=d.signed;
  if(kind==='offer'&&!d.demo)return asset(v);
  if(kind==='p7s'&&!d.demo)return asset(v,'p7s');
  const pdf=await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const font=await pdf.embedFont(readFileSync(require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf')),{subset:true});
  const time=new Date(s?.at||d.created);
  pdf.setCreationDate(time);pdf.setModificationDate(time);
  let page,y;
  function next(){
    page=pdf.addPage([595,842]);y=738;
    const small=(str,x,y,color=navy)=>page.drawText(str,{font,size:9,x,y,color});
    small('ДЕРЖАВНИЙ ПОДАТКОВИЙ УНІВЕРСИТЕТ     /     ЦЕНТР ПРОФЕСІЙНОГО РОЗВИТКУ',42,798);
    page.drawRectangle({x:42,y:781,width:511,height:2,color:gold});
    small(d.demo?'ТЕСТОВИЙ ЗРАЗОК  •  НЕ ДЛЯ ОПЛАТИ  •  НЕ СТВОРЮЄ ЗОБОВ’ЯЗАНЬ':s?'Електронний примірник':'ПРОЄКТ  •  НЕ ПІДПИСАНО',42,32);
    small(String(pdf.getPageCount()),530,32);
  }
  next();
  function line(value,size=10.5,after=6){
    for(const part of String(value).replace(/[\r\t]/g,' ').split('\n')){
      let buf='';
      function flush(){
        if(y<60)next();
        page.drawText(buf,{font,x:42,y,size,color:navy});y-=size*1.48;buf='';
      }
      for(const word of part.split(/\s+/)){
        if(font.widthOfTextAtSize((buf+' '+word).trim(),size)>508&&buf)flush();
        if(font.widthOfTextAtSize(word,size)>508){
          for(const c of word){if(font.widthOfTextAtSize(buf+c,size)>508)flush();buf+=c;}
        }else buf+=(buf?' ':'')+word;
      }
      if(buf)flush();
    }
    y-=after;
  }
  if(kind==='offer'){
    line('Умови демонстрації',19,14);v.terms.forEach(x=>line(x,12,10));
  }else{
    const invoice=kind==='invoice';
    line(invoice?'Рахунок на оплату':'Заява про приєднання',19);
    line(s?'Договір № '+s.number+' від '+date(s.at)+' (Київ)':'Попередній перегляд',12,13);
    line('Виконавець – Державний податковий університет, ЄДРПОУ 44550814');
    line('Замовник і платник – '+t.name);
    line(t.email+'   /   '+(t.phone||'—'));
    line(t.course,13);
    line(t.format+' • '+t.hours+' • '+t.from+' — '+t.to);
    if(!invoice){
      line('Редакція – '+v.label+' / '+v.id+' • Прийняття до '+t.until);
      line('Проведення – '+t.location);
      line('Умови участі й оцінювання – '+t.conditions);
      line('Документ про навчання – '+t.certificate);
    }
    line('До сплати – '+Number(t.amount).toFixed(2)+' грн. Повна передоплата до '+t.due,12);
    line(t.details);line('Призначення платежу – '+t.purpose);
    if(!invoice){
      line('Прошу надати мені послуги за власні кошти. Приймаю оферту та умови заяви у повному обсязі. Ознайомлено з порядком повернення коштів, обробкою даних та правами замовника.');
      if(s){
        if(s.early)line('Прошу почати навчання до спливу 14 днів. Мене повідомлено про можливі наслідки для права відмови.');
        line(s.method+' • '+s.nonce,9);
        line('SHA-256 умов заяви  '+s.hash,8.5);
        line('Підтвердження акцепту  '+s.proof,8.5);
      }
      line('SHA-256 оферти  '+v.sha256,8.5);
      line('Ідентифікатор заяви  '+t.id,9);
    }
  }
  return Buffer.from(await pdf.save());
}
async function pack(d){
  const files=[];
  for(const kind of ['offer','statement','invoice',...d.demo?[]:['p7s']]){
    const filename=kind==='p7s'?'offer.pdf.p7s':kind+'.pdf';
    files.push({filename,content:(await documentFor(d,kind)).toString('base64')});
  }
  return files;
}
module.exports={documentFor,pack};
