const {verifyUser,ApiError}=require('../lib/identity');
const {google} = require('../lib/google');
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary','Authorization');
  const send = (code,error) => res.status(code).json({error});
  if (req.method!=='GET') return send(405,'Лише GET.');
  try {
    const user=await verifyUser(req);
    const data=await google('myEnrollments',user);
    if(!Array.isArray(data.enrollments)) throw Error('data');
    return res.status(200).json({enrollments:data.enrollments,canAdmin:!!data.canAdmin});
  } catch(error) {
    if(error instanceof ApiError) return send(error.status,error.message);
    return send(503,'Не вдалося завантажити заявки. Спробуйте пізніше.');
  }
};
