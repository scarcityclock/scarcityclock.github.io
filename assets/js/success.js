/* Scarcity Clock — order receipt / license delivery page. */
(function () {
  'use strict';
  var sc = window.sc;
  if (!sc) return;
  var $ = sc.$, $$ = sc.$$;

  // 48 polls at 2.5s (2 min), then 300 polls at 5s (25 min) — long enough for
  // slow UPI mandates without hammering the server forever.
  var MAX_ATTEMPTS = 348;
  var VIEWS = ['stLoading', 'stMissing', 'stPending', 'stPaid', 'stFailed'];

  var state = {
    orderId: '',
    token: '',
    order: null,
    key: '',
    attempts: 0,
    timer: null,
    fetching: false,
    stopped: false
  };

  function show(id) {
    VIEWS.forEach(function (view) {
      var el = $('#' + view);
      if (el) el.hidden = view !== id;
    });
  }

  function clearTimer() {
    if (state.timer) {
      clearTimeout(state.timer);
      state.timer = null;
    }
  }

  function termLength(term) {
    if (term === 'monthly') return '30 days';
    if (term === 'yearly') return '365 days';
    if (term === 'lifetime') return 'forever';
    return '';
  }

  function fmtDate(ts) {
    try {
      return new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch (err) {
      return new Date(ts).toLocaleDateString();
    }
  }

  function fmtTime(ts) {
    try {
      return new Date(ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch (err) {
      return '';
    }
  }

  function setAlert(containerId, kind, text) {
    var box = $('#' + containerId);
    if (!box) return;
    box.hidden = false;
    box.textContent = '';
    var div = document.createElement('div');
    div.className = 'alert alert-' + kind;
    div.textContent = text;
    box.appendChild(div);
  }

  function fillMeta(viewId, order) {
    var root = $('#' + viewId);
    var length = termLength(order.term);
    var termText = (order.termLabel || order.term || 'PRO') + (length ? ' \u00b7 ' + length : '');
    var amountText = order.amount === 0 ? 'FREE' : sc.rupees(order.amount);
    $$('[data-m="term"]', root).forEach(function (el) {
      el.textContent = termText;
      el.title = termText;
    });
    $$('[data-m="amount"]', root).forEach(function (el) { el.textContent = amountText; });
    $$('[data-m="id"]', root).forEach(function (el) {
      el.textContent = order.id;
      el.title = order.id;
    });
  }

  function showMissing(kicker, title, lead) {
    if (kicker) $('#missKicker').textContent = kicker;
    if (title) $('#missTitle').textContent = title;
    if (lead) $('#missLead').textContent = lead;
    show('stMissing');
  }

  /* ------------------------------------------------------------------ views */

  function renderPending(order) {
    fillMeta('stPending', order);
    $('#stRestart').setAttribute('href', '/checkout?term=' + encodeURIComponent(order.term || 'yearly'));
    show('stPending');
  }

  function renderFailed(order) {
    fillMeta('stFailed', order);
    $('#stRetry').setAttribute('href', '/checkout?term=' + encodeURIComponent(order.term || 'yearly'));
    show('stFailed');
  }

  function renderPaid(order) {
    state.key = order.licenseKey || '';

    $('#paidKicker').textContent = order.amount === 0
      ? 'COUPON APPLIED \u00b7 PRO UNLOCKED'
      : 'PAYMENT CONFIRMED \u00b7 PRO UNLOCKED';

    var fullName = (order.buyer && order.buyer.name) || '';
    var first = fullName.trim().split(/\s+/)[0] || 'friend';
    $('#paidName').textContent = first;
    $('#paidTerm').textContent = order.termLabel || 'PRO';

    $('#licenseKey').textContent = state.key;
    var copyBtn = $('#copyKey');
    if (copyBtn) {
      copyBtn.textContent = 'COPY KEY';
      copyBtn.classList.remove('is-done');
    }

    var email = (order.buyer && order.buyer.email) || '';
    if (order.emailStatus === 'sent') {
      setAlert('paidEmailNote', 'ok', 'A copy of your key was emailed to ' + (order.emailSentTo || email) + '. Check your spam folder if it is not there in a couple of minutes.');
    } else if (order.emailStatus === 'failed') {
      setAlert('paidEmailNote', 'warn', "We couldn't email your key automatically. Copy it above and save it somewhere safe \u2014 key recovery on the support page can resend it later.");
    } else {
      setAlert('paidEmailNote', 'warn', "Email delivery is not switched on yet, so no email was sent. Copy the key above and save it somewhere safe. You can recover it later on the support page.");
    }

    if (order.mode && order.mode !== 'live') {
      setAlert(
        'paidSandboxNote',
        'info',
        order.mode === 'mock'
          ? 'Sandbox order \u2014 no real payment was taken, but this is a fully valid, signed PRO license.'
          : 'Test-mode order \u2014 no real money moved, but this is a fully valid, signed PRO license.'
      );
    } else {
      var sandboxBox = $('#paidSandboxNote');
      sandboxBox.hidden = true;
      sandboxBox.textContent = '';
    }

    fillMeta('stPaid', order);
    // On the paid card show what was actually collected.
    $$('#stPaid [data-m="amount"]').forEach(function (el) {
      el.textContent = order.amountPaid === 0 ? 'FREE' : sc.rupees(order.amountPaid);
    });
    var expiresEl = $('#paidExpires');
    if (order.licenseExpiresAt) {
      expiresEl.textContent = fmtDate(order.licenseExpiresAt);
      expiresEl.title = 'Valid until ' + new Date(order.licenseExpiresAt).toLocaleString() + ' \u2014 renew manually anytime, nothing auto-charges.';
    } else {
      expiresEl.textContent = 'Never \u00b7 lifetime';
      expiresEl.title = 'Never expires.';
    }

    document.title = 'PRO unlocked \u2014 Scarcity Clock';
    show('stPaid');
  }

  /* ---------------------------------------------------------------- polling */

  function schedule() {
    clearTimer();
    if (state.stopped) return;
    if (state.attempts >= MAX_ATTEMPTS) {
      $('#stPendingNote').textContent =
        'Still not confirmed after several minutes. If money left your account, contact support with order ' +
        state.orderId + ' \u2014 we will reconcile it and email your key.';
      return;
    }
    var delay = state.attempts < 48 ? 2500 : 5000;
    state.attempts += 1;
    state.timer = setTimeout(function () {
      state.timer = null;
      poll();
    }, delay);
  }

  function apply(order) {
    state.order = order;
    if (order.status === 'paid') {
      state.stopped = true;
      clearTimer();
      renderPaid(order);
      return;
    }
    if (order.status === 'pending') {
      renderPending(order);
      $('#stPendingNote').textContent = 'Waiting for the payment provider\u2026 last checked ' + fmtTime(Date.now()) + '.';
      schedule();
      return;
    }
    state.stopped = true;
    clearTimer();
    renderFailed(order);
  }

  function handlePollError() {
    if (!state.order) {
      if (state.attempts >= 4) {
        state.stopped = true;
        clearTimer();
        showMissing('CONNECTION LOST', "WE COULDN'T LOAD THAT ORDER.", 'Check your connection and reload this page. Nothing has changed with your order.');
        return;
      }
      state.attempts += 1;
      schedule();
      return;
    }
    $('#stPendingNote').textContent = 'Connection hiccup \u2014 retrying\u2026';
    schedule();
  }

  function poll() {
    if (state.fetching || !state.orderId || !state.token) return;
    state.fetching = true;
    sc.api('/api/orders/' + encodeURIComponent(state.orderId) + '?token=' + encodeURIComponent(state.token))
      .then(function (res) {
        state.fetching = false;
        if (res.status === 404) {
          state.stopped = true;
          clearTimer();
          showMissing(
            'ORDER NOT FOUND',
            "WE COULDN'T FIND THAT ORDER.",
            'Double-check the link from your payment confirmation. If you paid and the link does not work, contact support with the email you paid from.'
          );
          return;
        }
        if (!res.ok || !res.data || !res.data.order) {
          handlePollError();
          return;
        }
        apply(res.data.order);
      })
      .catch(function () {
        state.fetching = false;
        handlePollError();
      });
  }

  /* ------------------------------------------------------------------- init */

  function init() {
    var params = new URLSearchParams(window.location.search);
    state.orderId = (params.get('order') || '').trim();
    state.token = (params.get('token') || '').trim();

    if (!state.orderId || !state.token) {
      showMissing();
      return;
    }

    sc.wireCopy($('#copyKey'), function () { return state.key; });

    $('#stRefresh').addEventListener('click', function () {
      if (state.fetching) return;
      state.stopped = false;
      state.attempts = Math.min(state.attempts, 48);
      clearTimer();
      $('#stPendingNote').textContent = 'Checking with the payment provider\u2026';
      poll();
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      if (!state.order || state.order.status !== 'pending' || state.stopped || state.fetching) return;
      clearTimer();
      poll();
    });

    poll();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
