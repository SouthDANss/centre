const {google} = require('../lib/google');
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary','Authorization');
  const send = (code,error) => res.status(code).json({error});
  if (req.method!=='GET') return send(405,'Лише GET.');
  const match=/^Bearer ([^\s]{1,8192})$/.exec(req.headers.authorization || '');
  const denied=()=>send(401,'Увійдіть до кабінету повторно.');
  if (!match) return denied();
  const key=process.env.FIREBASE_WEB_API_KEY;
  if(!key) return send(503,'Кабінет ще не підключений.');
  try {
    const verify=await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(key), {
      method:'POST', signal:AbortSignal.timeout(12000), redirect:'error',
      headers:{'Content-Type':'application/json'}, body:JSON.stringify({idToken:match[1]})
    });
    if (verify.status>=500 || verify.status===429) throw Error('identity');
    if (!verify.ok) return denied();
    const user=(await verify.json()).users?.[0];
    if (!user?.localId || !user.email || user.disabled) return denied();
    if (user.emailVerified!==true) return send(403,'Підтвердьте електронну пошту.');
    // Firebase performs the actual token verification above. Bind its result to this project and verified email.
    let claims;
    try { claims=JSON.parse(Buffer.from(match[1].split('.')[1],'base64url').toString('utf8')); }
    catch { return denied(); }
    if (claims?.aud!=='centre-20930' || claims.iss!=='https://securetoken.google.com/centre-20930' ||
        claims.sub!==user.localId || claims.email_verified!==true ||
        claims.email?.trim().toLowerCase()!==user.email.trim().toLowerCase()) return denied();
    const data = await google('myEnrollments',{email:user.email.trim().toLowerCase(),uid:user.localId});
    if (!Array.isArray(data.enrollments)) throw Error('data');
    return res.status(200).json({enrollments:data.enrollments});
  } catch (_) { return send(503,'Не вдалося завантажити заявки. Спробуйте пізніше.'); }
};
