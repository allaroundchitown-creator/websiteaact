import {getStore} from '@netlify/blobs';
import {createHmac,timingSafeEqual,randomBytes} from 'node:crypto';

export const config={path:'/api/square-gift-webhook'};
const url='https://allaroundchitown.com/api/square-gift-webhook';
const owner='booking@allaroundchitown.com';
const reply=(status,body)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const validEmail=v=>typeof v==='string'&&v.length<255&&/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(v);
export function signatureValid(raw,sig,key,notificationUrl=url){
  if(!sig||!key)return false;
  const expected=createHmac('sha256',key).update(notificationUrl).update(raw).digest();
  const actual=Buffer.from(sig,'base64');
  return actual.length===expected.length&&timingSafeEqual(actual,expected);
}
export function identifyGift(payment,order,env){
  const items=order?.line_items;
  if(!Array.isArray(items)||items.length!==1)return null;
  const item=items[0],money=payment.amount_money;
  if(item.quantity!=='1'||money?.currency!=='USD'||order.total_money?.currency!=='USD'||order.total_money.amount!==money.amount)return null;
  if((payment.refunded_money?.amount||0)!==0||payment.status!=='COMPLETED')return null;
  for(const [hours,cents] of [[2,29900],[4,54900]]){
    const catalog=env['SQUARE_GIFT_'+hours+'H_CATALOG_ID']?.trim(), name=env['SQUARE_GIFT_'+hours+'H_ITEM_NAME']?.trim();
    const matches=catalog?item.catalog_object_id===catalog:!!name&&item.name===name;
    if(matches&&money.amount===cents&&item.base_price_money?.amount===cents&&item.base_price_money?.currency==='USD')return {hours,cents};
  }
  return null;
}
async function square(path,env,fetcher){
  const base=env.SQUARE_ENVIRONMENT==='sandbox'?'https://connect.squareupsandbox.com':'https://connect.squareup.com';
  const r=await fetcher(base+'/v2/'+path,{headers:{Authorization:'Bearer '+env.SQUARE_ACCESS_TOKEN,'Square-Version':'2026-09-16'},signal:AbortSignal.timeout(6000)});
  if(!r.ok)throw Error('square_http_'+r.status);
  return r.json();
}
export function emailPayload(record,env){
  const booking='https://allaroundchitown.com/#book';
  const subject='Your AACT '+record.hours+'-hour 360 gift certificate';
  if(!record.email)return {from:env.RESEND_FROM_EMAIL,to:[owner],subject:'AACT gift purchase needs manual email delivery',text:'Verified gift purchase without a usable buyer email. Please locate the purchaser in Square and send the certificate manually.\nPayment ID: '+record.paymentId+'\nOrder ID: '+record.orderId+'\nGift code: '+record.code+'\nRental: '+record.hours+' hours'};
  const text='Thank you for purchasing an AACT Booths gift certificate!\n\nGift the 360 Experience\n'+record.hours+'-hour 360 video booth rental\nGift certificate code: '+record.code+'\n\nIncludes unlimited videos, an attendant, custom overlays, props, delivery and setup in our standard Chicagoland service area.\n\nTo redeem, request your event date at '+booking+' and provide your gift certificate code, or contact '+owner+'. Dates subject to availability. No expiration or inactivity fees. One rental; upgrades and extra travel quoted separately.\n\nForward this email to your gift recipient. Keep your certificate code private until you are ready to redeem.\nAACT Booths | All Around Chi-Town';
  const html='<div style="max-width:560px;margin:auto;font:16px/1.6 Arial,sans-serif;color:#281b23"><div style="background:#b51e68;color:white;padding:30px;text-align:center;border-radius:12px"><div style="letter-spacing:3px;font-size:12px">AACT BOOTHS • GIFT CERTIFICATE</div><h1 style="margin:14px 0">Gift the 360 Experience</h1><p style="font-size:22px;margin:0">'+record.hours+'-hour 360 photo booth rental</p><p style="font-size:18px;font-weight:bold">Code: '+record.code+'</p></div><p>Thank you for your purchase! Forward this certificate to your gift recipient.</p><p>Unlimited videos, attendant, custom overlays, props, delivery and setup included.</p><p><a href="'+booking+'" style="display:inline-block;background:#b51e68;color:white;padding:12px 20px;text-decoration:none;border-radius:6px">Request an event date</a></p><p>Provide your certificate code when booking, or contact <a href="mailto:'+owner+'">'+owner+'</a>.</p><p style="font-size:13px;color:#65545e">No expiration or inactivity fees. One rental in our standard Chicagoland service area. Dates subject to availability. Upgrades and extra travel quoted separately.</p><p>All Around Chi-Town</p></div>';
  return {from:env.RESEND_FROM_EMAIL,to:[record.email],bcc:[owner],reply_to:owner,subject,text,html};
}
export function createHandler({env=process.env,fetcher=fetch,storeFactory=()=>getStore({name:'aact-gift-certificates',consistency:'strong'}),now=()=>Date.now()}={}){
  return async request=>{
    if(request.method!=='POST')return reply(405,{ok:false});
    const configured=env.SQUARE_WEBHOOK_SIGNATURE_KEY&&env.SQUARE_ACCESS_TOKEN&&env.RESEND_API_KEY&&env.RESEND_FROM_EMAIL&&[2,4].every(h=>env['SQUARE_GIFT_'+h+'H_CATALOG_ID']?.trim()||env['SQUARE_GIFT_'+h+'H_ITEM_NAME']?.trim());
    if(!configured){const missing=['SQUARE_WEBHOOK_SIGNATURE_KEY','SQUARE_ACCESS_TOKEN','RESEND_API_KEY','RESEND_FROM_EMAIL'].filter(k=>!env[k]);for(const h of [2,4])if(!env['SQUARE_GIFT_'+h+'H_CATALOG_ID']?.trim()&&!env['SQUARE_GIFT_'+h+'H_ITEM_NAME']?.trim())missing.push('SQUARE_GIFT_'+h+'H_ITEM_NAME or CATALOG_ID');console.error('AACT gift webhook missing configuration: '+missing.join(', '));return reply(503,{ok:false,error:'not_configured'});}
    const raw=Buffer.from(await request.arrayBuffer());
    if(raw.length>262144)return reply(413,{ok:false});
    if(!signatureValid(raw,request.headers.get('x-square-hmacsha256-signature'),env.SQUARE_WEBHOOK_SIGNATURE_KEY,env.SQUARE_WEBHOOK_URL||url))return reply(403,{ok:false});
    let event;
    try{event=JSON.parse(raw.toString('utf8'));}catch{return reply(400,{ok:false});}
    if(!['payment.created','payment.updated'].includes(event.type))return reply(200,{ok:true,ignored:true});
    const notice=event.data?.object?.payment;
    if(!notice?.id||notice.status!=='COMPLETED')return reply(200,{ok:true,ignored:true});
    // A signed event with a different amount cannot qualify for either fixed-price gift.
    // This also acknowledges Square's sample $1 event without querying its synthetic payment ID.
    const notifiedMoney=notice.amount_money;
    if(notifiedMoney&&(notifiedMoney.currency!=='USD'||![29900,54900].includes(notifiedMoney.amount)))return reply(200,{ok:true,ignored:true});
    try{
      // Retrieve current state from Square; never fulfill based solely on a webhook's data.
      const {payment}=await square('payments/'+encodeURIComponent(notice.id),env,fetcher);
      if(!payment||payment.id!==notice.id||payment.status!=='COMPLETED'||!payment.order_id||(payment.refunded_money?.amount||0)>0)return reply(200,{ok:true,ignored:true});
      const {order}=await square('orders/'+encodeURIComponent(payment.order_id),env,fetcher);
      if(!order?.line_items?.length)return reply(503,{ok:false,error:'order_not_ready'});
      const gift=identifyGift(payment,order,env);
      if(!gift)return reply(200,{ok:true,ignored:true});
      const store=storeFactory(),key='payment/'+payment.id;
      let existing=await store.getWithMetadata(key,{type:'json',consistency:'strong'});
      if(!existing){
        const email=validEmail(payment.buyer_email_address)?payment.buyer_email_address.trim():null;
        const record={paymentId:payment.id,orderId:payment.order_id,hours:gift.hours,cents:gift.cents,email,code:'AACT-'+randomBytes(12).toString('hex').toUpperCase(),createdAt:now(),deliveryStatus:'pending',redemptionStatus:'unused'};
        // Persist the exact email payload so retries are identical.
        record.emailPayload=emailPayload(record,env);
        await store.setJSON(key,record,{onlyIfNew:true});
        existing=await store.getWithMetadata(key,{type:'json',consistency:'strong'});
      }
      if(!existing)throw Error('storage_unavailable');
      const record=existing.data;
      if(record.deliveryStatus!=='pending')return reply(200,{ok:true,duplicate:true});
      // Resend retains idempotency keys for 24 hours. Do not risk a late duplicate.
      if(now()-record.createdAt>23*60*60*1000){
        console.error('AACT gift email needs manual review: '+record.paymentId);
        return reply(200,{ok:true,manualReview:true});
      }
      const r=await fetcher('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'aact-gift/'+record.paymentId},body:JSON.stringify(record.emailPayload),signal:AbortSignal.timeout(6000)});
      if(!r.ok)throw Error('resend_http_'+r.status);
      const result=await r.json();
      if(!result.id)throw Error('resend_missing_id');
      await store.setJSON(key,{...record,deliveryStatus:record.email?'sent':'manual_delivery_required',emailId:result.id,sentAt:now()},{onlyIfMatch:existing.etag});
      return reply(200,{ok:true});
    }catch(e){console.error('AACT gift webhook: '+(e.message||'error').slice(0,150));return reply(503,{ok:false,error:'retry'});}
  };
}
export default createHandler();
