const {google} = require('../lib/google');
const fields=['title','id','category','format','hours','audience','description','shortDescription','results','featured'];
module.exports=async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if (req.method!=='GET') return res.status(405).json({error:'GET'});
  const apiKey=process.env.FIREBASE_WEB_API_KEY;
  if (!apiKey && !process.env.APPS_SCRIPT_URL && !process.env.APPS_SCRIPT_SHARED_SECRET) {
    return res.status(200).json({demo:true});
  }
  try {
    const {programs,projectId,appId,googleFormUrl,entry}=await google('catalog');
    if (!apiKey || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId||'') ||
        !/^1:\d+:web:[a-z0-9]+$/i.test(appId||'') || !Array.isArray(programs)) throw Error('config');
    const form=/^https:\/\/docs\.google\.com\/forms\/(?:u\/\d+\/)?d\/(?:e\/)?[A-Za-z0-9_-]+\/viewform(?:\?[^#]*)?$/;
    res.setHeader('Cache-Control','public, max-age=0, s-maxage=30');
    return res.status(200).json({
      firebase:{apiKey,projectId,authDomain:projectId+'.firebaseapp.com',appId},
      googleFormUrl:form.test(googleFormUrl)?googleFormUrl:'',
      entry:/^entry\.\d+$/.test(entry||'')?entry:'',
      programs:programs.filter(p=>p.status?.toLowerCase()==='active' && p.id && p.title)
        .map(p=>Object.fromEntries(fields.map(k=>[k,String(p[k]??'')])))
    });
  } catch (_) { return res.status(503).json({error:'Каталог тимчасово недоступний.'}); }
};
