'use strict';
const {PDFDocument,rgb}=require('pdf-lib');
const fontkit=require('@pdf-lib/fontkit');
const {readFileSync}=require('node:fs');
const {lines,applies}=require('./early-start');
const {asset,edition}=require('./agreements');
const date=at=>new Date(at).toLocaleString('uk-UA',{timeZone:'Europe/Kyiv'});
const navy=rgb(.06,.17,.33),gold=rgb(.75,.55,.17);
async function documentFor(d,kind){
  const v=edition(d),t=d.terms,s=d.signed;
  if(d.draft&&(kind==='p7s'||kind==='invoice'))throw Error('Draft only');
  if(kind==='contract'){
    const result=await PDFDocument.load(await documentFor(d,'statement'));
    const terms=await PDFDocument.load(await documentFor(d,'offer'));
    const pages=await result.copyPages(terms,terms.getPageIndices());
    pages.forEach(page=>result.addPage(page));
    return Buffer.from(await result.save());
  }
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
    small(d.draft?'ПРОЄКТ  •  НЕ ПІДПИСАНО  •  НЕ ДЛЯ ОПЛАТИ':d.demo?'ТЕСТОВИЙ ЗРАЗОК  •  НЕ ДЛЯ ОПЛАТИ  •  НЕ СТВОРЮЄ ЗОБОВ’ЯЗАНЬ':s?'Електронний примірник':'ПРОЄКТ  •  НЕ ПІДПИСАНО',42,32);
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
    line(d.draft?'Попередня заява':invoice?'Рахунок на оплату':'Заява про приєднання',19);
    if(d.draft)line('Для ознайомлення. Вибір у цій заяві не укладає договору та не створює обов’язку сплачувати кошти.',11);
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
    line((d.draft?'Вартість за проєктом – ':'До сплати – ')+Number(t.amount).toFixed(2)+(d.draft?' грн. Не оплачувати.':' грн. Повна передоплата до '+t.due),12);
    if(!d.draft){line(t.details);line('Призначення платежу – '+t.purpose);}
    if(!invoice){
      if(!d.draft)line('Замовляю навчання для себе за власні кошти. Приймаю зазначену в заяві редакцію оферти й умови обраного набору.');
      const choice=s?.choice||d.preference||(applies(d.challenge?.choice,t.from)&&d.challenge.expires>Date.now()?d.challenge.choice:null);
      if(choice){
        if(y<194)next();
        line(d.draft?'Попередній вибір слухача':s?'Початок навчання • умови підписано':'Початок навчання • очікує підпису',11);
        lines(choice).forEach(value=>line(value,10,3));
      }else if(d.draft)line('Слухач ще не зберіг вибір.');
      if(d.cancelled)line('Заяву скасовано '+date(d.cancelled));
      if(s){
        if(s.early&&!s.choice)line('Прошу почати навчання до спливу 14 днів. Мене повідомлено про можливі наслідки для права відмови.');
        line(s.method+' • '+s.nonce,9);
        line('SHA-256 умов заяви  '+s.hash,8.5);
        line('Підтвердження акцепту  '+s.proof,8.5);
      }
      line('SHA-256 оферти  '+v.sha256,8.5);
      if(t.intake)line('Набір  '+t.intake,9);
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
