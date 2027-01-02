/* Scarcity Clock — shared site behaviour (no dependencies). */
(function () {
  'use strict';

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  /* ------------------------------------------------------------- helpers */

  function api(path, options) {
    options = options || {};
    var headers = { Accept: 'application/json' };
    if (options.body) headers['Content-Type'] = 'application/json';
    if (options.token) headers.Authorization = 'Bearer ' + options.token;
    Object.keys(options.headers || {}).forEach(function (k) { headers[k] = options.headers[k]; });
    return fetch(path, {
      method: options.method || 'GET',
      headers: headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      cache: 'no-store'
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (data) {
        return { ok: res.ok, status: res.status, data: data || {} };
      });
    });
  }

  function rupees(paise) {
    return '\u20B9' + Math.round((Number(paise) || 0) / 100).toLocaleString('en-IN');
  }

  function mb(bytes) {
    var n = Number(bytes) || 0;
    if (!n) return '\u2014';
    return (n / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return legacyCopy(text); });
    }
    return Promise.resolve(legacyCopy(text));
  }

  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (err) {
      return false;
    }
  }

  function wireCopy(button, getText) {
    if (!button) return;
    var original = button.getAttribute('data-label') || button.textContent;
    button.setAttribute('data-label', original);
    button.addEventListener('click', function () {
      var text = typeof getText === 'function' ? getText() : getText;
      if (!text) return;
      Promise.resolve(copyText(String(text))).then(function (ok) {
        button.textContent = ok ? 'COPIED!' : 'PRESS CTRL+C';
        button.classList.toggle('is-done', Boolean(ok));
        setTimeout(function () {
          button.textContent = original;
          button.classList.remove('is-done');
        }, 1800);
      });
    });
  }

  /* ---------------------------------------------------------------- analytics */

  var analyticsLoaded = false;

  // GoatCounter: cookieless, no banner, no visitor login. Loads only when the
  // built config carries an account code (so local dev / store mode stays quiet).
  function initAnalytics(config) {
    if (analyticsLoaded) return;
    var analytics = config && config.analytics;
    var code = analytics && analytics.goatcounter ? String(analytics.goatcounter).trim() : '';
    if (!code || !/^[a-z0-9][a-z0-9-]*$/i.test(code)) return;
    analyticsLoaded = true;
    var labels = { installer: 'Download click: Installer', portable: 'Download click: Portable' };
    $$('a[data-dl]').forEach(function (link) {
      var id = link.getAttribute('data-dl');
      if (!id) return;
      link.setAttribute('data-goatcounter-click', 'download-' + id + '-click');
      link.setAttribute('data-goatcounter-title', labels[id] || ('Download click: ' + id));
    });
    var script = document.createElement('script');
    script.async = true;
    script.src = 'https://gc.zgo.at/count.js';
    script.setAttribute('data-goatcounter', 'https://' + code + '.goatcounter.com/count');
    if (analytics.allowLocal) script.setAttribute('data-goatcounter-settings', '{"allow_local":true}');
    document.head.appendChild(script);
  }

  /* ------------------------------------------------------------ site config */

  var configPromise = null;

  function loadConfig() {
    if (!configPromise) {
      configPromise = api('/config.json', { cache: 'no-store' }).then(function (res) {
        return res.ok ? res.data : null;
      }).catch(function () { return null; });
    }
    return configPromise;
  }

  function applyConfig(config) {
    if (!config) return;

    /* environment banner (sandbox / test / paused) */
    var bar = $('#envBar');
    if (bar) {
      if (config.mode && config.mode !== 'live' && config.mode !== 'lead' && config.banner) {
        var tags = { mock: 'SANDBOX MODE', test: 'TEST MODE', paused: 'CHECKOUT PAUSED', off: 'CHECKOUT OFF' };
        bar.className = 'envbar is-' + config.mode;
        bar.textContent = '';
        var tag = document.createElement('span');
        tag.className = 'envbar-tag';
        tag.textContent = tags[config.mode] || config.shortLabel || 'NOTICE';
        var txt = document.createElement('span');
        txt.className = 'envbar-text';
        txt.textContent = config.banner;
        bar.appendChild(tag);
        bar.appendChild(txt);
        bar.hidden = false;
      } else {
        bar.hidden = true;
      }
    }

    /* legal draft notices stay visible until the store runs in live mode */
    $$('[data-draft-notice]').forEach(function (el) {
      el.hidden = config.mode === 'live';
    });

    /* version stamps */
    $$('[data-version]').forEach(function (el) { el.textContent = 'v' + config.version; });

    /* downloads */
    var dlMap = {};
    (config.downloads || []).forEach(function (d) { dlMap[d.id] = d; });
    $$('a[data-dl]').forEach(function (a) {
      var item = dlMap[a.getAttribute('data-dl')];
      if (!item) return;
      if (item.url) a.setAttribute('href', item.url);
      if (item.external) {
        a.setAttribute('target', '_blank');
        a.setAttribute('rel', 'noopener');
      }
      if (!item.available) {
        a.classList.add('is-disabled');
        a.setAttribute('aria-disabled', 'true');
        a.setAttribute('title', 'This build is not on the download server yet.');
      } else {
        a.classList.remove('is-disabled');
        a.removeAttribute('aria-disabled');
      }
    });
    $$('[data-dl-size]').forEach(function (el) {
      var item = dlMap[el.getAttribute('data-dl-size')];
      if (item) el.textContent = item.size ? mb(item.size) : (item.available ? 'External' : '\u2014');
    });
    $$('[data-dl-sha]').forEach(function (el) {
      var item = dlMap[el.getAttribute('data-dl-sha')];
      if (!item) return;
      if (item.sha256) {
        el.textContent = item.sha256.slice(0, 20) + '\u2026' + item.sha256.slice(-8);
        el.setAttribute('title', item.sha256);
      } else {
        el.textContent = item.available ? 'verified on download' : '\u2014';
      }
    });
    $$('[data-dl-file]').forEach(function (el) {
      var item = dlMap[el.getAttribute('data-dl-file')];
      if (item) {
        el.textContent = item.file;
        el.title = item.file;
      }
    });
    $$('[data-dl-version]').forEach(function (el) { el.textContent = 'v' + config.version; });

    /* privacy-friendly visit + download-click counting */
    initAnalytics(config);

    /* support contact + Instagram */
    $$('[data-support-email]').forEach(function (el) {
      if (el.tagName === 'A') {
        el.setAttribute('href', 'mailto:' + config.supportEmail);
        el.textContent = config.supportEmail;
      }
    });
    $$('[data-instagram]').forEach(function (el) {
      el.setAttribute('href', 'https://www.instagram.com/' + config.instagram + '/');
      el.textContent = '@' + config.instagram + ' on Instagram';
    });

    /* prices + checkout links from the server catalog */
    var termMap = {};
    (config.terms || []).forEach(function (t) { termMap[t.id] = t; });
    $$('[data-checkout]').forEach(function (a) {
      var id = a.getAttribute('data-checkout');
      if (termMap[id]) a.setAttribute('href', '/checkout?term=' + encodeURIComponent(id));
    });
    $$('[data-price]').forEach(function (el) {
      var t = termMap[el.getAttribute('data-price')];
      if (t) el.textContent = t.priceLabel;
    });
  }

  /* ------------------------------------------------------------------- nav */

  function initNav() {
    var toggle = $('#navToggle');
    var nav = $('#siteNav');
    if (!toggle || !nav) return;
    function close() {
      nav.classList.remove('is-open');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-label', 'Open menu');
    }
    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    });
    $$('a', nav).forEach(function (a) { a.addEventListener('click', close); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    document.addEventListener('click', function (e) {
      if (!nav.classList.contains('is-open')) return;
      if (nav.contains(e.target) || toggle.contains(e.target)) return;
      close();
    });
  }

  /* ------------------------------------------------------------------- faq */

  function initFaq() {
    var items = $$('.faq-item');
    items.forEach(function (item) {
      item.addEventListener('toggle', function () {
        if (!item.open) return;
        items.forEach(function (other) { if (other !== item) other.open = false; });
      });
    });
  }

  /* ------------------------------------------------------------- hero demo */

  function initDemo() {
    var stage = $('#demoStage');
    if (!stage) return;
    var tabs = $$('.demo-tab');

    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        var mode = tab.getAttribute('data-demo-tab');
        tabs.forEach(function (t) {
          var on = t === tab;
          t.classList.toggle('is-active', on);
          t.setAttribute('aria-selected', String(on));
        });
        $$('[data-demo-panel]', stage).forEach(function (panel) {
          var on = panel.getAttribute('data-demo-panel') === mode;
          panel.hidden = !on;
          if (on) {
            panel.style.animation = 'none';
            void panel.offsetWidth;
            panel.style.animation = '';
          }
        });
      });
    });

    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;

    var cd = $('#demoCountdown');
    if (!cd) return;
    var pctEl = $('#demoPct');
    var barEl = $('#demoBar');
    var studyEl = $('#demoStudy');
    var videoEl = $('#demoVideo');
    var vbarEl = $('#demoVBar');
    var progEl = $('#demoProgressLabel');

    var remaining = 6 * 3600 + 42 * 60 + 18;
    var total = Math.round(remaining / 0.72);
    var elapsed = 0;
    var videoSec = 34 * 60 + 12;
    var videoTotal = 58 * 60 + 40;
    var baseStudy = 2 * 3600 + 8 * 60;

    function pad(n) { return String(n).padStart(2, '0'); }
    function fmt(s) { return pad(Math.floor(s / 3600)) + ':' + pad(Math.floor((s % 3600) / 60)) + ':' + pad(s % 60); }
    function fmtShort(s) { return pad(Math.floor(s / 60)) + ':' + pad(s % 60); }

    setInterval(function () {
      remaining = Math.max(0, remaining - 1);
      elapsed += 1;
      videoSec = Math.min(videoTotal, videoSec + 1);

      cd.textContent = fmt(remaining);
      var pct = Math.max(0, Math.round((remaining / total) * 100));
      if (pctEl) pctEl.textContent = pct + '%';
      if (barEl) barEl.style.width = pct + '%';

      var study = baseStudy + elapsed;
      if (studyEl) studyEl.textContent = Math.floor(study / 3600) + 'h ' + pad(Math.floor((study % 3600) / 60)) + 'm';

      if (videoEl) {
        videoEl.textContent = fmtShort(videoSec) + ' ';
        var em = document.createElement('em');
        em.textContent = '/ ' + fmtShort(videoTotal);
        videoEl.appendChild(em);
      }
      var vp = Math.round((videoSec / videoTotal) * 100);
      if (vbarEl) vbarEl.style.width = vp + '%';
      if (progEl) progEl.textContent = vp + '%';
    }, 1000);
  }

  /* ------------------------------------------------------------------ init */

  function ready() {
    initNav();
    initFaq();
    initDemo();
    $$('[data-year]').forEach(function (el) { el.textContent = String(new Date().getFullYear()); });
    $$('[data-support-email]').forEach(function (el) {
      if (el.tagName === 'A') {
        var addr = el.getAttribute('data-support-email') || 'shoryagaur2010@gmail.com';
        el.textContent = addr;
        el.setAttribute('href', 'mailto:' + addr);
      }
    });
    loadConfig().then(applyConfig);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
  else ready();

  window.sc = {
    api: api,
    loadConfig: loadConfig,
    applyConfig: applyConfig,
    rupees: rupees,
    mb: mb,
    copyText: copyText,
    wireCopy: wireCopy,
    $: $,
    $$: $$
  };
})();
