'use strict';
const google=require('./google');
const intake=require('./intake');
const {hash,table,headers,approved,roleFor,materials}=require('./model');
const {fail}=require('./identity');

const sheet='DPU_Learning', columns=['EventID','RecordedAt','Data'];
const cellRow=values=>({values:values.map(stringValue=>({userEnteredValue:{stringValue}}))});
const append=(sheetId,values)=>({appendCells:{sheetId,rows:[cellRow(values)],fields:'userEnteredValue'}});
function journal(rows){
  return table(rows,columns).map(row=>{
    const event=JSON.parse(row.Data);
    if(!event.id||event.id!==row.EventID)throw Error('Invalid journal');
    return {...event,row:row._row};
  });
}
async function load(user,admin){
  const tabs=await google.worksheetIds();
  const sheetId=tabs[sheet];
  const [en,co,ac,log]=await google.read(['Enrollments!A:Q','Programs!A:O','Access!A:D',...(sheetId==null?[]:[sheet+'!A:C'])],true);
  const canAdmin=!!roleFor(user.email,table(ac,headers.roles));
  if(admin&&!canAdmin)fail(403,'Потрібні права адміністратора.');
  const courses=intake.programs(co), people=[],unassigned=[],programs=[];
  const events=journal(log||[columns]);
  for(const a of table(en,headers.enrollments.slice(0,17))){
    const email=a.Email.toLowerCase();
    if(!a.ApplicationID||!email||!approved(a.EnrollmentStatus))continue;
    if(!admin&&(email!==user.email||a.FirebaseUID&&a.FirebaseUID!==user.uid))continue;
    const matches=courses.filter(c=>c.id&&(a.ProgramID?c.id===a.ProgramID:c.title===a.ProgramTitle));
    const course=matches.length===1?matches[0]:null;
    if(!admin){
      // Only confirmed applications belonging to this verified account reach the classroom.
      programs.push({applicationId:a.ApplicationID,programTitle:course?.title||a.ProgramTitle,hours:course?.hours||'',
        materials:materials(course?.materials,true).filter(m=>m.kind!=='test')});
    }
    if(!course)continue;
    const binding=hash([course.id,a.ApplicationID,email]);
    const assigned=events.findLast(e=>e.kind==='bind'&&e.binding===binding);
    const scope=assigned?[course.intake,...(course.intake?.previousIntakes||[])].find(s=>s?.id===assigned.intake)
      :intake.scopeFor({...a,createdSerial:en[a._row-1][1]},course);
    if(!scope){
      unassigned.push({app:a.ApplicationID,course:course.id,name:a.FullName,binding});
      continue;
    }
    // Two forms from the same account for one intake must not double the attempt budget.
    people.push({app:a.ApplicationID,key:hash([course.id,scope.id,email]),name:a.FullName,course:course.id,scope});
  }
  const tests=[...new Map(events.filter(e=>e.kind==='quiz').map(e=>[e.quiz,e])).values()];
  return {events,tests,courses,people,unassigned,programs,canAdmin,sheetId,user};
}
async function image(db,id){
  const event=db.events.find(e=>e.id===id&&e.kind==='template'&&e.image===e.id);
  if(!event)throw Error('No background');
  const [[cells]]=await google.read([sheet+'!A'+event.row+':AN'+event.row]);
  if(!cells||cells[0]!==id||hash(cells.slice(3).join(''))!==event.digest)throw Error('Changed background');
  return cells.slice(3).join('');
}
function guard(sheetId,key){
  const name='DPU_L_'+hash(key);
  return {addNamedRange:{namedRange:{name,namedRangeId:name,range:{sheetId,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:1}}}};
}
// Named-range IDs and the row append commit together. A competing request cannot
// spend one attempt twice, issue two certificates or reuse a serial number.
async function save(db,event,locks,jpg){
  const sheetId=db.sheetId??17029129,req=[];
  if(db.sheetId==null){
    req.push({addSheet:{properties:{title:sheet,sheetId,gridProperties:{columnCount:40,rowCount:1000,frozenRowCount:1}}}},append(sheetId,columns));
  }
  const raw=JSON.stringify({...event,by:db.user.uid});
  if(raw.length>47000)fail(400,'Забагато тексту для запису. Скоротіть вміст або додайте посилання.');
  const chunks=jpg?jpg.match(/.{1,44000}/g):[];
  req.push(...locks.map(key=>guard(sheetId,key)),append(sheetId,[event.id,new Date().toISOString(),raw,...chunks]));
  try{await google.atomic(req);}
  catch(error){error.retryLearning=true;throw error;}
}
// Finalize expired sessions in a single batch even when an entire class leaves the page.
async function settle(db,rows){
  if(!rows.length)return;
  const changes=rows.flatMap(({event,lock})=>[guard(db.sheetId,lock),
    append(db.sheetId,[event.id,new Date().toISOString(),JSON.stringify({...event,by:'timer'})])]);
  try{await google.atomic(changes);}
  catch(error){error.retryLearning=true;throw error;}
  db.events.push(...rows.map(r=>r.event));
}
module.exports={image,save,load,settle};
