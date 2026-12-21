const {illustrated,headers,table,roleFor,approved,materials,invoiceInfo,theme}=require('./model');
// Google validates Vercel's production subject and the project/team IDs at token exchange.
const projectId='centre-20930';
const appId='1:230616211176:web:221e2169e07a4b1f33f35d';
const reader='dpu-centre-reader@'+projectId+'.iam.gserviceaccount.com';
const audience='//iam.googleapis.com/projects/230616211176/locations/global/workloadIdentityPools/dpu-centre/providers/vercel';
const expected='owner:southdanss-projects:project:centre:environment:production';
const identityHeader=['ApplicationID','CreatedAt','Email'];
const statusHeader=['ProgramTitle','FirebaseUID','EnrollmentStatus','PaymentStatus','Amount','InvoiceNumber','InvoiceUrl'];

async function query(url,stage,token,body) {
  const headers={Accept:'application/json'};
  if(token) headers.Authorization='Bearer '+token;
  if(body) headers['Content-Type']='application/json';
  const res=await fetch(url,{method:body?'POST':'GET',headers,redirect:'error',
    signal:AbortSignal.timeout(7500),body:body?JSON.stringify(body):undefined});
  if(!res.ok) {
    console.error('Google service error',stage,res.status);
    throw Error('Google service unavailable');
  }
  return res.json();
}

async function exchange(write) {
  let jwt;
  if(process.env.VERCEL_ENV==='production') {
    const {getVercelOidcToken}=await import('@vercel/oidc');
    jwt=await getVercelOidcToken();
  } else if(process.env.NODE_ENV==='test' && !process.env.VERCEL) jwt=process.env.TEST_OIDC;
  if(!jwt) throw Error('Missing production identity');
  // Only a local sanity check. The trust boundary is the verification at Google STS.
  const claims=JSON.parse(Buffer.from(jwt.split('.')[1],'base64url').toString('utf8'));
  if (claims.sub!==expected || claims.iss!=='https://oidc.vercel.com/southdanss-projects') {
    console.error('Check Vercel OIDC issuer and subject'); throw Error('Identity');
  }
  const sts=await query('https://sts.googleapis.com/v1/token','federation',null,{
    grantType:'urn:ietf:params:oauth:grant-type:token-exchange',audience,
    scope:'https://www.googleapis.com/auth/iam',requestedTokenType:'urn:ietf:params:oauth:token-type:access_token',
    subjectTokenType:'urn:ietf:params:oauth:token-type:jwt',subjectToken:jwt
  });
  if(!sts.access_token) throw Error('STS');
  const access=await query('https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/'+reader+':generateAccessToken',
    'credentials',sts.access_token,{scope:['https://www.googleapis.com/auth/spreadsheets'+(write?'':'.readonly')],lifetime:'600s'});
  if(!access.accessToken) throw Error('token');
  return access.accessToken;
}

