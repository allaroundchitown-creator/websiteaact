import { getStore } from '@netlify/blobs';
import { createHash,timingSafeEqual } from 'node:crypto';
import { notifyLead } from './lead-submit.mjs';
export const config={path:'/api/lead-inbox',rateLimit:{windowLimit:20,windowSize:60,aggregateBy:['ip','domain']}};
const json=(obj,status=200)=>Response.json(obj,{status,headers:{'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Vary':'Authorization'}});
const hash=s=>createHash('sha256').update(s).digest();
const validKey=k=>typeof k==='string'&&/^lead\/\d{4}-\d{2}-\d{2}T[\d:.]+Z\/[a-f0-9-]{36}$/.test(k);
const statuses=new Set(['New','Contacted','Quoted','Booked','Lost']);
export default async function handler(request){
  const password=process.env.AACT_ADMIN_PASSWORD||'';
  if(password.length<8)return json({error:'setup_required'},503);
  const auth=request.headers.get('authorization')||'';
  if(!auth.startsWith('Bearer ')||!timingSafeEqual(hash(auth.slice(7)),hash(password)))return json({error:'unauthorized'},401);
  const store=getStore({name:'aact-leads',consistency:'strong'});
  try{
    if(request.method==='GET'){
      const offset=Math.max(0,Math.min(100000,Math.floor(Number(new URL(request.url).searchParams.get('offset'))||0)));
      const keys=[];
      for await(const page of store.list({prefix:'lead/',paginate:true}))for(const item of page.blobs)if(validKey(item.key))keys.push(item.key);
      keys.sort((a,b)=>b.localeCompare(a));
      const leads=[];
      for(let i=offset;i<Math.min(offset+100,keys.length);i+=20){
        const batch=await Promise.all(keys.slice(i,Math.min(i+20,offset+100)).map(async key=>{const data=await store.get(key,{type:'json',consistency:'strong'});return data?{...data,key}:null;}));
        leads.push(...batch.filter(Boolean));
      }
      let holds=[];
      if(offset===0){
        const hs=getStore({name:'aact-chat-date-holds',consistency:'strong'}), hk=[];
        for await(const page of hs.list({prefix:'date/',paginate:true}))for(const item of page.blobs)hk.push(item.key);
        for(let i=0;i<hk.length;i+=20){
          const batch=await Promise.all(hk.slice(i,i+20).map(k=>hs.get(k,{type:'json',consistency:'strong'})));
          holds.push(...batch.filter(Boolean).map(h=>({id:h.reservationId,submittedAt:h.createdAt,status:'Date hold',emailStatus:h.emailStatus||'unknown',fields:{name:h.name,phone:h.phone,eventDate:h.eventDate,eventType:h.eventType,package:h.package,source:'Website chat date hold',expiresAt:h.expiresAt}})));
        }
      }
      return json({leads,holds,total:keys.length,nextOffset:offset+100<keys.length?offset+100:null});
    }
    if(request.method==='POST'){
      const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)return json({error:'invalid_origin'},403);
      const raw=await request.text();if(raw.length>1024)return json({error:'invalid_payload'},400);
      let body;try{body=JSON.parse(raw);}catch{return json({error:'invalid_payload'},400);}
      if(!validKey(body?.key))return json({error:'invalid_payload'},400);
      const current=await store.getWithMetadata(body.key,{type:'json',consistency:'strong'});
      if(!current?.data)return json({error:'not_found'},404);
      if(current.data.emailStatus==='sent')return json({success:true,emailStatus:'sent'});
      if(current.data.emailStatus==='sending'&&Date.now()-Date.parse(current.data.emailAttemptAt)<120000)return json({error:'retry_in_progress'},409);
      const claim=await store.setJSON(body.key,{...current.data,emailStatus:'sending',emailAttemptAt:new Date().toISOString()},{onlyIfMatch:current.etag});
      if(!claim.modified)return json({error:'conflict'},409);
      const result=await notifyLead(current.data);
      const latest=await store.getWithMetadata(body.key,{type:'json',consistency:'strong'});
      if(latest?.data)await store.setJSON(body.key,{...latest.data,...result,emailAttemptAt:new Date().toISOString()},{onlyIfMatch:latest.etag});
      return json({success:true,...result});
    }
    if(request.method==='PATCH'){
      const origin=request.headers.get('origin');if(origin&&origin!==new URL(request.url).origin)return json({error:'invalid_origin'},403);
      const text=await request.text();if(text.length>1024)return json({error:'invalid_payload'},400);
      let body;try{body=JSON.parse(text);}catch{return json({error:'invalid_payload'},400);}
      if(!validKey(body?.key)||!statuses.has(body?.status))return json({error:'invalid_payload'},400);
      const current=await store.getWithMetadata(body.key,{type:'json',consistency:'strong'});
      if(!current?.data)return json({error:'not_found'},404);
      const updated=await store.setJSON(body.key,{...current.data,status:body.status},{onlyIfMatch:current.etag});
      return updated.modified?json({success:true}):json({error:'conflict'},409);
    }
    return json({error:'method_not_allowed'},405);
  }catch{console.error('AACT lead inbox request failed');return json({error:'storage_unavailable'},503);}
}
