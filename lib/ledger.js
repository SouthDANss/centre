'use strict';
const google=require('./google');
const {createHmac}=require('node:crypto');
const {headers,table}=require('./model');
const {sha,stamp}=require('./agreements');
const {fail}=require('./identity');
const title='DPU_Contracts';
const columns=['Record','Revision','Event','Snapshot','Seal'];
const cells=values=>({values:values.map(stringValue=>({userEnteredValue:{stringValue}}))});
const append=(sheetId,row)=>({appendCells:{sheetId,rows:[cells(row)],fields:'userEnteredValue'}});
const seal=(demo,raw)=>demo?sha(raw):createHmac('sha256',process.env.DPU_CONTRACT_SECRET).update(raw).digest('hex');
function parse(rows){
  const records=new Map();
  if(rows[0]?.join('|')!==columns.join('|'))throw Error('Unexpected registry');
  for(const [id,rev,type,raw,mac] of rows.slice(1)){
    const d=JSON.parse(raw);
    if(!d||d.id!==id||d.demo!==id.startsWith('test-')||d.rev!==Number(rev)||
       d.rev!==(records.get(id)?.rev||0)+1||d.previous!==records.get(id)?.seal||
       mac!==seal(d.demo,raw)||type!==d.history.at(-1)?.type)throw Error('Invalid ledger row');
    records.set(id,{...d,seal:mac});
  }
  return records;
}
async function load(create=false){
  let tabs=await google.worksheetIds();
  if(tabs[title]==null&&create){
    const sheetId=17029124;
    await google.atomic([{addSheet:{properties:{title,sheetId,gridProperties:{columnCount:5,rowCount:1000,frozenRowCount:1}}}},append(sheetId,columns)]);
    tabs[title]=sheetId;
  }
  const [en,co,rows]=await google.read(['Enrollments!A:R','Programs!A:M',...(tabs[title]==null?[]:[title+'!A:E'])]);
  return {tabs,apps:table(en,headers.enrollments),courses:table(co,headers.programs),records:parse(rows||[columns])};
}
function application(db,id){
  const hits=db.apps.filter(r=>r.ApplicationID===id);
  if(hits.length!==1)fail(409,'Не вдалося однозначно визначити заявку.');
  return hits[0];
}
async function save(db,d,type,user,a){
  const sheetId=db.tabs[title];
  const rev=(d.rev||0)+1;
  d.previous=d.seal;delete d.seal;d.rev=rev;
  d.history.push({at:stamp(),type,by:d.demo?'demo':user.uid});
  const raw=JSON.stringify(d);
  if(raw.length>47000)fail(409,'Досягнуто межу запису. Зверніться до адміністратора.');
  const mac=seal(d.demo,raw);
  // A named range has a unique spreadsheet-wide ID. A racing request for
  // the same revision invalidates the whole batch, including the invoice.
  const guard='DPU_'+sha(d.id+'|'+rev).slice(0,40);
  const requests=[{addNamedRange:{namedRange:{name:guard,namedRangeId:guard,range:{sheetId,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:1}}}},
    append(sheetId,[d.id,String(rev),type,raw,mac])];
  if(a&&type==='signed'&&!d.demo){
    const t=d.terms;
    const write=(columnIndex,values)=>({updateCells:{start:{sheetId:db.tabs.Enrollments,rowIndex:a._row-1,columnIndex},rows:[cells(values)],fields:'userEnteredValue'}});
    requests.push(write(10,['Очікує оплати',t.amount+' грн',d.signed.number]),
      write(17,[JSON.stringify({date:d.signed.at,payer:t.name,details:t.details+'\nПризначення платежу – '+t.purpose})]));
  }
  await google.atomic(requests);
  d.seal=mac;
  db.records.set(d.id,d);
}
module.exports={parse,application,save,load};
