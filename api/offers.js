const {publicInfo,asset}=require('../lib/agreements');
module.exports=(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET')return res.status(405).end();
  const info=publicInfo();
  if(req.query?.start!==undefined){
    const date=req.query.start;
    if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)return res.status(400).end();
    return res.status(200).json(require('../lib/early-start').windowFor(date));
  }
  if(!req.query?.id)return res.status(200).json(info);
  if(info.draft&&req.query.id===info.draft.id&&req.query.kind==='pdf'){
    res.setHeader('Content-Type','application/pdf');
    res.setHeader('Content-Disposition','inline; filename="DPU_Oferta_draft.pdf"');
    res.setHeader('X-Robots-Tag','noindex');
    return res.status(200).send(asset(info.draft));
  }
  const v=info.versions.find(x=>x.id===req.query.id);
  if(!v)return res.status(404).end();
  const sig=req.query.kind==='p7s';
  res.setHeader('Content-Type',sig?'application/pkcs7-signature':'application/pdf');
  res.setHeader('Content-Disposition',(sig?'attachment':'inline')+'; filename="offer-'+v.id+'.pdf'+(sig?'.p7s':'')+'"');
  return res.status(200).send(asset(v,sig?'p7s':'pdf'));
};
