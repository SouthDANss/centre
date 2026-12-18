class ApiError extends Error {
  constructor(status,message){super(message);this.status=status;}
}
function fail(status,message){throw new ApiError(status,message);}
async function verifyUser(req) {
  const match=/^Bearer ([^\s]{1,8192})$/.exec(req.headers.authorization || '');
  const denied=()=>fail(401,'Увійдіть до кабінету повторно.');
  if (!match) return denied();
  const key=process.env.FIREBASE_WEB_API_KEY;
  if(!key) return fail(503,'Кабінет ще не підключений.');
    const verify=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(key), {
      method:'POST', signal:AbortSignal.timeout(12000), redirect:'error',
      headers:{'Content-Type':'application/json'}, body:JSON.stringify({idToken:match[1]})
    });
    if (verify.status>=500 || verify.status===429) throw Error('identity');
    if (!verify.ok) return denied();
    const user=(await verify.json()).users?.[0];
    if (!user?.localId || !user.email || user.disabled) return denied();
    if (user.emailVerified!==true) return fail(403,'Підтвердьте електронну пошту.');
    // Firebase performs the actual token verification above. Bind its result to this project and verified email.
    let claims;
    try { claims=JSON.parse(Buffer.from(match[1].split('.')[1],'base64url').toString('utf8')); }
    catch { return denied(); }
    if (claims?.aud!=='centre-20930' || claims.iss!=='https://securetoken.google.com/centre-20930' ||
        claims.sub!==user.localId || claims.email_verified!==true ||
        claims.email?.trim().toLowerCase()!==user.email.trim().toLowerCase()) return denied();
    return {email:user.email.trim().toLowerCase(),uid:user.localId};
}
module.exports={verifyUser,fail,ApiError};
