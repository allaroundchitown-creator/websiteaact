(()=>{'use strict';
const selector='form#bookForm,form#availability-form,form#design-form,form#quote-form,form#raffleForm,form#growth-form,form.lead-form';
const names={name:'your name',firstName:'your first name',lastName:'your last name',email:'your email address',phone:'your phone number',date:'your event date',eventDate:'your event date',type:'an event type',eventType:'an event type',guests:'the guest count',guestCount:'the guest count',venue:'your venue or city',eventAddress:'your event address',business:'your business name',company:'your company name',package:'a package'};
const requiredMessages={date:'Choose your event date.',eventDate:'Choose your event date.',type:'Select your event type.',eventType:'Select your event type.',guestCount:'Enter your estimated guest count.',guests:'Enter your estimated guest count.',package:'Select a package or choose “Not sure yet”.'};
const today=()=>{const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-');};
const phoneDigits=value=>value.replace(/\D/g,'').replace(/^1(?=\d{10}$)/,'');
const validPhone=value=>{const digits=phoneDigits(value);return /^[2-9]\d{2}[2-9]\d{6}$/.test(digits)&&!/^(\d)\1{9}$/.test(digits)&&!['1234567890','9876543210','5555555555','1231231234'].includes(digits)&&/^[+\d\s().-]+$/.test(value);};
const controls=form=>[...form.elements].filter(el=>el.matches('input,select,textarea')&&!el.disabled&&el.type!=='hidden'&&!['button','submit','reset','file'].includes(el.type)&&el.name&&!['_honey','website','companySite'].includes(el.name)&&!el.closest('[aria-hidden="true"]'));
let serial=0;
const states=new WeakMap();
function required(el){return el.required||(el.form.id==='bookForm'&&['name','phone','email','date','type'].includes(el.name));}
function message(el){
  const value=el.value.trim(),v=el.validity;
  if(v.badInput)return el.type==='number'?'Enter a whole number.':el.type==='date'?'Enter a valid event date.':'Enter a valid value.';
  if(!value){return required(el)?(requiredMessages[el.name]||'Enter '+(names[el.name]||'this required information')+'.'):'';}
  if(el.type==='email'||el.name==='email'){if(v.typeMismatch||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))return 'Enter a valid email address, such as name@example.com.';}
  if(el.type==='tel'||el.name==='phone'){if(!validPhone(value))return 'Enter a valid 10-digit US phone number, including the area code (e.g. 312-555-0123).';}
  if(el.type==='date'){const min=el.min&&el.min>today()?el.min:today();if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return 'Choose a valid event date.';if(value<min)return 'Choose today or a future event date'+(min>today()?' (on or after '+min+')':'')+'.';if(el.max&&value>el.max)return 'Choose a date on or before '+el.max+'.';}
  if(el.type==='number'){const n=Number(value);if(!Number.isFinite(n)||!Number.isInteger(n))return 'Enter a whole number without decimals.';if((el.name==='guests'||el.name==='guestCount')&&n<1)return 'Enter at least 1 guest.';if(el.min!==''&&n<Number(el.min))return 'Enter a number of '+el.min+' or more.';if(el.max!==''&&n>Number(el.max))return 'Enter no more than '+el.max+' guests.';}
  if(el.maxLength>0&&value.length>el.maxLength)return 'Use '+el.maxLength+' characters or fewer.';
  if(el.minLength>0&&value.length<el.minLength)return 'Enter at least '+el.minLength+' characters.';
  if(v.patternMismatch)return 'Enter '+(names[el.name]||'this value')+' in the requested format.';
  return '';
}
function fieldState(el){let state=states.get(el);if(!state){const note=document.createElement('span');note.id='aact-field-error-'+(++serial);note.className='aact-field-error';note.hidden=true;el.insertAdjacentElement('afterend',note);state={note,described:el.getAttribute('aria-describedby')||'',originalBorder:el.style.borderColor};states.set(el,state);}return state;}
function show(el,error){const state=fieldState(el);state.note.textContent=error;state.note.hidden=!error;el.classList.toggle('aact-field-invalid',!!error);if(error){el.setAttribute('aria-invalid','true');el.setAttribute('aria-describedby',[state.described,state.note.id].filter(Boolean).join(' '));}else{el.removeAttribute('aria-invalid');if(state.described)el.setAttribute('aria-describedby',state.described);else el.removeAttribute('aria-describedby');el.style.borderColor=state.originalBorder;}}
function validate(el){el.setCustomValidity('');const error=message(el);show(el,error);return !error;}
function refresh(form){const fields=controls(form),bad=fields.filter(el=>!validate(el));const summary=form.querySelector('.aact-form-errors');if(summary){summary.hidden=!bad.length;summary.textContent=bad.length?'Please fix '+bad.length+' '+(bad.length===1?'field':'fields')+' highlighted below or above before submitting.':'';}return bad;}
function init(form){
  form.noValidate=true;
  const fields=controls(form);
  for(const el of fields){if(required(el))el.required=true;if(el.type==='date'&&(!el.min||el.min<today()))el.min=today();fieldState(el);}
  const summary=document.createElement('p');summary.className='aact-form-errors';summary.setAttribute('role','alert');summary.hidden=true;const submit=form.querySelector('button[type="submit"],input[type="submit"],button:not([type])');if(submit)submit.before(summary);else form.append(summary);
  let attempted=false;
  form.addEventListener('submit',event=>{attempted=true;const bad=refresh(form);if(bad.length){event.preventDefault();event.stopImmediatePropagation();bad[0].focus({preventScroll:true});bad[0].scrollIntoView({block:'center',behavior:'auto'});return;}for(const el of fields){if(el.name==='phone'&&el.value.trim()&&(/^1(?=\d{10}$)/.test(el.value.replace(/\D/g,''))))el.value=phoneDigits(el.value);}},true);
  for(const el of fields){const update=()=>{if(attempted){refresh(form);}else if(!fieldState(el).note.hidden){validate(el);}};el.addEventListener('input',update);el.addEventListener('change',update);el.addEventListener('blur',()=>{if(el.value.trim()||attempted)validate(el);});}
  form.addEventListener('reset',()=>{attempted=false;queueMicrotask(()=>{for(const el of fields){el.setCustomValidity('');show(el,'');}summary.hidden=true;summary.textContent='';});});
}
document.querySelectorAll(selector).forEach(init);
})();