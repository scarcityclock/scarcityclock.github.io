/* Scarcity Clock — support page: license key recovery. */
(function () {
  'use strict';
  var sc = window.sc;
  if (!sc) return;
  var $ = sc.$;

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var FALLBACK_SUPPORT_EMAIL = 'shoryagaur2010@gmail.com';
  var leadEmail = '';

  function setMsg(kind, text) {
    var box = $('#recoverMsg');
    if (!box) return;
    box.textContent = '';
    if (!text) return;
    var div = document.createElement('div');
    div.className = 'alert alert-' + kind;
    div.textContent = text;
    box.appendChild(div);
  }

  function setBusy(busy) {
    var btn = $('#recoverBtn');
    var input = $('#recoverEmail');
    btn.disabled = Boolean(busy);
    input.disabled = Boolean(busy);
    btn.textContent = '';
    if (busy) {
      var sp = document.createElement('span');
      sp.className = 'spinner';
      btn.appendChild(sp);
      btn.appendChild(document.createTextNode('CHECKING\u2026'));
    } else {
      btn.textContent = leadEmail ? 'OPEN EMAIL APP' : 'RESEND MY KEY';
    }
  }

  function submit(e) {
    e.preventDefault();
    var input = $('#recoverEmail');
    var email = (input.value || '').trim();
    if (!EMAIL_RE.test(email)) {
      setMsg('error', 'Enter the email address ' + (leadEmail ? 'you ordered with' : 'you paid with') + ', like you@example.com.');
      input.focus();
      return;
    }
    setMsg('', '');

    // Static storefront (lead mode): no backend to look up orders, so open a pre-filled recovery email.
    if (leadEmail) {
      var subject = 'License key recovery \u2014 Scarcity Clock';
      var body = [
        'Hi Shorya,',
        '',
        'I need help with my Scarcity Clock PRO order or license key.',
        '',
        'Email I ordered with: ' + email,
        '',
        'What happened:',
        '',
        'Thanks'
      ].join('\r\n');
      var link = 'mailto:' + leadEmail + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
      try {
        window.location.href = link;
      } catch (err) {
        // ignore
      }
      setMsg('ok', 'Your email app should open with a pre-filled message. Press send to finish \u2014 we reply within 48 hours.');
      return;
    }

    setBusy(true);
    sc.api('/api/orders/recover', { method: 'POST', body: { email: email } })
      .then(function (res) {
        setBusy(false);
        var data = res.data || {};
        if (res.ok && data.ok) {
          setMsg('ok', data.message || 'If a paid order exists for that email, your license key is on its way. Check your inbox and spam folder.');
          return;
        }
        setMsg('error', data.error || 'Could not send the recovery email right now. Please try again in a minute or write to support.');
      })
      .catch(function () {
        setBusy(false);
        setMsg('error', 'Network error \u2014 check your connection and try again.');
      });
  }

  function init() {
    var form = $('#recoverForm');
    if (!form) return;
    form.addEventListener('submit', submit);
    $('#recoverEmail').addEventListener('input', function () {
      if ($('#recoverMsg').firstChild) setMsg('', '');
    });

    sc.loadConfig().then(function (cfg) {
      if (!cfg || cfg.mode !== 'lead') return;
      leadEmail = cfg.supportEmail || (cfg.lead && cfg.lead.ownerEmail) || FALLBACK_SUPPORT_EMAIL;
      var btn = $('#recoverBtn');
      if (btn) btn.textContent = 'OPEN EMAIL APP';
      var help = $('#recoverHelp');
      if (help) {
        help.textContent = 'Your email app opens with a pre-filled message to ' + leadEmail + '. We only send keys to the address used on the order \u2014 nothing is ever sent to a different address.';
      }
    }).catch(function () {
      // ignore config failures; store mode stays the fallback
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
