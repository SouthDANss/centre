// The only Google principal trusted by this service is the project's read-only account.
// Google validates Vercel's production subject and the project/team IDs at token exchange.
const projectId='centre-20930';
const appId='1:230616211176:web:221e2169e07a4b1f33f35d';
const reader='dpu-centre-reader@'+projectId+'.iam.gserviceaccount.com';
const audience='//iam.googleapis.com/projects/230616211176/locations/global/workloadIdentityPools/dpu-centre/providers/vercel';
const expected='owner:southdanss-projects:project:centre:environment:production';
const courseHeader=['id','title','category','hours','format','audience','description','shortDescription','results','featured','status'];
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

async function exchange() {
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
    'credentials',sts.access_token,{scope:['https://www.googleapis.com/auth/spreadsheets.readonly'],lifetime:'600s'});
  if(!access.accessToken) throw Error('token');
  return access.accessToken;
}

let pending,expires=0;
async function read(ranges) {
  const id=process.env.DPU_SHEET_ID;
  if(!/^[A-Za-z0-9_-]{20,100}$/.test(id||'')) throw Error('Spreadsheet');
  if(!pending || Date.now()>=expires){
    expires=Date.now()+480000;
    pending=exchange().catch(err=>{pending=null;throw err;});
  }
  const token=await pending;
  const url=new URL('https://sheets.googleapis.com/v4/spreadsheets/'+id+'/values:batchGet');
  ranges.forEach(range=>url.searchParams.append('ranges',range));
  const data=await query(url,'spreadsheet',token);
  if(data.spreadsheetId!==id || data.valueRanges?.length!==ranges.length) throw Error('Unexpected response');
  return data.valueRanges.map(block=>block.values||[]);
}

function table([header,...rows],fields) {
  if(header?.join('|')!==fields.join('|')) throw Error('Sheet headings');
  return rows.map(row=>Object.fromEntries(fields.map((k,i)=>[k,String(row[i]??'').trim()])));
}

async function google(action, params={}) {
  if(action==='catalog'){
    const [programs,settings]=await read(['Programs!A:K','Site!A1:B2']);
    const [form]=table(settings,['googleFormUrl','entry']);
    return {programs:table(programs,courseHeader),projectId,appId,googleFormUrl:form?.googleFormUrl||'',entry:form?.entry||''};
  }
  if(action!=='myEnrollments'||!params.uid||!params.email) throw Error('Unexpected request');
  // One batch, matching row offsets. Never load the name, organisation, position or telephone.
  const [identity,status]=await read(['Enrollments!A:C','Enrollments!H:N']);
  const people=table(identity,identityHeader), details=table(status,statusHeader);
  if(people.length!==details.length) throw Error('Inconsistent rows');
  const enrollments=[];
  for(const [i,r] of people.entries()){
    const d=details[i];
    if(!r.ApplicationID || !d.ProgramTitle || r.Email.toLowerCase()!==params.email ||
       (d.FirebaseUID && d.FirebaseUID!==params.uid)) continue;
    enrollments.push({applicationId:r.ApplicationID,createdAt:r.CreatedAt,programTitle:d.ProgramTitle,
      enrollmentStatus:d.EnrollmentStatus,paymentStatus:d.PaymentStatus,amount:d.Amount,
      invoiceNumber:d.InvoiceNumber,invoiceUrl:d.InvoiceUrl});
  }
  return {enrollments};
}
module.exports={google};
