const {verifyUser,ApiError}=require('../lib/identity');
const {google} = require('../lib/google');
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary','Authorization');
  const send = (code,error) => res.status(code).json({error});
  if (!['GET','POST'].includes(req.method)) return send(405,'Лише GET та POST.');
  try {
    const user=await verifyUser(req);
    if(req.method==='POST'){
      if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')||!req.body||Buffer.byteLength(JSON.stringify(req.body))>2500)return send(400,'Перевірте запит.');
      return res.status(200).json(await require('../lib/payments').report(user,req.body));
    }
    const data=await google('myEnrollments',user);
    if(!Array.isArray(data.enrollments)) throw Error('data');
    return res.status(200).json({enrollments:data.enrollments,canAdmin:!!data.canAdmin});
  } catch(error) {
    if(error instanceof ApiError) return send(error.status,error.message);
    return send(503,'Не вдалося завантажити заявки. Спробуйте пізніше.');
  }
};
