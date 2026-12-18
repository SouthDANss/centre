const {publicPage}=require('../lib/page');
module.exports=async function page(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET')return res.status(405).json({error:'GET'});
  if(!process.env.DPU_SHEET_ID&&process.env.VERCEL_ENV!=='production')return res.status(200).json({page:null});
  try{
    const page=await publicPage();
    res.setHeader('Cache-Control','public, max-age=0, s-maxage=20');
    return res.status(200).json({page});
  }catch{return res.status(503).json({error:'Не вдалося отримати оформлення сторінки.'});}
};
