import { getStore } from '@netlify/blobs';
import { randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
export const config={path:'/api/gift-card',rateLimit:{windowLimit:100,windowSize:60,aggregateBy:['ip','domain']}};
const SITE='https://allaroundchitown.com';
const PRICE=29900;
const reply=(obj,status=200)=>Response.json(obj,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const emailOK=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)&&v.length<=254;
const enabled=()=>process.env.GIFT_CARDS_ENABLED==='true'&&!!process.env.STRIPE_SECRET_KEY&&!!process.env.STRIPE_GIFT_WEBHOOK_SECRET&&!!process.env.RESEND_API_KEY&&!!process.env.RESEND_FROM_EMAIL;
const clean=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
async function stripe(path,params){
 const r=await fetch('https://api.stripe.com/v1/'+path,{method:params?'POST':'GET',headers:{Authorization:'Bearer '+process.env.STRIPE_SECRET_KEY,...(params?{'Content-Type':'application/x-www-form-urlencoded'}:{})},...(params?{body:params}:{}),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw new Error('stripe_request_failed_'+r.status);
 return r.json();
}
function verified(raw,header){
 const parts=header.split(',').map(v=>v.trim().split('='));
 const timestamp=parts.find(v=>v[0]==='t')?.[1];
 if(!timestamp||!/^\d+$/.test(timestamp)||Math.abs(Date.now()/1000-Number(timestamp))>300)return false;
 const mac=createHmac('sha256',process.env.STRIPE_GIFT_WEBHOOK_SECRET).update(timestamp+'.'+raw).digest();
 return parts.filter(v=>v[0]==='v1'&&/^[a-f0-9]{64}$/i.test(v[1]||'')).some(v=>timingSafeEqual(mac,Buffer.from(v[1],'hex')));
}
async function sendGift(record){
 const text=['Gift the 360 Experience — AACT Booths','Two-hour 360 photo booth rental','Gift certificate code: '+record.code,'To: '+record.recipientName,'From: '+record.buyerName,record.message||'','Includes unlimited 360 videos, custom event overlay, instant sharing, professional attendant, setup and breakdown.','To request a date, visit '+SITE+'/#book or email booking@allaroundchitown.com and provide your certificate code. Event dates are subject to availability and must be confirmed. Valid for one standard two-hour rental in the Chicagoland service area. No expiration or inactivity fees.','Keep your code private.'].filter(Boolean).join('\n\n');
 const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+process.env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'gift-'+record.sessionId},body:JSON.stringify({from:process.env.RESEND_FROM_EMAIL,to:[record.deliveryEmail],bcc:['booking@allaroundchitown.com'],subject:'Your AACT Booths 360 Experience Gift Certificate',text}),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw new Error('gift_email_failed_'+r.status);
}
async function fulfill(session){
 if(session.metadata?.aact_gift!=='360-2h-v1'||session.payment_status!=='paid'||session.amount_total!==PRICE||session.currency!=='usd')return;
 const m=session.metadata;
 if(!/^AACT-[A-F0-9]{24}$/.test(m.gift_code||'')||!emailOK(m.delivery_email||''))throw new Error('invalid_gift_metadata');
 const store=getStore({name:'aact-gift-certificates',consistency:'strong'});
 const key='gift/'+m.gift_code;
 const record={code:m.gift_code,sessionId:session.id,paymentIntent:session.payment_intent,amount:PRICE,currency:'usd',buyerName:m.buyer_name,recipientName:m.recipient_name,buyerEmail:m.buyer_email,deliveryEmail:m.delivery_email,message:m.gift_message||'',status:'unused',emailStatus:'pending',createdAt:new Date().toISOString(),livemode:session.livemode};
 await store.setJSON(key,record,{onlyIfNew:true});
 const existing=await store.getWithMetadata(key,{type:'json',consistency:'strong'});
 if(!existing||existing.data.sessionId!==session.id)throw new Error('gift_storage_conflict');
 if(existing.data.emailStatus==='sent')return;
 await sendGift(existing.data);
 await store.setJSON(key,{...existing.data,emailStatus:'sent',emailedAt:new Date().toISOString()},{onlyIfMatch:existing.etag});
}
export default async function handler(request){
 if(request.method==='GET')return reply({available:enabled()});
 if(request.method!=='POST')return reply({error:'Method not allowed'},405);
 const signature=request.headers.get('stripe-signature');
 if(signature){
  if(!process.env.STRIPE_GIFT_WEBHOOK_SECRET||!process.env.STRIPE_SECRET_KEY)return reply({error:'Not configured'},503);
  const raw=await request.text();
  if(!verified(raw,signature))return reply({error:'Invalid signature'},400);
  try{
   const event=JSON.parse(raw);
   if(!['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type))return reply({received:true});
   const id=event.data?.object?.id;
   if(!/^cs_(test|live)_[A-Za-z0-9]+$/.test(id||''))return reply({error:'Invalid session'},400);
   if(event.data.object.metadata?.aact_gift!=='360-2h-v1')return reply({received:true});
   const session=await stripe('checkout/sessions/'+encodeURIComponent(id));
   await fulfill(session);
   return reply({received:true});
  }catch(e){console.error('AACT gift webhook failed',e.message);return reply({error:'Fulfillment retry required'},500);}
 }
 if(!enabled())return reply({error:'Online gift purchases are not available yet. Please contact us.'},503);
 const origin=request.headers.get('origin');
 if(origin!==SITE&&origin!==new URL(request.url).origin)return reply({error:'Invalid origin'},403);
 let data;try{const raw=await request.text();if(raw.length>12000)return reply({error:'Request too large'},413);data=JSON.parse(raw);}catch{return reply({error:'Invalid request'},400);}
 if(!data||typeof data!=='object')return reply({error:'Invalid request'},400);
 const buyer=clean(data.buyerName,100),recipient=clean(data.recipientName,100),buyerEmail=clean(data.buyerEmail,254),delivery=data.delivery==='buyer'?buyerEmail:clean(data.recipientEmail,254),message=clean(data.message,400);
 if(!buyer||!recipient||!emailOK(buyerEmail)||!emailOK(delivery)||data.acceptTerms!==true)return reply({error:'Complete all required fields and accept the booking terms.'},400);
 const code='AACT-'+randomBytes(12).toString('hex').toUpperCase();
 const p=new URLSearchParams({mode:'payment',customer_email:buyerEmail,success_url:SITE+'/gift-cards/?paid=1',cancel_url:SITE+'/gift-cards/?cancelled=1','payment_method_types[0]':'card','line_items[0][quantity]':'1','line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':String(PRICE),'line_items[0][price_data][product_data][name]':'AACT Booths – 2-Hour 360 Experience Gift Certificate','metadata[aact_gift]':'360-2h-v1','metadata[gift_code]':code,'metadata[buyer_name]':buyer,'metadata[recipient_name]':recipient,'metadata[buyer_email]':buyerEmail,'metadata[delivery_email]':delivery,'metadata[gift_message]':message,'payment_intent_data[metadata][gift_code]':code,'payment_intent_data[metadata][aact_gift]':'360-2h-v1'});
 try{const s=await stripe('checkout/sessions',p);return reply({url:s.url});}catch(e){console.error('AACT gift checkout failed',e.message);return reply({error:'Checkout is temporarily unavailable. Please try again or contact us.'},502);}
}
