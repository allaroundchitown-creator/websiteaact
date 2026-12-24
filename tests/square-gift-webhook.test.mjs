import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {createHandler,identifyGift} from '../netlify/functions/square-gift-webhook.mjs';

const url='https://allaroundchitown.com/api/square-gift-webhook';
const env={SQUARE_WEBHOOK_SIGNATURE_KEY:'test-key',SQUARE_ACCESS_TOKEN:'test-token',SQUARE_GIFT_2H_ITEM_NAME:'2-hour gift certificate',SQUARE_GIFT_4H_ITEM_NAME:'4-hour gift certificate',RESEND_API_KEY:'test-key',RESEND_FROM_EMAIL:'test@example.com'};
const payment={id:'P1',status:'COMPLETED',order_id:'O1',buyer_email_address:'buyer@example.com',amount_money:{amount:29900,currency:'USD'}};
const order={total_money:{amount:29900,currency:'USD'},line_items:[{name:'2-hour gift certificate',quantity:'1',base_price_money:{amount:29900,currency:'USD'}}]};
function request(p=payment,signed=true){
  const raw=JSON.stringify({type:'payment.updated',data:{object:{payment:p}}});
  return new Request(url,{method:'POST',body:raw,headers:{'x-square-hmacsha256-signature':signed?createHmac('sha256',env.SQUARE_WEBHOOK_SIGNATURE_KEY).update(url).update(raw).digest('base64'):'invalid'}});
}
function harness(p=payment,o=order){
  let record=null,emails=[],etag=0;
  const store={getWithMetadata:async()=>record?{data:structuredClone(record),etag:String(etag)}:null,setJSON:async(_k,value,opts)=>{if(opts.onlyIfNew&&record||opts.onlyIfMatch&&opts.onlyIfMatch!==String(etag))return {modified:false};record=structuredClone(value);etag++;return {modified:true,etag:String(etag)};}};
  const fetcher=async(url,opts)=>{if(url.includes('/v2/payments/'))return Response.json({payment:p});if(url.includes('/v2/orders/'))return Response.json({order:o});if(url==='https://api.resend.com/emails'){emails.push(JSON.parse(opts.body));return Response.json({id:'email1'});}throw Error('unexpected URL');};
  return {handler:createHandler({env,fetcher,storeFactory:()=>store}),emails,record:()=>record};
}
test('price alone does not qualify an unrelated order',()=>assert.equal(identifyGift(payment,{...order,line_items:[{...order.line_items[0],name:'ordinary rental'}]},env),null));
test('a refunded or incomplete payment is not a gift',()=>{assert.equal(identifyGift({...payment,status:'APPROVED'},order,env),null);assert.equal(identifyGift({...payment,refunded_money:{amount:100}},order,env),null);});
test('unsigned notification rejected',async()=>{const h=harness();assert.equal((await h.handler(request(payment,false))).status,403);assert.equal(h.emails.length,0);});
test('valid completed order sends once, persists a code, and ignores replay',async()=>{const h=harness();assert.equal((await h.handler(request())).status,200);const code=h.record().code;assert.match(code,/^AACT-[0-9A-F]{24}$/);assert.equal(h.record().deliveryStatus,'sent');assert.equal(h.emails[0].to[0],'buyer@example.com');assert.equal((await h.handler(request())).status,200);assert.equal(h.emails.length,1);assert.equal(h.record().code,code);});
test('missing buyer email only sends owner alert',async()=>{const p={...payment,buyer_email_address:undefined},h=harness(p);assert.equal((await h.handler(request(p))).status,200);assert.equal(h.emails[0].to[0],'booking@allaroundchitown.com');assert.equal(h.record().deliveryStatus,'manual_delivery_required');});
test('four-hour amount and matching item qualify',()=>{const p={...payment,amount_money:{amount:54900,currency:'USD'}},o={total_money:p.amount_money,line_items:[{name:'4-hour gift certificate',quantity:'1',base_price_money:p.amount_money}]};assert.deepEqual(identifyGift(p,o,env),{hours:4,cents:54900});});
