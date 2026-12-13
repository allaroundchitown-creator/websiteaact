import { getStore } from '@netlify/blobs';

const STORE = 'aact-chat-date-holds';
const HOLD_MS = 24 * 60 * 60 * 1000;
const OWNER_EMAIL = 'allaroundchitown@gmail.com';
const PACKAGES = new Set([
  'Signature – 2 hrs', 'Elite – 3 hrs', 'Premiere – 4 hrs',
  'Wedding – 2 hrs', 'Wedding – 4 hrs', 'Not sure yet'
]);
const EVENT_TYPES = new Set(['Wedding', 'Birthday', 'Quinceañera', 'Corporate', 'School', 'Other']);
const json = (obj, status = 200) => new Response(JSON.stringify(obj), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
});
const store = () => getStore({ name: STORE, consistency: 'strong' });
function todayChicago() {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  return ['year', 'month', 'day'].map(k => parts.find(p => p.type === k).value).join('-');
}
function validDate(raw) {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const time = new Date(raw + 'T12:00:00Z');
  if (Number.isNaN(time.getTime()) || time.toISOString().slice(0, 10) !== raw) return false;
  const today = todayChicago();
  const max = new Date(today + 'T12:00:00Z');
  max.setUTCFullYear(max.getUTCFullYear() + 3);
  return raw >= today && raw <= max.toISOString().slice(0, 10);
}
function blockedDates() {
  return new Set((process.env.AACT_BOOKED_DATES || '').split(',').map(s => s.trim()).filter(Boolean));
}
function phone(raw) {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(digits) && !/^(\d)\1{9}$/.test(digits)
    && !['1234567890','9876543210','5555555555'].includes(digits) ? digits : null;
}
const emailEnabled = () => Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL);
function publicAvailability(data) {
  return Boolean(data && data.status === 'held' && new Date(data.expiresAt).getTime() > Date.now());
}
async function getHold(s, date) { return s.getWithMetadata(`date/${date}`, { type:'json', consistency:'strong' }); }
async function sendOwnerEmail(details, reservationId) {
  const text = [
    'NEW AACT 24-HOUR CHAT DATE HOLD',
    `Date: ${details.eventDate}`,
    `Event type: ${details.eventType}`,
    `Package: ${details.package}`,
    `Customer: ${details.name}`,
    `Phone: ${details.phone}`,
    `Hold expires: ${details.expiresAt} (UTC)`,
    `Reservation reference: ${reservationId}`,
    '',
    'IMPORTANT: This is a provisional 24-hour hold, not a paid booking. Contact the lead, verify your existing event calendar, collect the $100 deposit and add any confirmed booking to AACT_BOOKED_DATES to prevent future holds.'
  ].join('\n');
  const res = await fetch('https://api.resend.com/emails', {
    method:'POST',
    headers:{'Authorization':`Bearer ${process.env.RESEND_API_KEY}`,'Content-Type':'application/json','Idempotency-Key':reservationId},
    body:JSON.stringify({from:process.env.RESEND_FROM_EMAIL,to:[OWNER_EMAIL],subject:`AACT 24-HOUR HOLD: ${details.eventDate} — ${details.name}`,text}),
    signal:AbortSignal.timeout(8000)
  });
  if (!res.ok) throw Error(`Email provider rejected notification (${res.status})`);
}
export default async function handler(request) {
  if (request.method !== 'GET' && request.method !== 'POST') return json({error:'method_not_allowed'},405);
  const enabled = emailEnabled();
  if (request.method === 'GET') {
    const eventDate = new URL(request.url).searchParams.get('date');
    if (!validDate(eventDate)) return json({error:'invalid_date'},400);
    if (blockedDates().has(eventDate)) return json({available:false,reservationsEnabled:enabled});
    if (!enabled) return json({available:null,reservationsEnabled:false});
    try {
      const existing = await getHold(store(),eventDate);
      return json({available: !publicAvailability(existing?.data), reservationsEnabled:true});
    } catch (e) {
      console.error('Chat date lookup failed:',e);
      return json({available:null,reservationsEnabled:false},503);
    }
  }
  if (!enabled) return json({error:'reservation_unavailable',reservationsEnabled:false},503);
  let raw;
  try {
    const input = await request.text();
    if (input.length > 8192) return json({error:'payload_too_large'},413);
    raw = JSON.parse(input);
  } catch (_) { return json({error:'invalid_json'},400); }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return json({error:'invalid_payload'},400);
  const eventDate = raw.eventDate;
  const eventType = raw.eventType;
  const pkg = raw.package;
  const name = typeof raw.name === 'string' ? raw.name.trim().replace(/\s+/g,' ') : '';
  const number = phone(raw.phone);
  if (!validDate(eventDate) || !EVENT_TYPES.has(eventType) || !PACKAGES.has(pkg) || name.length < 2 || name.length > 80 || !number)
    return json({error:'invalid_details'},400);
  if (blockedDates().has(eventDate)) return json({error:'date_unavailable'},409);
  if (raw.website) return json({error:'invalid_request'},400);
  const now = Date.now();
  // A basic bot-speed check. Do not use this as the only abuse defense.
  if (!Number.isFinite(Number(raw.startedAt)) || now - Number(raw.startedAt) < 2500 || Number(raw.startedAt) > now)
    return json({error:'please_retry'},429);
  const expiresAt = new Date(now + HOLD_MS).toISOString();
  const reservationId = crypto.randomUUID();
  const item = { status:'held', eventDate,eventType,package:pkg,name,phone:number,
    createdAt:new Date(now).toISOString(),expiresAt,reservationId,emailStatus:'pending' };
  const s = store();
  const key = `date/${eventDate}`;
  try {
    const existing = await getHold(s,eventDate);
    if (publicAvailability(existing?.data)) return json({error:'date_unavailable'},409);
    const result = await s.setJSON(key,item,existing ? {onlyIfMatch:existing.etag} : {onlyIfNew:true});
    if (!result.modified) return json({error:'date_unavailable'},409);
    try {
      await sendOwnerEmail(item,reservationId);
    } catch (e) {
      console.error('Chat hold owner notification failed:',e);
      // Never tell the visitor that the owner received an email if the provider rejected it.
      // Keep the hold in storage so a second client cannot double-book the date.
      return json({status:'held_notification_failed',expiresAt},202);
    }
    return json({status:'held',expiresAt,reservationId});
  } catch (e) {
    console.error('Chat reservation failed:',e);
    return json({error:'reservation_unavailable'},503);
  }
}
