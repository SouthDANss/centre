const {google} = require('../lib/google');
const {sheetAmount}=require('../lib/model');
const fields=['title','id','category','format','hours','audience','description','shortDescription','results','featured','price','cover'];
module.exports=async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if (req.method!=='GET') return res.status(405).json({error:'GET'});
  const apiKey=process.env.FIREBASE_WEB_API_KEY;
  if (!apiKey && !process.env.DPU_SHEET_ID && process.env.VERCEL_ENV!=="production") {
    return res.status(200).json({demo:true});
  }
  try {
    const {programs,projectId,appId,googleFormUrl,entry,news,theme}=await google('catalog');
    if (!apiKey || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId||'') ||
        !/^1:\d+:web:[a-z0-9]+$/i.test(appId||'') || !Array.isArray(programs)) throw Error('config');
    const form=/^https:\/\/docs\.google\.com\/forms\/(?:u\/\d+\/)?d\/(?:e\/)?[A-Za-z0-9_-]+\/viewform(?:\?[^#]*)?$/;
    if(!programs.some(p=>p.dates))res.setHeader('Cache-Control','public, max-age=0, s-maxage=30');
    return res.status(200).json({
      news,theme, firebase:{apiKey,projectId,authDomain:projectId+'.firebaseapp.com',appId},
      googleFormUrl:form.test(googleFormUrl)?googleFormUrl:'',
      entry:/^entry\.\d+$/.test(entry||'')?entry:'',
      programs:programs.filter(p=>p.status?.toLowerCase()==='active' && p.id && p.title)
        .map(p=>({...Object.fromEntries(fields.map(k=>[k,String(p[k]??'')])),dates:p.dates,price:sheetAmount(p.price),materials:p.materials}))
    });
  } catch (_) { return res.status(503).json({error:'Каталог тимчасово недоступний.'}); }
};
