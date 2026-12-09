/*
 * Shared analytics + growth widgets for every page. No dependencies.
 *
 * Page setup:  <body data-tool="your-slug">  and load config.js before this file.
 *
 * Tool code calls:
 *   Tool.used({...})        when the visitor gets a real result (sent once per page load)
 *   Tool.event(name, {...}) for anything else worth counting
 *
 * Wired automatically:
 *   $pageview / $pageleave (with engaged seconds)
 *   [data-pro]       -> "Get Pro" fake door: pay_click, then an honest email signup (email_submitted)
 *   [data-feedback]  -> one-box feedback form (feedback)
 *
 * Every event carries: tool, first-touch source for this tool (src_*), this visit's source,
 * days since first visit to this tool, and device. Events go to /ingest/e (our Worker),
 * which forwards them to PostHog.
 */
(function () {
  'use strict';

  var cfg = window.SITE_CONFIG || {};
  var tool = (document.body && document.body.getAttribute('data-tool')) || 'home';
  var isLocal = location.protocol === 'file:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  var debug = isLocal || /[?&]debug=1(&|$)/.test(location.search);
  var canSend = typeof cfg.posthogKey === 'string' && cfg.posthogKey.indexOf('phc_') === 0 && !isLocal;
  var ENDPOINT = '/ingest/e';

  // ---------- storage that never throws (private mode, in-app browsers) ----------
  var mem = {};
  function store(name) {
    try { var s = window[name]; s.setItem('__t', '1'); s.removeItem('__t'); return s; } catch (e) { return null; }
  }
  var ls = store('localStorage');
  var ss = store('sessionStorage');
  function get(s, k) {
    try { return s ? s.getItem(k) : (Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null); } catch (e) { return null; }
  }
  function put(s, k, v) {
    try { if (s) { s.setItem(k, v); return; } } catch (e) { /* fall through */ }
    mem[k] = v;
  }
  function uuid() {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* fall through */ }
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
  }

  var distinctId = get(ls, 'mt_did') || uuid();
  put(ls, 'mt_did', distinctId);
  var sessionId = get(ss, 'mt_sid') || uuid();
  put(ss, 'mt_sid', sessionId);

  // ---------- attribution ----------
  var params;
  try { params = new URLSearchParams(location.search); } catch (e) { params = { get: function () { return null; } }; }

  function referrerSource() {
    if (!document.referrer) return 'direct';
    try {
      var host = new URL(document.referrer).hostname;
      if (host === location.hostname) return 'internal';
      return host.replace(/^www\./, '') || 'direct';
    } catch (e) { return 'direct'; }
  }

  var visit = {
    source: params.get('utm_source') || referrerSource(),
    medium: params.get('utm_medium') || '',
    campaign: params.get('utm_campaign') || '',
    content: params.get('utm_content') || ''
  };

  var firstKey = 'mt_src_' + tool;
  var first = null;
  try { first = JSON.parse(get(ls, firstKey) || 'null'); } catch (e) { first = null; }
  if (!first || typeof first !== 'object') {
    first = visit;
    put(ls, firstKey, JSON.stringify(first));
  }

  var firstSeenKey = 'mt_first_' + tool;
  var firstSeen = parseInt(get(ls, firstSeenKey), 10);
  if (!firstSeen) { firstSeen = Date.now(); put(ls, firstSeenKey, String(firstSeen)); }
  var daysSinceFirst = Math.max(0, Math.floor((Date.now() - firstSeen) / 86400000));

  // Strip utm_* from the address bar so a copied link doesn't carry this visit's source.
  try {
    if (/[?&]utm_/.test(location.search) && history.replaceState) {
      var clean = new URL(location.href);
      ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'].forEach(function (k) { clean.searchParams.delete(k); });
      history.replaceState(history.state, '', clean.pathname + clean.search + clean.hash);
    }
  } catch (e) { /* ignore */ }

  function device() {
    try { return window.matchMedia('(max-width: 767px)').matches ? 'mobile' : 'desktop'; } catch (e) { return 'unknown'; }
  }

  // ---------- capture ----------
  var log = window.__mtEvents = window.__mtEvents || [];

  function capture(event, props, personProps) {
    var properties = {
      tool: tool,
      $current_url: location.href,
      $pathname: location.pathname,
      $host: location.hostname,
      $referrer: document.referrer || '$direct',
      $session_id: sessionId,
      src_source: first.source || '',
      src_medium: first.medium || '',
      src_campaign: first.campaign || '',
      src_content: first.content || '',
      visit_source: visit.source,
      visit_content: visit.content,
      days_since_first: daysSinceFirst,
      device: device(),
      $process_person_profile: false
    };
    if (props) for (var k in props) if (Object.prototype.hasOwnProperty.call(props, k)) properties[k] = props[k];
    if (personProps) {
      properties.$set = personProps;
      properties.$process_person_profile = true;
    }

    var payload = {
      api_key: cfg.posthogKey || '',
      event: event,
      distinct_id: distinctId,
      properties: properties,
      timestamp: new Date().toISOString()
    };
    log.push(payload);
    if (debug && window.console) console.log('[track]', event, properties);
    if (!canSend) return;

    try {
      fetch(ENDPOINT, {
        method: 'POST',
        body: JSON.stringify(payload),
        keepalive: true,
        headers: { 'Content-Type': 'application/json' }
      }).catch(function () { /* analytics must never break the page */ });
    } catch (e) { /* ignore */ }
  }

  // ---------- public API ----------
  var usedOnce = false;
  window.Tool = {
    slug: tool,
    used: function (props) {
      if (usedOnce) return;
      usedOnce = true;
      capture('tool_used', props);
    },
    event: function (name, props) { capture(name, props); }
  };

  // ---------- page view + engaged time ----------
  capture('$pageview');

  var engagedMs = 0;
  var visibleSince = document.visibilityState === 'hidden' ? 0 : Date.now();
  var leaveSent = false;
  function sendLeave() {
    if (visibleSince) { engagedMs += Date.now() - visibleSince; visibleSince = 0; }
    if (leaveSent) return;
    leaveSent = true;
    capture('$pageleave', { engaged_seconds: Math.round(engagedMs / 1000) });
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') sendLeave();
    else if (!visibleSince) visibleSince = Date.now();
  });
  window.addEventListener('pagehide', sendLeave);

  // ---------- helpers for widgets ----------
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) for (var a in attrs) if (Object.prototype.hasOwnProperty.call(attrs, a)) {
      if (a === 'text') node.textContent = attrs[a];
      else node.setAttribute(a, attrs[a]);
    }
    (children || []).forEach(function (c) { if (c) node.appendChild(c); });
    return node;
  }
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  // ---------- Pro fake door ----------
  // <div data-pro data-price="$4/month" data-feature="Save your setups and export a PDF"></div>
  function setupPro(box) {
    var price = box.getAttribute('data-price') || '';
    var feature = box.getAttribute('data-feature') || 'More features';
    var dialogId = 'pro-dialog-' + Math.random().toString(36).slice(2, 8);

    var pitch = el('p', { class: 'pro-pitch' }, [
      el('strong', { text: 'Pro: ' }),
      document.createTextNode(feature)
    ]);
    var btn = el('button', { type: 'button', class: 'btn btn-quiet pro-btn', 'aria-haspopup': 'dialog', 'aria-controls': dialogId,
      text: price ? 'Get Pro for ' + price : 'Get Pro' });
    box.appendChild(pitch);
    box.appendChild(btn);

    var input = el('input', { type: 'email', name: 'email', required: 'required', autocomplete: 'email', inputmode: 'email', placeholder: 'you@example.com', id: dialogId + '-email' });
    var error = el('p', { class: 'field-error', role: 'alert' });
    var submit = el('button', { type: 'submit', class: 'btn', text: 'Notify me' });
    var form = el('form', { class: 'pro-form', novalidate: 'novalidate' }, [
      el('label', { for: dialogId + '-email', text: 'Email' }),
      el('div', { class: 'inline-field' }, [input, submit]),
      error
    ]);
    var body = el('div', { class: 'pro-body' }, [
      el('p', { text: 'Pro isn’t built yet. Features get built when enough people ask, and your click just counted.' }),
      el('p', { text: 'Leave your email and you’ll get one month free when it launches. No charge, no spam.' }),
      form
    ]);
    var done = el('p', { class: 'pro-done', hidden: 'hidden', text: 'You’ll be notified when Pro launches.' });
    var close = el('button', { type: 'button', class: 'btn btn-quiet dialog-close', text: 'Close' });
    var dialog = el('dialog', { id: dialogId, class: 'pro-dialog', 'aria-labelledby': dialogId + '-title' }, [
      el('h2', { id: dialogId + '-title', text: 'Pro: ' + feature }),
      body, done, close
    ]);
    document.body.appendChild(dialog);

    function open() {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', 'open');
      setTimeout(function () { (input.offsetParent ? input : close).focus(); }, 0);
    }
    function shut() {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
      btn.focus();
    }

    btn.addEventListener('click', function () {
      capture('pay_click', { price: price, feature: feature });
      open();
    });
    close.addEventListener('click', shut);
    dialog.addEventListener('click', function (e) { if (e.target === dialog) shut(); });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var email = (input.value || '').trim();
      if (!EMAIL_RE.test(email)) {
        error.textContent = 'Enter an email address like name@example.com.';
        input.setAttribute('aria-invalid', 'true');
        input.focus();
        return;
      }
      error.textContent = '';
      input.removeAttribute('aria-invalid');
      capture('email_submitted', { from: 'pro', price: price, feature: feature }, { email: email });
      body.hidden = true;
      done.hidden = false;
      close.focus();
    });
  }

  // ---------- feedback box ----------
  // <form data-feedback></form>
  function setupFeedback(form) {
    var id = 'fb-' + Math.random().toString(36).slice(2, 8);
    var area = el('textarea', { id: id, name: 'feedback', rows: '3', maxlength: '1000', placeholder: 'A feature, a bug, anything' });
    var status = el('p', { class: 'feedback-status', role: 'status' });
    var submit = el('button', { type: 'submit', class: 'btn btn-quiet', text: 'Send feedback' });
    form.appendChild(el('label', { for: id, text: 'What should this do better?' }));
    form.appendChild(area);
    form.appendChild(submit);
    form.appendChild(status);
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var text = (area.value || '').trim();
      if (!text) { status.textContent = 'Write something first, then send.'; area.focus(); return; }
      capture('feedback', { text: text.slice(0, 1000) });
      area.value = '';
      status.textContent = 'Feedback sent.';
    });
  }

  function init() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-pro]'), setupPro);
    Array.prototype.forEach.call(document.querySelectorAll('form[data-feedback]'), setupFeedback);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
