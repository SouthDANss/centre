// Адресу призначення задає тільки оператор у Vercel. Ніколи не брати її із запиту.
async function google(action, params = {}) {
  const url = process.env.APPS_SCRIPT_URL || '';
  const secret = process.env.APPS_SCRIPT_SHARED_SECRET || '';
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(url) || secret.length < 32) {
    throw new Error('configuration');
  }
  const response = await fetch(url, {
    method: 'POST', signal: AbortSignal.timeout(20000),
    headers: {'Content-Type':'application/json'},
    body: JSON.stringify({...params, action, secret}),
    redirect: 'manual'
  });
  // ContentService переспрямовує на одноразовий URL. Секрет туди не передаємо.
  let result=response;
  if ([301,302,303].includes(response.status)) {
    const next = new URL(response.headers.get('location'));
    if (next.origin!=='https://script.googleusercontent.com') throw new Error('redirect');
    result=await fetch(next, {redirect:'error', signal:AbortSignal.timeout(15000)});
  }
  if (!result.ok) throw new Error('google');
  const data=await result.json();
  if (!data || data.error) throw new Error('apps-script');
  return data;
}
module.exports={google};