// Read requests never ask for the edit scope. Only the authorized mutation paths call write functions.
const tokens=new Map();
function credential(write=false){
  let slot=tokens.get(write);
  if(!slot||Date.now()>=slot.expires){
    const pending=exchange(write).catch(err=>{tokens.delete(write);throw err;});
    slot={pending,expires:Date.now()+480000};tokens.set(write,slot);
  }
  return slot.pending;
}
function sheetId(){
  const id=process.env.DPU_SHEET_ID;
  if(!/^[A-Za-z0-9_-]{20,100}$/.test(id||''))throw Error('Spreadsheet');
  return id;
}
const base=()=> 'https://sheets.googleapis.com/v4/spreadsheets/'+sheetId()+'/values';
async function read(ranges,serial=false){
  const url=new URL(base()+':batchGet');
  if(serial)url.searchParams.set('valueRenderOption','UNFORMATTED_VALUE');
  ranges.forEach(range=>url.searchParams.append('ranges',range));
  const data=await query(url,'spreadsheet',await credential());
  if(data.spreadsheetId!==sheetId()||data.valueRanges?.length!==ranges.length)throw Error('Unexpected response');
  return data.valueRanges.map(block=>block.values||[]);
}
async function batch(rows){
  const data=rows.map(([range,values])=>({range,values:[values]}));
  const r=await query(base()+':batchUpdate','sheet updates',await credential(true),{valueInputOption:'RAW',data});
  if(r.spreadsheetId!==sheetId()||r.responses?.length!==rows.length)throw Error('Incomplete update');
}
async function append(range,row){
  const r=await query(base()+'/'+encodeURIComponent(range)+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',
    'sheet append',await credential(true),{values:[row]});
  if(r.spreadsheetId!==sheetId()||r.updates?.updatedRows!==1)throw Error('Append failed');
}
async function permissions(){
  const [raw]=await read(['Access!A:D']);
  return table(raw,headers.roles);
}
async function google(action,params={}){
  const intake=require('./intake'),payments=require('./payments');
  if(action==='catalog'){
    const [programs,settings,branding,posts]=await read(['Programs!A:O','Site!A1:C2','Brand!A1:C2','Posts!A:H']);
    const [form]=table(settings,headers.site);
    const all=intake.programs(programs).filter(p=>p.id&&p.title);
    const active=all.filter(p=>p.status.toLowerCase()==='active');
    const synced=form?.SyncedPrograms===JSON.stringify(active.map(r=>[r.id,r.title]));
    const news=illustrated(posts,headers.posts).filter(p=>p.State==='published'&&p.ID&&p.Title)
      .map(p=>({id:p.ID,title:p.Title,body:p.Body,cover:p.cover,link:p.Link,created:p.Created})).reverse();
    return {programs:all.filter(intake.listed).map(r=>({...r,status:'active',dates:intake.dates(r.intake,r.status),materials:materials(r.materials).filter(m=>m.kind!=='test')})),projectId,appId,news,
      theme:theme(table(branding,headers.brand.slice(0,3))[0]),googleFormUrl:synced&&active.length?form.googleFormUrl:'',entry:form?.entry||''};
  }
  if(action!=='myEnrollments'||!params.uid||!params.email)throw Error('Unexpected request');
  const [identity,status,extra,programs,roles]=await read(['Enrollments!A:C','Enrollments!H:N','Enrollments!Q:S','Programs!A:O','Access!A:D']);
  const people=table(identity,identityHeader), details=table(status,statusHeader);
  const add=table(extra.map(r=>r.slice(0,2)),headers.enrollments.slice(16)),courses=intake.programs(programs);
  const serials=courses.some(p=>p.intake)?(await read(['Enrollments!B:B'],true))[0]:[];
  const canAdmin=!!roleFor(params.email,table(roles,headers.roles));
  const enrollments=[];
  for(const [i,r] of people.entries()){
    const d=details[i],e=add[i]||{};
    if(!r.ApplicationID||!d?.ProgramTitle||r.Email.toLowerCase()!==params.email||(d.FirebaseUID&&d.FirebaseUID!==params.uid))continue;
    const matches=courses.filter(p=>p.id&&(e.ProgramID?p.id===e.ProgramID:p.title===d.ProgramTitle));
    const course=matches.length===1?matches[0]:null;
    const a={...r,...d,...e,_row:r._row,createdSerial:serials[i+1]?.[0],events:extra[0][2]===payments.column?payments.history(extra[i+1]?.[2]):[]};
    const dates=intake.dates(intake.scopeFor(a,course));
    enrollments.push({...payments.info(a),enrolled:approved(d.EnrollmentStatus),dates,applicationId:r.ApplicationID,createdAt:r.CreatedAt,programTitle:course?.title||d.ProgramTitle,
      enrollmentStatus:d.EnrollmentStatus,paymentStatus:d.PaymentStatus,amount:d.Amount,
      invoiceNumber:d.InvoiceNumber,invoiceUrl:d.InvoiceUrl,invoice:invoiceInfo(e.InvoiceDetails),
      hours:course?.hours||'',materials:approved(d.EnrollmentStatus)?materials(course?.materials,true).filter(m=>m.kind!=='test'):[]});
  }
  return {enrollments,canAdmin};
}
module.exports={google,read,permissions,batch,append};

// Used only by the authenticated agreement service. Creating a separate sheet
// never changes the shape of the existing registration table.
async function structure(){
  const response=await query(base().replace(/\/values$/,'')+'?fields=properties(locale,timeZone,autoRecalc),sheets(properties(sheetId,title))','tabs',await credential());
  return {tabs:Object.fromEntries(response.sheets.map(({properties:p})=>[p.title,p.sheetId])),properties:response.properties};
}
async function worksheetIds(){return (await structure()).tabs;}
function update(sheetId,rowIndex,columnIndex,values){
  return {updateCells:{start:{sheetId,rowIndex,columnIndex},rows:[{values:values.map(stringValue=>({userEnteredValue:{stringValue}}))}],fields:'userEnteredValue'}};
}
async function atomic(requests){
  return query(base().replace(/\/values$/,':batchUpdate'),'contract transaction',await credential(true),{requests});
}
Object.assign(module.exports,{worksheetIds,structure,update,atomic});
