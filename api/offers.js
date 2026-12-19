const {publicInfo,asset}=require('../lib/agreements');
module.exports=(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET')return res.status(405).end();
  const info=publicInfo();
  if(!req.query?.id)return res.status(200).json(info);
  const v=info.versions.find(x=>x.id===req.query.id);
  if(!v)return res.status(404).end();
  const sig=req.query.kind==='p7s';
  res.setHeader('Content-Type',sig?'application/pkcs7-signature':'application/pdf');
  res.setHeader('Content-Disposition',(sig?'attachment':'inline')+'; filename="offer-'+v.id+'.pdf'+(sig?'.p7s':'')+'"');
  return res.status(200).send(asset(v,sig?'p7s':'pdf'));
};
