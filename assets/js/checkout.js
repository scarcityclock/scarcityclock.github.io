/* Scarcity Clock — checkout page logic. */
(function () {
  'use strict';
  var sc = window.sc;
  if (!sc) return;
  var $ = sc.$, $$ = sc.$$;

  var state = {
    cfg: null,
    term: 'yearly',
    coupon: null, // { code, percentOff }
    amount: 0,
    free: false,
    busy: false,
    enabled: false
  };

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var DEFAULT_NAME_MSG = 'Printed on your license key so it is yours.';
  var DEFAULT_EMAIL_MSG = 'Used to email your license key and for order recovery. Never shared or sold.';

  /* ---------------------------------------------------------------- helpers */

  function termById(id) {
    if (!state.cfg) return null;
    var list = state.cfg.terms || [];
    for (var i = 0; i < list.length; i += 1) if (list[i].id === id) return list[i];
    return null;
  }

  function showAlert(container, kind, text) {
    if (!container) return;
    container.textContent = '';
    var box = document.createElement('div');
    box.className = 'alert alert-' + kind;
    box.textContent = text;
    container.appendChild(box);
    container.hidden = false;
  }

  function clearAlert(container) {
    if (!container) return;
    container.textContent = '';
  }

  function setCouponMsg(text, kind) {
    var el = $('#ckCouponMsg');
    el.textContent = text || '';
    el.className = 'field-msg' + (kind ? ' ' + kind : '');
  }

  function setFieldError(inputId, msgId, isError, text) {
    var input = $('#' + inputId);
    var msg = $('#' + msgId);
    input.classList.toggle('has-error', Boolean(isError));
    msg.textContent = text;
    msg.className = 'field-msg' + (isError ? ' error' : '');
  }

  /* ---------------------------------------------------------------- summary */

  function defaultPayNote() {
    var mode = state.cfg ? state.cfg.mode : '';
    if (mode === 'mock') return 'Sandbox mode: payment is simulated. No real money is charged.';
    if (mode === 'test') return 'Test mode: Razorpay test keys are active. No real money moves.';
    return 'Secured by Razorpay \u00b7 UPI, cards, netbanking & wallets';
  }

  function renderPayButton(redirecting) {
    var btn = $('#payBtn');
    btn.textContent = '';
    btn.classList.toggle('is-busy', Boolean(state.busy));
    btn.disabled = !state.enabled || (state.busy && !redirecting ? true : false);
    if (state.busy) {
      var sp = document.createElement('span');
      sp.className = 'spinner';
      btn.appendChild(sp);
      var label = redirecting
        ? 'REDIRECTING TO SECURE PAYMENT\u2026'
        : (state.free ? 'UNLOCKING PRO\u2026' : 'STARTING SECURE PAYMENT\u2026');
      btn.appendChild(document.createTextNode(label));
      return;
    }
    if (state.free) {
      btn.appendChild(document.createTextNode('UNLOCK PRO FREE'));
      return;
    }
    btn.appendChild(document.createTextNode('PAY ' + sc.rupees(state.amount) + ' & GET PRO '));
    var arr = document.createElement('span');
    arr.className = 'arr';
    arr.setAttribute('aria-hidden', 'true');
    arr.textContent = '\u2192';
    btn.appendChild(arr);
  }

  function renderSummary() {
    if (!state.cfg) return;
    var t = termById(state.term);
    if (!t) return;
    var list = Math.round(t.price * 100);
    var discount = 0;
    var amount = list;
    var couponOk = false;

    if (state.coupon) {
      discount = Math.round((list * state.coupon.percentOff) / 100);
      amount = list - discount;
      if (amount > 0 && amount < 100) {
        // Server rejects coupons that leave less than ₹1 — drop it here too.
        state.coupon = null;
        discount = 0;
        amount = list;
      } else {
        couponOk = true;
      }
    }

    state.amount = amount;
    state.free = amount === 0;

    $('#sumTermNote').textContent = t.label + ' \u00b7 ' + (t.days ? t.days + ' days' : 'never expires');
    $('#sumList').textContent = sc.rupees(list);
    $('#sumDiscountRow').hidden = !couponOk;
    if (couponOk) {
      $('#sumCouponCode').textContent = state.coupon.code;
      $('#sumDiscount').textContent = '\u2212' + sc.rupees(discount);
      $('#couponApplied').hidden = false;
      $('#couponRow').hidden = true;
      $('#couponCode').textContent = state.coupon.code;
      $('#couponDesc').textContent = state.coupon.percentOff + '% off';
    } else {
      $('#couponApplied').hidden = true;
      $('#couponRow').hidden = false;
    }

    var totalEl = $('#sumTotal');
    totalEl.textContent = state.free ? 'FREE' : sc.rupees(amount);
    totalEl.classList.toggle('is-free', state.free);

    $('#sumNote').textContent = state.free
      ? '100% COUPON \u00b7 NO PAYMENT NEEDED \u00b7 KEY ISSUED INSTANTLY'
      : 'ONE-TIME PAYMENT \u00b7 NOTHING AUTO-RENEWS';
    $('#payNote').textContent = state.free ? 'No payment needed \u2014 your PRO key unlocks the moment you click.' : defaultPayNote();

    renderPayButton(false);
  }

  /* ----------------------------------------------------------------- coupons */

  function applyCouponFromInput() {
    var raw = ($('#ckCoupon').value || '').trim().toUpperCase();
    if (!raw) {
      state.coupon = null;
      setCouponMsg('Enter a coupon code first.', 'error');
      renderSummary();
      return Promise.resolve(false);
    }
    setCouponMsg('Checking code\u2026', '');
    return sc.api('/api/coupons/validate', { method: 'POST', body: { code: raw, term: state.term } })
      .then(function (res) {
        if (res.ok && res.data && res.data.code) {
          state.coupon = { code: res.data.code, percentOff: res.data.percentOff };
          $('#ckCoupon').value = res.data.code;
          setCouponMsg(res.data.code + ' applied \u2014 ' + res.data.percentOff + '% off this plan.', 'ok');
          renderSummary();
          return true;
        }
        state.coupon = null;
        setCouponMsg((res.data && res.data.error) || "That coupon code isn't valid.", 'error');
        renderSummary();
        return false;
      })
      .catch(function () {
        setCouponMsg('Could not check that code. Check your connection and try again.', 'error');
        return false;
      });
  }

  function revalidateCoupon() {
    var code = state.coupon ? state.coupon.code : '';
    if (!code) {
      renderSummary();
      return;
    }
    sc.api('/api/coupons/validate', { method: 'POST', body: { code: code, term: state.term } })
      .then(function (res) {
        if (state.coupon && state.coupon.code === code) {
          if (res.ok && res.data && res.data.code) {
            state.coupon = { code: res.data.code, percentOff: res.data.percentOff };
          } else {
            state.coupon = null;
            $('#ckCoupon').value = '';
            setCouponMsg(((res.data && res.data.error) || 'That coupon does not apply to this plan.') + ' Coupon removed.', 'error');
          }
        }
        renderSummary();
      })
      .catch(function () {
        renderSummary();
      });
  }

  /* ------------------------------------------------------------------- terms */

  function setTerm(id, updateUrl) {
    var t = termById(id);
    if (!t) return;
    state.term = id;
    $$('input[name="term"]').forEach(function (radio) {
      radio.checked = radio.value === id;
    });
    if (updateUrl && window.history && history.replaceState) {
      try {
        history.replaceState(null, '', '/checkout?term=' + encodeURIComponent(id));
      } catch (err) {
        // ignore
      }
    }
    if (state.coupon) revalidateCoupon();
    else renderSummary();
  }

  /* ------------------------------------------------------------------ submit */

  function validateFields() {
    var name = $('#ckName').value.trim().replace(/\s+/g, ' ');
    var email = $('#ckEmail').value.trim();
    var firstBad = null;
    if (name.length < 2) {
      setFieldError('ckName', 'ckNameMsg', true, 'Enter your full name (at least 2 characters).');
      firstBad = firstBad || $('#ckName');
    } else {
      setFieldError('ckName', 'ckNameMsg', false, DEFAULT_NAME_MSG);
    }
    if (!EMAIL_RE.test(email)) {
      setFieldError('ckEmail', 'ckEmailMsg', true, 'Enter a valid email address, like you@example.com.');
      firstBad = firstBad || $('#ckEmail');
    } else {
      setFieldError('ckEmail', 'ckEmailMsg', false, DEFAULT_EMAIL_MSG);
    }
    if (firstBad) {
      firstBad.focus();
      return null;
    }
    return { name: name, email: email };
  }

  function submit() {
    if (state.busy) return;
    if (!state.cfg) return;

    clearAlert($('#checkoutMsg'));
    if (!state.cfg.checkoutEnabled) {
      showAlert($('#checkoutMsg'), 'warn', state.cfg.banner || 'Checkout is paused right now.');
      return;
    }

    var fields = validateFields();
    if (!fields) return;

    var go = Promise.resolve(true);
    var couponInput = $('#ckCoupon');
    var typed = (couponInput.value || '').trim().toUpperCase();
    if (!couponInput.closest('[hidden]') && typed && (!state.coupon || state.coupon.code !== typed)) {
      go = applyCouponFromInput().then(function (ok) {
        if (!ok) {
          couponInput.focus();
          return false;
        }
        // A 100% coupon might now make the order free — keep going.
        return true;
      });
    }

    go.then(function (proceed) {
      if (!proceed) return;
      state.busy = true;
      renderPayButton(false);
      try {
        localStorage.setItem('sc_buyer', JSON.stringify({ name: fields.name, email: fields.email }));
      } catch (err) {
        // ignore storage failures
      }

      sc.api('/api/checkout', {
        method: 'POST',
        body: {
          term: state.term,
          name: fields.name,
          email: fields.email,
          coupon: state.coupon ? state.coupon.code : ''
        }
      })
        .then(function (res) {
          if (!res.ok || !res.data || !res.data.ok) {
            state.busy = false;
            var data = res.data || {};
            if (data.code === 'CHECKOUT_DISABLED') {
              state.enabled = false;
              showAlert($('#checkoutNotice'), 'warn', data.error || 'Checkout is paused right now. Please try again shortly.');
            } else if (data.code === 'COUPON_INVALID') {
              state.coupon = null;
              couponInput.value = '';
              setCouponMsg((data.error || "That coupon code isn't valid.") + ' Coupon removed.', 'error');
            }
            renderSummary();
            showAlert($('#checkoutMsg'), 'error', data.error || 'Something went wrong while starting checkout. Please try again.');
            return;
          }

          if (res.data.free) {
            renderPayButton(false);
            var btn = $('#payBtn');
            btn.disabled = true;
            btn.classList.add('is-busy');
            btn.textContent = 'UNLOCKING PRO\u2026';
            var q = '?order=' + encodeURIComponent(res.data.orderId) + '&token=' + encodeURIComponent(res.data.token || '');
            window.location.assign('/success' + q);
            return;
          }

          if (res.data.checkoutUrl) {
            renderPayButton(true);
            window.location.assign(res.data.checkoutUrl);
            return;
          }

          state.busy = false;
          renderPayButton(false);
          showAlert($('#checkoutMsg'), 'error', 'The payment page could not be opened. Please try again.');
        })
        .catch(function () {
          state.busy = false;
          renderSummary();
          showAlert($('#checkoutMsg'), 'error', 'Network error \u2014 check your connection and try again.');
        });
    });
  }

  /* -------------------------------------------------------------------- init */

  function init() {
    var form = $('#checkoutForm');
    if (!form) return;

    // Start disabled until we know checkout is available.
    var payBtn = $('#payBtn');
    payBtn.disabled = true;

    // Prefill buyer details saved from a previous visit.
    try {
      var saved = JSON.parse(localStorage.getItem('sc_buyer') || 'null');
      if (saved && typeof saved === 'object') {
        if (saved.name && !$('#ckName').value) $('#ckName').value = String(saved.name).slice(0, 120);
        if (saved.email && !$('#ckEmail').value) $('#ckEmail').value = String(saved.email).slice(0, 200);
      }
    } catch (err) {
      // ignore
    }

    $$('input[name="term"]').forEach(function (radio) {
      radio.addEventListener('change', function () {
        if (radio.checked) setTerm(radio.value, true);
      });
    });

    $('#couponApply').addEventListener('click', function () {
      applyCouponFromInput();
    });
    $('#ckCoupon').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        applyCouponFromInput();
      }
    });
    $('#ckCoupon').addEventListener('input', function () {
      if (state.coupon && ($('#ckCoupon').value || '').trim().toUpperCase() !== state.coupon.code) {
        state.coupon = null;
        setCouponMsg('', '');
        renderSummary();
      }
    });
    $('#couponRemove').addEventListener('click', function () {
      state.coupon = null;
      $('#ckCoupon').value = '';
      setCouponMsg('', '');
      renderSummary();
      $('#ckCoupon').focus();
    });

    $('#ckName').addEventListener('input', function () {
      if ($('#ckName').classList.contains('has-error')) setFieldError('ckName', 'ckNameMsg', false, DEFAULT_NAME_MSG);
    });
    $('#ckEmail').addEventListener('input', function () {
      if ($('#ckEmail').classList.contains('has-error')) setFieldError('ckEmail', 'ckEmailMsg', false, DEFAULT_EMAIL_MSG);
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      submit();
    });

    window.addEventListener('pageshow', function (e) {
      if (e.persisted) {
        state.busy = false;
        renderSummary();
      }
    });

    // Load catalog from the store.
    sc.loadConfig().then(function (cfg) {
      if (!cfg || !cfg.terms) {
        showAlert($('#checkoutNotice'), 'error', 'Could not reach the store. Check your connection and reload this page.');
        return;
      }
      state.cfg = cfg;
      state.enabled = Boolean(cfg.checkoutEnabled);

      // Mode chip.
      var modeEl = $('#summaryMode');
      if (cfg.mode === 'live') modeEl.textContent = 'LIVE \u00b7 RAZORPAY';
      else if (cfg.mode === 'test') modeEl.textContent = 'TEST MODE';
      else if (cfg.mode === 'mock') modeEl.textContent = 'SANDBOX';
      else modeEl.textContent = 'PAUSED';

      // Requested term, else featured, else yearly, else first.
      var params = new URLSearchParams(window.location.search);
      var wanted = (params.get('term') || '').toLowerCase();
      var initial = termById(wanted);
      if (!initial) {
        for (var i = 0; i < cfg.terms.length; i += 1) {
          if (cfg.terms[i].featured) initial = cfg.terms[i];
        }
      }
      if (!initial) initial = termById('yearly') || cfg.terms[0];

      if (!state.enabled) {
        showAlert($('#checkoutNotice'), 'warn', cfg.banner || 'Checkout is paused right now. Please try again shortly.');
        payBtn.disabled = true;
        $('#payNote').textContent = 'Checkout is paused. No payment can be started right now.';
      }

      setTerm(initial.id, false);
      renderSummary();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
