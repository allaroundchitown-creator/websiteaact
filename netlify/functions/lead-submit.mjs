import { getStore } from '@netlify/blobs';
import { randomUUID } from 'node:crypto';
export const config={path:'/api/lead-submit',rateLimit:{windowLimit:15,windowSize:60,aggregateBy:['ip','domain']}};
const response=(obj,status=200)=>Response.json(obj,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const permitted=new Set('name firstName lastName email phone date eventDate eventType type guests guestCount package venue notes eventAddress business websiteOrSocial offer source leadType landingPage requestedHold utm_source utm_medium utm_campaign utm_content utm_term gclid gbraid wbraid fbclid ttclid theme colors eventLocation message city zip company companyName eventName eventTime duration location referral details specialRequests'.split(' '));
export async function notifyLead(lead, fetcher=fetch, env=process.env){
  const fields=lead.fields||{}, id=lead.id;
  const subject=lead.emailSubject||'AACT website inquiry';
  const errors=[];
  if(env.RESEND_API_KEY&&env.RESEND_FROM_EMAIL){
    try{
      const r=await fetcher('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':id},body:JSON.stringify({from:env.RESEND_FROM_EMAIL,to:['booking@allaroundchitown.com'],subject,text:Object.entries(fields).map(([k,v])=>k+': '+v).join('\n')+'\nLead ID: '+id}),signal:AbortSignal.timeout(4500)});
      if(r.ok)return {emailStatus:'sent',emailProvider:'resend',emailError:null};
      errors.push('resend_http_'+r.status);
    }catch{errors.push('resend_network_error');}
  }else errors.push('resend_not_configured');
  try{
    const copy=new URLSearchParams();
    for(const [k,v] of Object.entries(fields))copy.set(k,String(v));
    copy.set('_subject',subject);copy.set('_template','table');copy.set('_captcha','false');copy.set('leadId',id);
    const r=await fetcher('https://formsubmit.co/ajax/booking@allaroundchitown.com',{method:'POST',headers:{Accept:'application/json','Content-Type':'application/x-www-form-urlencoded','Origin':'https://allaroundchitown.com','Referer':'https://allaroundchitown.com/'},body:copy,signal:AbortSignal.timeout(4500)});
    const j=await r.json().catch(()=>null);
    if(r.ok&&(j?.success===true||j?.success==='true'))return {emailStatus:'sent',emailProvider:'formsubmit',emailError:null};
    errors.push('formsubmit_http_'+r.status+(r.ok?'_not_confirmed':''));
  }catch{errors.push('formsubmit_network_error');}
  console.warn('AACT lead notification failed: '+errors.join(','));
  return {emailStatus:'failed',emailProvider:null,emailError:errors.join(', ')};
}

export default async function handler(request){
  if(request.method!=='POST')return response({success:false,error:'method_not_allowed'},405);
  const origin=request.headers.get('origin');
  if(origin&&origin!==new URL(request.url).origin&&origin!=='https://allaroundchitown.com'&&origin!=='https://www.allaroundchitown.com')return response({success:false,error:'invalid_origin'},403);
  if(Number(request.headers.get('content-length')||0)>32768)return response({success:false,error:'too_large'},413);
  let data;
  try{
    const bytes=await request.arrayBuffer();
    if(bytes.byteLength>32768)return response({success:false,error:'too_large'},413);
    data=await new Response(bytes,{headers:{'Content-Type':request.headers.get('content-type')||''}}).formData();
  }catch{return response({success:false,error:'invalid_form'},400);}
  if(['_honey','website','companySite'].some(k=>String(data.get(k)||'').trim()))return response({success:false,error:'invalid_form'},400);
  const fields={};
  for(const [key,value] of data)if(permitted.has(key)&&typeof value==='string')fields[key]=value.trim().slice(0,key==='notes'||key==='message'||key==='details'?2000:500);
  if(!fields.name&&!fields.firstName&&!fields.business)return response({success:false,error:'name_required'},400);
  if(!fields.email&&!fields.phone)return response({success:false,error:'contact_required'},400);
  if(fields.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email))return response({success:false,error:'invalid_email'},400);
  if(fields.phone&&fields.phone.replace(/\D/g,'').length<10)return response({success:false,error:'invalid_phone'},400);
  const referer=request.headers.get('referer');
  if(referer){try{const u=new URL(referer);fields.landingPage=fields.landingPage||u.origin+u.pathname;for(const k of permitted)if(/^(utm_|gclid$|gbraid$|wbraid$|fbclid$|ttclid$)/.test(k)&&!fields[k]&&u.searchParams.has(k))fields[k]=u.searchParams.get(k).slice(0,500);}catch{}}
  const id=randomUUID(),submittedAt=new Date().toISOString(),key='lead/'+submittedAt+'/'+id;
  const emailSubject=String(data.get('_subject')||'AACT website inquiry').replace(/[\r\n]/g,' ').slice(0,180);
  const lead={id,submittedAt,status:'New',emailStatus:'pending',emailSubject,fields};
  const store=getStore({name:'aact-leads',consistency:'strong'});
  try{await store.setJSON(key,lead,{onlyIfNew:true});}catch{console.error('AACT lead persistence failed');return response({success:false,error:'storage_unavailable'},503);}
  const result=await notifyLead(lead);
  const {emailStatus}=result;
  try{const current=await store.getWithMetadata(key,{type:'json',consistency:'strong'});if(current)await store.setJSON(key,{...current.data,...result,emailAttemptAt:new Date().toISOString()},{onlyIfMatch:current.etag});}catch{console.warn('AACT lead notification status update failed');}
  if((request.headers.get('accept')||'').includes('text/html'))return Response.redirect(new URL('/thank-you',request.url),303);
  return response({success:true,id,emailStatus});
}
