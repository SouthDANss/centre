'use strict';
const {verifyUser,ApiError}=require('../lib/identity');
const {run}=require('../lib/learning');
module.exports=async function learning(req,res){
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('Vary','Authorization');
  const send=(code,error)=>res.status(code).json({error});
  try{
    if(req.method!=='POST')return send(405,'Дозволено POST.');
    const user=await verifyUser(req);
    if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return send(415,'Потрібен JSON.');
    if(!req.body||typeof req.body!=='object'||Buffer.byteLength(JSON.stringify(req.body))>1700000)return send(400,'Перевірте розмір та формат даних.');
    return res.status(200).json(await run(user,req.body));
  }catch(error){
    if(error instanceof ApiError)return send(error.status,error.message);
    return send(503,'Не вдалося підтвердити операцію. Оновіть дані перед повторною спробою.');
  }
};
