const {pack}=require('./contract-pdf');
const {lines,localTime}=require('./early-start');
const {stamp}=require('./agreements');
async function deliver(d,code){
  if(d.draft)throw Error('Drafts cannot be sent for signature or payment');
  const msg=code?{
    subject:'Код для підписання заяви ДПУ',
    text:'Код для програми «'+d.terms.course+'» – '+code+'. Діє 10 хвилин. Нікому його не повідомляйте. Якщо ви не запитували код, проігноруйте лист.'+'\n'+lines(d.challenge.choice).join('\n')
  }:{
    subject:(d.demo?'Тест • ':'')+'Договір № '+d.signed.number+' • ДПУ',
    text:'Договір № '+d.signed.number+' від '+localTime(d.signed.at)+'. Програма «'+d.terms.course+'». Додаємо оферту, заяву та рахунок.'+
      '\n'+lines(d.signed.choice).join('\n')+'\n'+
      (d.demo?' Це тест. Не оплачуйте рахунок.':' Порядок відмови та повернення коштів наведено в розділі 4 оферти. Для звернень – 11.02@dpu.edu.ua.'),
    attachments:await pack(d)
  };
  if(d.demo){
    d.inbox={code,subject:msg.subject,text:msg.text,at:stamp(),files:msg.attachments?.map(a=>a.filename)};
    return 'sandbox';
  }
  const response=await fetch('https://api.resend.com/emails',{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
    headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json',
      'Idempotency-Key':code?'otp-'+d.challenge.nonce:'docs-'+d.signed.nonce+'-'+d.dispatch.id},
    body:JSON.stringify({from:process.env.DPU_MAIL_FROM,to:[d.terms.email],...msg})});
  if(!response.ok)throw Error('Email service');
  const result=await response.json();if(!result.id)throw Error('No receipt');
  return result.id;
}
module.exports={deliver};
