/* Instagram ad landing page (/instagram).
   Leads go to formsubmit.co -> allaroundchitown@gmail.com, same as /check-my-date.

   META PIXEL: paste your Meta pixel ID below to fire PageView + Lead on this page.
   Leave it as '' and no pixel code loads at all.                                  */
const META_PIXEL_ID = '';

(() => {
  'use strict';
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const form = document.querySelector('#lead-form');
  const dateBar = document.querySelector('#mobile-date-bar');
  const section = document.querySelector('#availability');
  const endpoint = 'https://formsubmit.co/ajax/allaroundchitown@gmail.com';
  const PHONE = '(224) 234-1473';

  /* ---------- attribution (Meta click id, UTMs, Google click ids) ---------- */
  const attributionKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'igshid', 'ttclid', 'gclid', 'gbraid', 'wbraid'];
  const attribution = {};
  const search = new URLSearchParams(location.search);
  attributionKeys.forEach(key => { const value = search.get(key); if (value) attribution[key] = value.slice(0, 500); });

  /* ---------- tracking ---------- */
  function track(name, values = {}) { if (typeof window.gtag === 'function') window.gtag('event', name, { landing_page: 'instagram', ...values }); }
  if (META_PIXEL_ID) {
    (function (f, b, e, v, n, t, s) {
      if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments); };
      if (!f._fbq) f._fbq = n; n.push = n; n.loaded = true; n.version = '2.0'; n.queue = [];
      t = b.createElement(e); t.async = true; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
    })(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    window.fbq('init', META_PIXEL_ID);
    window.fbq('track', 'PageView');
  }
  function pixel(event, values) { if (META_PIXEL_ID && typeof window.fbq === 'function') window.fbq('track', event, values); }

  /* ---------- date + phone validation ---------- */
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const today = ['year', 'month', 'day'].map(key => parts.find(part => part.type === key).value).join('-');
  const eventTypes = new Set(['Wedding', 'Quinceañera', 'Birthday', 'Sweet 16', 'Graduation', 'Corporate Event', 'School Event', 'Other']);
  function validPhone(raw) {
    const digits = raw.replace(/\D/g, '').replace(/^1(?=\d{10}$)/, '');
    return /^[2-9]\d{2}[2-9]\d{6}$/.test(digits) && !/^(\d)\1{9}$/.test(digits) && !['1234567890', '9876543210', '5555555555'].includes(digits) ? digits : null;
  }

  /* ---------- in-page CTAs ---------- */
  let formInView = false;
  function syncDateBar() { if (dateBar) dateBar.hidden = formInView; }
  document.querySelectorAll('[data-date-cta]').forEach(link => link.addEventListener('click', event => {
    event.preventDefault();
    track('availability_cta_click', { cta_location: link.dataset.dateCta });
    section.scrollIntoView({ behavior: reducedMotion.matches ? 'auto' : 'smooth', block: 'start' });
    form.elements.firstName.focus({ preventScroll: true });
  }));
  document.querySelectorAll('[data-contact-cta]').forEach(link => link.addEventListener('click', () => {
    const kind = link.getAttribute('href').startsWith('sms:') ? 'text' : 'call';
    track('contact_click', { contact_method: kind, cta_location: link.dataset.contactCta });
    pixel('Contact', { contact_method: kind });
  }));
  const yearEl = document.querySelector('#year');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  /* ---------- lead form ---------- */
  const fields = form.elements;
  const status = form.querySelector('.form-status');
  const button = form.querySelector('button[type="submit"]');
  fields.eventDate.min = today;
  let sending = false, started = false;
  form.addEventListener('focusin', () => { if (!started) { started = true; track('lead_form_start', { lead_type: form.dataset.leadKind }); pixel('InitiateCheckout'); } });
  fields.phone.addEventListener('input', () => fields.phone.setCustomValidity(''));
  fields.eventDate.addEventListener('input', () => fields.eventDate.setCustomValidity(''));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending || fields._honey.value) return;
    const phone = validPhone(fields.phone.value);
    fields.phone.setCustomValidity(phone ? '' : 'Please enter a valid 10-digit US phone number.');
    fields.eventDate.setCustomValidity(fields.eventDate.value && fields.eventDate.value < today ? 'Please select today or a future event date.' : '');
    if (!form.reportValidity() || !eventTypes.has(fields.eventType.value)) return;

    const data = new FormData(form);
    data.set('firstName', fields.firstName.value.trim());
    if (!data.get('firstName')) { fields.firstName.focus(); return; }
    data.set('phone', phone);
    data.set('email', fields.email.value.trim() || 'not provided');
    data.set('_subject', `INSTAGRAM LEAD — ${fields.eventType.value} — ${fields.eventDate.value}`);
    data.set('_template', 'table'); data.set('_captcha', 'false');
    data.set('leadType', form.dataset.leadKind);
    data.set('source', 'AACT Instagram ad landing page');
    data.set('landingPage', location.origin + location.pathname);
    data.set('submittedAt', new Date().toISOString());
    Object.entries(attribution).forEach(([key, value]) => data.set(key, value));

    const originalButton = button.innerHTML;
    sending = true; button.disabled = true; button.textContent = 'SENDING…'; form.setAttribute('aria-busy', 'true');
    status.className = 'form-status'; status.textContent = 'Sending your request…';
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: { Accept: 'application/json' }, body: data, signal: controller.signal });
      const result = await response.json();
      if (!response.ok || !(result.success === true || result.success === 'true')) throw new Error('Submission not confirmed');
      form.reset(); fields.eventDate.min = today;
      status.className = 'form-status success';
      status.textContent = `You’re in! We’ll be in touch about availability and pricing for your event. Your date isn’t reserved until availability is agreed and the deposit is received. Need us sooner? Text ${PHONE}.`;
      track('generate_lead', { lead_type: form.dataset.leadKind, lead_source: 'instagram' });
      pixel('Lead', { content_name: 'instagram_landing' });
    } catch {
      status.className = 'form-status error';
      status.textContent = `We couldn’t confirm delivery. Your details are still here — please try again or call/text ${PHONE}.`;
    } finally {
      clearTimeout(timeout); sending = false; button.disabled = false; button.innerHTML = originalButton; form.removeAttribute('aria-busy');
    }
  });

  /* ---------- videos ---------- */
  const videos = [...document.querySelectorAll('video')];
  const userPaused = new WeakSet();
  function loadVideo(video) { const source = video.querySelector('source[data-src]'); if (source) { source.src = source.dataset.src; source.removeAttribute('data-src'); video.load(); } }
  function playVideo(video) { loadVideo(video); const result = video.play(); if (result && result.catch) result.catch(() => {}); }
  videos.forEach(video => {
    video.muted = true;
    const control = document.querySelector(`[data-video="${video.id}"]`);
    if (!control) return;
    const update = () => { control.textContent = video.paused ? 'Play video ▶' : 'Pause video Ⅱ'; control.setAttribute('aria-label', `${video.paused ? 'Play' : 'Pause'} ${video.id === 'hero-video' ? 'background' : 'event'} video`); };
    video.addEventListener('play', update); video.addEventListener('pause', update);
    control.addEventListener('click', () => { if (video.paused) { userPaused.delete(video); playVideo(video); } else { userPaused.add(video); video.pause(); } });
    if (reducedMotion.matches) { video.autoplay = false; video.pause(); }
    update();
  });

  /* ---------- observers ---------- */
  if ('IntersectionObserver' in window) {
    const formObserver = new IntersectionObserver(entries => { formInView = entries[0].isIntersecting; syncDateBar(); }, { threshold: 0 });
    formObserver.observe(form);
    const videoObserver = new IntersectionObserver(entries => entries.forEach(({ target, isIntersecting }) => {
      if (isIntersecting && !reducedMotion.matches && !userPaused.has(target) && !document.hidden) playVideo(target);
      else if (!isIntersecting) target.pause();
    }), { threshold: 0.25 });
    videos.forEach(video => videoObserver.observe(video));
    if (!reducedMotion.matches) {
      document.body.classList.add('has-reveals');
      const revealObserver = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) { entry.target.classList.add('is-visible'); revealObserver.unobserve(entry.target); } }), { threshold: 0.08 });
      document.querySelectorAll('.reveal').forEach(element => revealObserver.observe(element));
    }
    const depth = new IntersectionObserver(entries => entries.forEach(entry => { if (entry.isIntersecting) { track('scroll_to_pricing'); depth.disconnect(); } }), { threshold: 0.3 });
    const plans = document.querySelector('.plans-section');
    if (plans) depth.observe(plans);
  }
  reducedMotion.addEventListener('change', () => { if (reducedMotion.matches) { videos.forEach(video => video.pause()); document.body.classList.remove('has-reveals'); } });
  document.addEventListener('visibilitychange', () => {
    videos.forEach(video => {
      if (document.hidden) video.pause();
      else if (!reducedMotion.matches && !userPaused.has(video)) {
        const rect = video.getBoundingClientRect();
        if (rect.bottom > 0 && rect.top < window.innerHeight) playVideo(video);
      }
    });
  });
})();
