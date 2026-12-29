/* Scarcity Clock — support page: license key recovery. */
(function () {
  'use strict';
  var sc = window.sc;
  if (!sc) return;
  var $ = sc.$;

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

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
      btn.textContent = 'RESEND MY KEY';
    }
  }

  function submit(e) {
    e.preventDefault();
    var input = $('#recoverEmail');
    var email = (input.value || '').trim();
    if (!EMAIL_RE.test(email)) {
      setMsg('error', 'Enter the email address you paid with, like you@example.com.');
      input.focus();
      return;
    }
    setMsg('', '');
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
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
