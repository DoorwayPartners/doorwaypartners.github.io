/* Doorway Partners public forms.
   Progressive enhancement: when fetch is available, POST to FormSubmit's
   AJAX endpoint so the visitor stays on the page. Browsers without JS
   (or a failed request) submit the form normally and land on /contact/thanks/.

   /join/ dual-post (STAGED): when the form carries data-ops-api="<Ops API /exec URL>",
   the same application is also sent to the Ops API (action JOIN_INTAKE) as text/plain
   JSON (no CORS preflight). FormSubmit stays the primary path; the Ops API copy is
   best-effort, so an applicant is never lost. The SMS consent checkbox is optional and
   unchecked by default; its wording version and time are recorded with the application.
   Nothing here sends a text message. */
(function () {
  var forms = document.querySelectorAll('form[data-ajax="formsubmit"]');
  if (!forms.length) return;
  var OPS_RE = /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/;

  function setStatus(form, text) {
    while (form.firstChild) form.removeChild(form.firstChild);
    var div = document.createElement('div');
    div.className = 'form-status form-status-ok';
    div.setAttribute('role', 'status');
    div.textContent = text;
    form.appendChild(div);
  }
  function val(form, name) {
    var el = form.elements.namedItem(name);
    if (!el) return '';
    if (el.type === 'checkbox') return el.checked ? 'yes' : '';
    return String(el.value || '').trim();
  }
  function fillTracking(form) {
    var q;
    try { q = new URLSearchParams(window.location.search); } catch (e) { return; }
    ['utm_source', 'utm_medium', 'utm_campaign'].forEach(function (k) {
      var el = form.elements.namedItem(k);
      if (el && q.get(k)) el.value = String(q.get(k)).slice(0, 100);
    });
    var ref = form.elements.namedItem('referrer');
    if (ref && document.referrer) { try { ref.value = new URL(document.referrer).hostname.slice(0, 100); } catch (e) { /* ignore */ } }
  }
  function opsPayload(form) {
    var consent = val(form, 'sms_consent') === 'yes';
    return JSON.stringify({
      action: 'JOIN_INTAKE', name: val(form, 'name'), email: val(form, 'email'), phone: val(form, 'phone'),
      city_state: val(form, 'city_state'), experience: val(form, 'experience'), travel: val(form, 'travel'), notes: val(form, 'notes'),
      sms_consent: consent, sms_consent_version: consent ? (form.elements.namedItem('sms_consent_version') || {}).value || '' : '', sms_consent_at: consent ? new Date().toISOString() : '',
      source: val(form, 'source') || window.location.pathname, utm_source: val(form, 'utm_source'), utm_medium: val(form, 'utm_medium'),
      utm_campaign: val(form, 'utm_campaign'), referrer: val(form, 'referrer'), page: window.location.href.split('#')[0].slice(0, 300),
      website: val(form, '_honey')
    });
  }
  function postOps(form) {
    var api = form.getAttribute('data-ops-api') || '';
    if (!OPS_RE.test(api) || typeof fetch !== 'function') return Promise.resolve(false);
    return fetch(api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: opsPayload(form) })
      .then(function (r) { return r.json(); }).then(function (j) { return !!(j && j.ok); }).catch(function () { return false; });
  }

  function enhance(form) {
    var btn = form.querySelector('button[type="submit"]');
    var success = form.getAttribute('data-success') || 'Thank you. We will be in touch by email.';
    fillTracking(form);

    form.addEventListener('submit', function (e) {
      if (form.getAttribute('data-native') === '1') return;

      var honey = form.querySelector('[name="_honey"]');
      if (honey && honey.value) {
        e.preventDefault();
        setStatus(form, success);
        return;
      }

      if (typeof fetch !== 'function' || typeof FormData !== 'function') return;

      e.preventDefault();
      var original = btn ? btn.textContent : '';
      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Sending…';
      }

      // The consent wording version only travels with the application when the box is checked.
      var ver = form.elements.namedItem('sms_consent_version');
      if (ver) ver.disabled = val(form, 'sms_consent') !== 'yes';
      var ops = postOps(form); // best-effort copy to the Ops API (only when data-ops-api is set)
      var fs = fetch('https://formsubmit.co/ajax/office@doorwaypartners.com', {
        method: 'POST',
        body: new FormData(form),
        headers: { 'Accept': 'application/json' }
      }).then(function (res) {
        if (!res.ok) throw new Error('submit failed');
        return res.json().catch(function () { return {}; });
      });

      fs.then(function () {
        setStatus(form, success);
      }).catch(function () {
        ops.then(function (opsOk) {
          if (opsOk) { setStatus(form, success); return; } // the Ops API has it; don't double-submit
          form.setAttribute('data-native', '1');
          if (btn) {
            btn.disabled = false;
            btn.textContent = original || 'Submit';
          }
          form.submit();
        });
      });
    });
  }

  for (var i = 0; i < forms.length; i++) enhance(forms[i]);
})();
