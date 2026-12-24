import {createHash,timingSafeEqual,randomUUID} from 'node:crypto';
import {emailPayload} from './square-gift-webhook.mjs';
export const config={path:'/api/gift-certificate-test',rateLimit:{windowLimit:5,windowSize:60,aggregateBy:['ip','domain']}};
const owner='booking@allaroundchitown.com';
const hash=s=>createHash('sha256').update(s).digest();
const json=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Vary':'Authorization'}});
export function createTestHandler({env=process.env,fetcher=fetch}={}){
  return async function handler(request){
    if(request.method!=='POST')return json({error:'method_not_allowed'},405);
    const password=env.AACT_ADMIN_PASSWORD||'';
    if(password.length<8)return json({error:'setup_required'},503);
    const auth=request.headers.get('authorization')||'';
    if(!auth.startsWith('Bearer ')||!timingSafeEqual(hash(auth.slice(7)),hash(password)))return json({error:'unauthorized'},401);
    const origin=request.headers.get('origin');
    if(origin&&origin!==new URL(request.url).origin&&origin!=='https://allaroundchitown.com')return json({error:'invalid_origin'},403);
    if(!env.RESEND_API_KEY||!env.RESEND_FROM_EMAIL)return json({error:'resend_not_configured'},503);
    let body;
    try{const raw=await request.text();if(raw.length>512)return json({error:'invalid_payload'},400);body=JSON.parse(raw);}catch{return json({error:'invalid_payload'},400);}
    if(![2,4].includes(body?.hours))return json({error:'invalid_duration'},400);
    const hours=body.hours;
    const record={email:owner,hours,code:'TEST-NOT-REDEEMABLE'};
    const payload=emailPayload(record,env);
    payload.subject='[TEST - NOT REDEEMABLE] '+payload.subject;
    payload.text='TEST ONLY — No payment was made. This is not a valid gift certificate.\n\n'+payload.text;
    payload.html='<div style="background:#fff3cd;color:#713f12;padding:16px;text-align:center;font:bold 16px Arial">TEST ONLY — NOT REDEEMABLE<br>No payment was made.</div>'+payload.html;
    delete payload.bcc;
    try{
      const response=await fetcher('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'aact-gift-test/'+randomUUID()},body:JSON.stringify(payload),signal:AbortSignal.timeout(8000)});
      if(!response.ok){console.warn('AACT test certificate Resend HTTP '+response.status);return json({error:'resend_http_'+response.status},502);}
      const result=await response.json();
      if(!result.id)return json({error:'resend_missing_id'},502);
      return json({success:true,recipient:owner,emailId:result.id,hours});
    }catch{console.warn('AACT test certificate email request failed');return json({error:'email_unavailable'},503);}
  };
}
export default createTestHandler();
