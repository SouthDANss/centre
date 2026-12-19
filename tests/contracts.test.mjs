import {test} from 'node:test';
import assert from 'node:assert/strict';
import ag from '../lib/agreements.js';
import sheets from '../lib/google.js';
import {headers} from '../lib/model.js';
import ledger from '../lib/ledger.js';
import {PDFDocument} from 'pdf-lib';
import {documentFor} from '../lib/contract-pdf.js';
import {deliver} from '../lib/contract-mail.js';
import handler from '../api/contracts.js';

const u={uid:'staff',email:'admin@example.invalid'};
const issue=d=>ag.issue(d,u,{individual:true,accept:true,termsHash:ag.hash(d.terms)});
test('Відмова від непідтверджених умов, обмеження запитів, спроб, строку і повторного підписання',()=>{
  const d=ag.example(u);
  assert.throws(()=>ag.issue(d,u,{}));
  const code=issue(d);
  assert.throws(()=>issue(d));
  assert.throws(()=>ag.accept(d,{uid:'other'},code));
  d.terms.amount='701';assert.throws(()=>ag.accept(d,u,code));d.terms.amount='700';
  for(let i=0;i<5;i++)assert.equal(ag.accept(d,u,'000000'),false);
  assert.throws(()=>ag.accept(d,u,code));
  const expired=ag.example(u),n=issue(expired);expired.challenge.expires=Date.now()-1;
  assert.throws(()=>ag.accept(expired,u,n));
  const ok=ag.example(u),valid=issue(ok);
  assert.equal(ag.accept(ok,u,valid),true);assert.throws(()=>ag.accept(ok,u,valid));
  assert.equal(ok.challenge,undefined);assert.equal(ok.inbox,undefined);
});
test('Тестові документи ізольовані. Без підписаної редакції приймання реальних заяв закрито',()=>{
  const d=ag.example(u);
  assert.ok(ag.access(d,u,true));
  assert.equal(ag.access(d,{email:'new@example.invalid'},true),false);
  assert.equal(ag.access(d,u,false),false);
  if(!ag.ready())assert.throws(()=>ag.create(u,{}, {},{}));
  const app={...d,demo:false,terms:{...d.terms,email:'student@example.invalid'}};
  assert.equal(ag.access(app,u,false),false);
  assert.equal(ag.access(app,{email:app.terms.email},false),true);
  app.uid='student';
  assert.equal(ag.access(app,{email:app.terms.email,uid:'x'},false),false);
});
test('Зразки PDF, внутрішня доставка без зовнішньої пошти, збереження та контроль цілісності',async()=>{
  const d=ag.example(u),records=new Map(),db={records,tabs:{DPU_Contracts:10}};
  const rows=[['Record','Revision','Event','Snapshot','Seal']],guards=new Set();
  const orig=sheets.atomic;
  sheets.atomic=async req=>{
    const guard=req[0].addNamedRange.namedRange.namedRangeId;
    if(guards.has(guard))throw Error('duplicate');
    guards.add(guard);
    rows.push(req[1].appendCells.rows[0].values.map(x=>x.userEnteredValue.stringValue));
  };
  try{
    const copy=structuredClone(d);
    await ledger.save(db,d,'demo',u);
    await assert.rejects(()=>ledger.save(db,copy,'demo',u));
    const code=issue(d);await deliver(d,code);await ledger.save(db,d,'code',u);
    const next=ledger.parse(rows).get(d.id);
    assert.equal(next.inbox.code,code);
    assert.ok(ag.accept(next,u,code));await ledger.save(db,next,'signed',u);
    assert.equal(await deliver(next),'sandbox');await ledger.save(db,next,'sandbox',u);
    assert.equal(ledger.parse(rows).get(d.id).inbox.files.length,3);
    for(const kind of ['offer','statement','invoice']){
      const data=await documentFor(next,kind);assert.ok((await PDFDocument.load(data)).getPageCount());
    }
    rows[2][3]+=' ';assert.throws(()=>ledger.parse(rows));
  }finally{sheets.atomic=orig;}
});
test('Неавторизований запит до реєстру не читає Google Таблицю',async()=>{
  const res={setHeader(){},status(s){this.code=s;return this},json(){}};
  await handler({headers:{'content-type':'application/json'},method:'POST',body:{action:'registry',admin:true}},res);
  assert.equal(res.code,401);
});
