(() => {
  'use strict';
  if (document.getElementById('aact-chat-root')) return;
  const root = document.createElement('aside');
  root.id = 'aact-chat-root';
  root.setAttribute('aria-label', 'AACT booking assistant');
  root.innerHTML = `
    <section class="aact-panel" id="aact-chat-panel" aria-label="Chat with AACT Booths" hidden>
      <div class="aact-top"><div class="aact-avatar" aria-hidden="true">A</div><div class="aact-heading"><strong>AACT Booking Assistant</strong><small>Find your perfect event package</small></div><button class="aact-close" aria-label="Close chat" type="button">×</button></div>
      <div class="aact-messages" id="aact-chat-messages" role="log" aria-live="polite" aria-relevant="additions"></div>
      <div class="aact-step" id="aact-chat-step"></div>
    </section>
    <button class="aact-launch" id="aact-chat-launch" type="button" aria-expanded="false" aria-controls="aact-chat-panel"><span class="aact-dot" aria-hidden="true"></span><span>Chat &amp; reserve a date</span></button>`;
  document.body.append(root);
  const panel = root.querySelector('.aact-panel');
  const launch = root.querySelector('.aact-launch');
  const messages = root.querySelector('.aact-messages');
  const step = root.querySelector('.aact-step');
  const isWeddingPage = /wedding/i.test(location.pathname);
  const info = { date: '', eventType: isWeddingPage ? 'Wedding' : '', pkg: '', name: '', phone: '', startedAt: Date.now() };
  let phase = 'date';
  let busy = false;
  const endpoint = '/.netlify/functions/chat-reservation';
  const ownerPhone = '(224) 234-1473';
  const chicagoParts = new Intl.DateTimeFormat('en-US', {timeZone:'America/Chicago', year:'numeric', month:'2-digit', day:'2-digit'}).formatToParts(new Date());
  const today = ['year','month','day'].map(k=>chicagoParts.find(p=>p.type===k).value).join('-');
  function say(text, from = 'bot') {
    const msg = document.createElement('div');
    msg.className = 'aact-msg' + (from === 'user' ? ' user' : '');
    msg.textContent = text;
    messages.append(msg);
    messages.scrollTop = messages.scrollHeight;
  }
  function error(text) {
    let el = step.querySelector('.aact-error');
    if (!el) { el = document.createElement('p'); el.className = 'aact-error'; step.append(el); }
    el.textContent = text;
  }
  function clear() { step.replaceChildren(); }
  function small(text) { const el = document.createElement('p');el.className = 'aact-muted';el.textContent = text;step.append(el); }
  function prompt(text) { const p = document.createElement('p');p.className = 'aact-prompt';p.textContent=text;step.append(p); }
  function options(items) {
    const holder = document.createElement('div');holder.className='aact-choices';
    items.forEach(([title,value,primary]) => {
      const btn = document.createElement('button'); btn.type='button';btn.className='aact-choice'+(primary?' aact-primary':'');btn.textContent=title;
      btn.addEventListener('click',()=>respond(value,title));holder.append(btn);
    });
    step.append(holder);
  }
  function entry(type, placeholder, onSubmit, options = {}) {
    const form=document.createElement('form');form.className='aact-entry';
    const input=document.createElement('input');input.className='aact-input';input.type=type;input.placeholder=placeholder;input.required=true;input.autocomplete=options.autocomplete||'off';
    input.setAttribute('aria-label',options.label||placeholder);if(options.min)input.min=options.min;if(options.maxlength)input.maxLength=options.maxlength;if(options.inputMode)input.inputMode=options.inputMode;
    const send=document.createElement('button');send.type='submit';send.textContent='Next';
    form.append(input,send);form.addEventListener('submit',(e)=>{e.preventDefault();if(!busy&&input.reportValidity())onSubmit(input.value.trim());});
    step.append(form);input.focus();
  }
  function dateLabel(date) {
    const d = new Date(date + 'T12:00:00');
    return Number.isNaN(d.getTime()) ? date : d.toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'});
  }
  function phoneDigits(value) {
    const digits=value.replace(/\D/g,'').replace(/^1(?=\d{10}$)/,'');
    return /^[2-9]\d{2}[2-9]\d{6}$/.test(digits)&& !/^(\d)\1{9}$/.test(digits)&& !['1234567890','9876543210','5555555555'].includes(digits) ? digits : null;
  }
  async function checkDate(date) {
    try {
      const res=await fetch(endpoint+'?date='+encodeURIComponent(date),{headers:{Accept:'application/json'},cache:'no-store',signal:AbortSignal.timeout(9000)});
      if (!res.ok) return {ready:false};
      return await res.json();
    } catch (_) {return {ready:false};}
  }
  function render() {
    clear();
    if(phase==='date') {prompt('What date is your event?');entry('date','Choose your date',async value=>{
      if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<today){error('Choose today or a future date.');return;}
      busy=true;say(dateLabel(value),'user');info.date=value;clear();prompt('Checking that date…');
      const available=await checkDate(value);busy=false;
      if(available.available===false){say('That date already has a hold in our system. Could you try a different date, or text us to discuss options?');phase='date';return render();}
      if(available.reservationsEnabled===false) say('Thanks! I can send your details to our team. Automatic date holds are not yet enabled, so I won’t claim this date is reserved.');
      else if(available.reservationsEnabled) say('Great, there is no existing chatbot hold for that date! Availability is still subject to our event calendar.');
      else say('Thanks! I’ll collect your details, but I can’t verify availability live right now.');
      if(isWeddingPage){info.eventType='Wedding';phase='package';}else phase='event';render();
    },{min:today,label:'Event date'});return;}
    if(phase==='event'){prompt('What kind of event is it?');options([['Wedding','Wedding'],['Birthday / Sweet 16','Birthday'],['Quinceañera','Quinceañera'],['Corporate event','Corporate'],['Graduation / School','School'],['Other','Other']]);return;}
    if(phase==='package'){
      prompt('Which package are you interested in?');
      options(info.eventType==='Wedding'?[['2-hour wedding booth','Wedding – 2 hrs'],['4-hour wedding booth','Wedding – 4 hrs'],['Help me choose','Not sure yet']]:[['2 hours · Signature','Signature – 2 hrs'],['3 hours · Elite','Elite – 3 hrs'],['4 hours · Premiere','Premiere – 4 hrs'],['Help me choose','Not sure yet']]);
      small('Pricing and inclusions are confirmed by our team. You do not pay through this chat.');return;
    }
    if(phase==='name'){prompt('What name should I put on your request?');entry('text','First and last name',value=>{
      if(value.length<2||value.length>80){error('Please enter your name (2–80 characters).');return;}
      info.name=value;say(value,'user');phase='phone';say('Nice to meet you! What phone number should we use to contact you?');render();
    },{autocomplete:'name',maxlength:80,label:'Your full name'});return;}
    if(phase==='phone'){prompt('Your best phone number');entry('tel','(312) 555-0123',value=>{
      const number=phoneDigits(value);if(!number){error('Enter a valid 10-digit US phone number.');return;}
      info.phone=number;say(value,'user');phase='reserve';say(`Thanks, ${info.name.split(/\s+/)[0]}! Would you like to request a 24-hour hold for ${dateLabel(info.date)}? This is not a confirmed booking; the $100 deposit and our final availability confirmation are still required.`);render();
    },{autocomplete:'tel',maxlength:25,inputMode:'tel',label:'Phone number'});return;}
    if(phase==='reserve'){prompt('How should we proceed?');options([['Yes, request a 24-hour hold','hold',true],['Have the team contact me','inquiry']]);small('We may contact you by phone about this event. Read our privacy policy on the website.');return;}
    if(phase==='done'){prompt('Want to start a new request?');options([['Start over','restart',true]]);return;}
  }
  function respond(value, label) {
    if(busy)return;
    if(value==='restart')return restart();
    say(label,'user');
    if(phase==='event'){info.eventType=value;phase='package';say('Perfect. Let’s pick a package.');render();return;}
    if(phase==='package'){info.pkg=value;phase='name';say('Got it. Who am I speaking with?');render();return;}
    if(phase==='reserve'){submit(value==='hold');return;}
  }
  async function sendInquiry(requestedHold) {
    const fd = new FormData();
    fd.append('_subject',`AACT CHAT LEAD — ${requestedHold?'HOLD REQUEST':'PACKAGE INFO'} — ${info.date}`);
    fd.append('_template','table');fd.append('_captcha','false');
    fd.append('source','AACT website booking chat');fd.append('name',info.name);
    fd.append('phone',info.phone);fd.append('eventDate',info.date);
    fd.append('eventType',info.eventType);fd.append('package',info.pkg);
    fd.append('requestedHold',requestedHold?'Yes — not yet confirmed':'No');
    fd.append('landingPage',location.origin+location.pathname);
    fd.append('submittedAt',new Date().toISOString());
    const res=await fetch('https://formsubmit.co/ajax/allaroundchitown@gmail.com',{method:'POST',headers:{Accept:'application/json'},body:fd,signal:AbortSignal.timeout(12000)});
    if(!res.ok)throw Error('Email not accepted');
    const data=await res.json().catch(()=>null);
    if(data&&(data.success===false||data.success==='false'))throw Error('Delivery failed');
  }
  async function submit(requestedHold) {
    if(busy)return;busy=true;clear();prompt(requestedHold?'Submitting your hold request…':'Sending your details…');
    try {
      if(requestedHold){
        let res,body;
        try {
          res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({eventDate:info.date,eventType:info.eventType,package:info.pkg,name:info.name,phone:info.phone,startedAt:info.startedAt}),signal:AbortSignal.timeout(12000)});
          body=await res.json();
        } catch(_){body={error:'reservation_unavailable'};}
        if(res?.ok&&body?.status==='held'){
          say(`Your 24-hour date hold is recorded for ${dateLabel(info.date)}. We’ve sent the details to our team. We’ll contact you about your $100 deposit. Your event is not confirmed until availability and payment are finalized.`);
          phase='done';if(typeof window.fbq==='function')window.fbq('track','Lead');if(typeof window.gtag==='function')window.gtag('event','generate_lead',{source:'chat_hold'});
          return;
        }
        if(res?.status===409){say('Someone just placed a hold on that date. We have NOT reserved it for you. Text us to discuss availability or try another date.');phase='date';return;}
        if(body?.status==='held_notification_failed'){
          say(`A date hold may have been recorded, but we could not confirm the email notification. Please call or text ${ownerPhone} immediately so our team can check it.`);phase='done';return;
        }
        say('Automatic date holds are not available right now. I can still submit your request to our team, but this will NOT reserve the date.');
        try {await sendInquiry(true);say(`Your request was sent. Please expect a response from AACT Booths. No date hold has been placed.`);phase='done';}
        catch(_){say(`I couldn't confirm delivery. Please call or text ${ownerPhone} to ask about your date.`);phase='reserve';}
        return;
      }
      await sendInquiry(false);
      say(`Your details have been submitted to AACT Booths. We’ll contact you about ${dateLabel(info.date)} and your package. Your date is not yet reserved.`);phase='done';
      if(typeof window.fbq==='function')window.fbq('track','Lead');if(typeof window.gtag==='function')window.gtag('event','generate_lead',{source:'chat_inquiry'});
    } catch(_){say(`I couldn't confirm that your message was delivered. Please text ${ownerPhone}, and I’ll keep your answers here so you can retry.`);phase='reserve';}
    finally{busy=false;render();}
  }
  function restart(){Object.assign(info,{date:'',eventType:isWeddingPage?'Wedding':'',pkg:'',name:'',phone:'',startedAt:Date.now()});phase='date';messages.replaceChildren();say('Hi! I’m the AACT Booths booking assistant. I can help you choose a package and request a date hold.');render();}
  function toggle(open) {panel.hidden=!open;launch.setAttribute('aria-expanded',String(open));launch.querySelector('span:last-child').textContent=open?'Close chat':'Chat & reserve a date';if(open){if(!messages.childElementCount)restart();else step.querySelector('input,button')?.focus();}else launch.focus();}
  launch.addEventListener('click',()=>toggle(panel.hidden));
  root.querySelector('.aact-close').addEventListener('click',()=>toggle(false));
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden)toggle(false);});
})();
