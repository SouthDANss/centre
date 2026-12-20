import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PDFDocument} from 'pdf-lib';
import {price} from '../lib/model.js';
import ag from '../lib/agreements.js';
import start from '../lib/early-start.js';
import {deliver} from '../lib/contract-mail.js';
import {documentFor} from '../lib/contract-pdf.js';

const u={uid:'test-user',email:'test@example.invalid'};
const choice=d=>({individual:true,accept:true,early:true,termsHash:ag.hash(d.terms),
  policy:ag.visible(d).timing.policy,windowRequired:true});

test('Суми у форматі Google Таблиць обробляються без втрати копійок',()=>{
  assert.equal(price('3 500'), '3500');
  assert.equal(price('3\u00a0500,25 грн'), '3500.25');
  assert.equal(price('1\u202f000\u202f000,50'), '1000000.5');
  assert.throws(()=>price('3 50'));
});
test('Межа у 14 днів залежить від календарної дати в Києві, включно з переходами часу',()=>{
  const before=Date.parse('2026-12-19T21:59Z'), after=before+120000;
  assert.equal(start.windowFor('2027-01-02',before).days,14);
  assert.equal(start.windowFor('2027-01-02',before).required,false);
  assert.equal(start.windowFor('2027-01-02',after).days,13);
  assert.equal(start.windowFor('2027-01-02',after).required,true);
  assert.equal(start.windowFor('2026-04-01',Date.parse('2026-03-18T20:00Z')).days,14);
  assert.equal(start.windowFor('2026-11-01',Date.parse('2026-10-19T19:00Z')).days,13);
  assert.equal(start.windowFor('2026-12-18',before).required,false);
});
test('Без окремого вибору або з підміною тексту ранню заяву підписати не можна',async()=>{
  const d=ag.example(u,7),b=choice(d);
  assert.throws(()=>ag.issue(d,u,{...b,early:false}),{status:400});
  assert.throws(()=>ag.issue(d,u,{...b,policy:'old'}),{status:409});
  const code=ag.issue(d,u,b);
  await deliver(d,code);
  const saved=structuredClone(d.challenge.choice);
  assert.ok(d.inbox.text.includes(saved.notice));
  d.challenge.choice.notice='other';
  assert.throws(()=>ag.accept(d,u,code),{status:410});
  d.challenge.choice=structuredClone(saved);
  assert.ok(ag.accept(d,u,code));
  assert.deepEqual(d.signed.choice,saved);
  await deliver(d);
  assert.ok(d.inbox.text.includes(saved.request));
  assert.ok(d.inbox.text.includes(saved.notice));
});
test('При переході з 14 на 13 днів старий код та застаріла форма відхиляються',t=>{
  let ms=Date.parse('2026-12-19T21:59Z');
  t.mock.method(Date,'now',()=>ms);
  const d=ag.example(u,14);
  assert.throws(()=>ag.issue(d,u,choice(d)),{status:409});
  const b={...choice(d),windowRequired:false,early:false},code=ag.issue(d,u,b);
  ms+=120000;
  assert.throws(()=>ag.accept(d,u,code),{status:410});
  assert.throws(()=>ag.issue(d,u,b),{status:409});
  assert.equal(ag.visible(d).pending,undefined);
  assert.ok(ag.visible(d).early);
});
test('Попередній вибір потрапляє в проєкт. Офіційний підпис, рахунок та надсилання недоступні',async t=>{
  if(ag.current())return t.skip('Опубліковано затверджену редакцію');
  process.env.DPU_CONTRACT_SECRET='isolated-test-key-'.repeat(3);
  delete process.env.DPU_DRAFTS;
  const source=ag.example(u,7).terms;
  const a={ApplicationID:'sample-1',FullName:'Тест',Email:u.email,FirebaseUID:u.uid};
  const p={id:'test',title:'Програма',hours:'7',format:'Онлайн',price:'700',status:'active'};
  const b={...source,preliminary:true,individual:true};
  const d=ag.create(u,a,p,b);
  assert.equal(d.id,ag.create(u,a,p,b).id);
  assert.notEqual(d.id,ag.create(u,a,p,b,false,1).id);
  assert.throws(()=>ag.preference(d,{...u,uid:'stranger'},choice(d)));
  assert.throws(()=>ag.preference(d,u,{...choice(d),early:false}));
  ag.preference(d,u,choice(d));
  assert.equal(d.preference.status,'requested');
  assert.equal(d.preference.termsHash,ag.hash(d.terms));
  const pdf=await PDFDocument.load(await documentFor(d,'contract'));
  assert.equal(pdf.getPageCount(),3);
  await assert.rejects(()=>documentFor(d,'invoice'));
  await assert.rejects(()=>deliver(d));
  assert.throws(()=>ag.issue(d,u,choice(d)));
  ag.preference(d,u,{later:true,termsHash:ag.hash(d.terms)});
  assert.equal(d.preference.status,'later');
  assert.equal(d.preference.request,undefined);
  assert.equal(d.signed,undefined);
});
