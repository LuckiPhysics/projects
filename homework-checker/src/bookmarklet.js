// "Check Homework" bookmark. Runs on an OnCampus assignment-grading page.
// build.js turns this file into a javascript: link inside index.html (the "OnCampus bookmark" dialog).
//
// What it does:
//  1. Opens Homework Checker (the GitHub Pages copy) in a tab called "hwchecker".
//  2. Clicks More > Download all files for you, but catches the download instead of saving it.
//     (If it can't find the menu, it asks you to click it yourself.)
//  3. Fetches that zip with your OnCampus sign-in and hands it to the Homework Checker tab with
//     postMessage. The files go straight from one tab to the other in your browser and are never uploaded.
(function () {
  var CHECKER = 'https://luckiphysics.github.io/projects/homework-checker/';
  var ORIGIN = 'https://luckiphysics.github.io';
  var MATCH = /DBDownload\.aspx/i;

  if (!/(^|\.)myschoolapp\.com$/i.test(location.hostname)) {
    alert('Open the assignment in OnCampus first (the page with "Download all files"), then click this bookmark.');
    return;
  }
  if (window.__hcRunning) return;
  window.__hcRunning = true;

  // ---- little status box in the corner of the OnCampus page ----
  var box = document.createElement('div');
  box.style.cssText = 'position:fixed;top:12px;right:12px;z-index:2147483647;background:#fff;color:#222;' +
    'border:2px solid #7a1f2b;border-radius:10px;padding:12px 14px;font:14px/1.4 system-ui,sans-serif;' +
    'box-shadow:0 6px 24px rgba(0,0,0,.25);max-width:340px';
  var msg = document.createElement('div');
  var btn = document.createElement('button');
  btn.textContent = 'Open Homework Checker';
  btn.style.cssText = 'display:none;margin-top:8px;padding:6px 10px;border:1px solid #7a1f2b;border-radius:6px;background:#7a1f2b;color:#fff;cursor:pointer;font:inherit';
  var x = document.createElement('span');
  x.textContent = '×';
  x.title = 'Close';
  x.style.cssText = 'float:right;margin-left:10px;cursor:pointer;font-size:18px;line-height:1;color:#888';
  box.appendChild(x); box.appendChild(msg); box.appendChild(btn);
  document.body.appendChild(box);
  msg.style.whiteSpace = 'pre-line';
  // Status shows here AND on the Homework Checker tab (that's the tab you're looking at while it works)
  var lastStatus = '';
  function say(t) { msg.textContent = t; lastStatus = t; tell(t); }
  function tell(t) {
    if (!w || !ready || sent) return;
    try { w.postMessage({ type: 'hc-status', text: t }, ORIGIN); } catch (e) {}
  }
  var tick;
  function clock(t0) { var s = Math.round((Date.now() - t0) / 1000); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  var boxTimer;
  function finish(t, ms) { say(t); clearTimeout(boxTimer); boxTimer = setTimeout(close, ms || 4000); }
  function close() { clearInterval(tick); stopHooks(); window.removeEventListener('message', onMsg); box.remove(); window.__hcRunning = false; }
  x.onclick = function () { if (!sent) tell('Stopped on the OnCampus tab. Click the bookmark there to try again.'); close(); };

  // ---- open the checker tab now, while the click still counts as "you clicked" (avoids the pop-up blocker) ----
  var url = CHECKER + '?oncampus=' + Date.now();
  var w = null, ready = false, zip = null, sent = false, name = assignmentName();
  function openChecker() { w = window.open(url, 'hwchecker'); return w; }
  openChecker();
  btn.onclick = function () { btn.style.display = 'none'; ready = false; openChecker(); };
  if (!w) { btn.style.display = 'inline-block'; }

  function onMsg(e) {
    if (e.origin !== ORIGIN || !e.data || e.data.type !== 'hc-ready') return;
    if (w && e.source !== w) return;
    if (!w) w = e.source;
    ready = true;
    tell(lastStatus);
    send();
  }
  window.addEventListener('message', onMsg);

  function send() {
    if (!ready || !zip || sent || !w) return;
    sent = true;
    try {
      w.postMessage({ type: 'hc-zip', name: name, blob: zip }, ORIGIN);
      finish('Sent to Homework Checker. Switch to that tab.');
    } catch (err) {
      sent = false;
      finish('Could not send the files to Homework Checker (' + err.message + '). Use Download all files instead.', 10000);
    }
  }

  function assignmentName() {
    var h = document.querySelector('h1, h2, .bb-page-heading');
    var t = (h && h.textContent || document.title || '').replace(/\s+/g, ' ').replace(/^.*Assignments\s*>\s*/i, '').trim();
    return (t || 'Assignment').slice(0, 120);
  }

  // ---- catch the "Download all files" request instead of letting it save a file ----
  var undo = [];
  function stopHooks() { while (undo.length) { try { undo.pop()(); } catch (e) {} } }
  var caught = false;
  function got(u) {
    if (caught) return;
    caught = true;
    stopHooks();
    fetchZip(new URL(u, location.href).href);
  }
  // a) page navigates to the download (location.href = ..., link click, form submit)
  if (window.navigation && navigation.addEventListener) {
    var nav = function (e) {
      if (e.destination && MATCH.test(e.destination.url)) { if (e.cancelable) e.preventDefault(); got(e.destination.url); }
    };
    navigation.addEventListener('navigate', nav);
    undo.push(function () { navigation.removeEventListener('navigate', nav); });
  }
  // b) page opens the download in a new window
  var realOpen = window.open;
  window.open = function (u) {
    if (u && MATCH.test(String(u))) { got(String(u)); return null; }
    return realOpen.apply(window, arguments);
  };
  undo.push(function () { window.open = realOpen; });
  // c) page loads the download in a hidden iframe
  var mo = new MutationObserver(function (list) {
    list.forEach(function (m) {
      var nodes = m.type === 'attributes' ? [m.target] : Array.prototype.slice.call(m.addedNodes);
      nodes.forEach(function (n) {
        if (n.tagName === 'IFRAME' && n.src && MATCH.test(n.src)) { var s = n.src; n.remove(); got(s); }
      });
    });
  });
  mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
  undo.push(function () { mo.disconnect(); });
  // d) page requests it with fetch / XMLHttpRequest
  var realXhrOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, u) {
    if (u && MATCH.test(String(u))) got(String(u));
    return realXhrOpen.apply(this, arguments);
  };
  undo.push(function () { XMLHttpRequest.prototype.open = realXhrOpen; });
  var realFetch = window.fetch;
  window.fetch = function (r) {
    var u = typeof r === 'string' ? r : r && r.url;
    if (u && MATCH.test(u)) got(u);
    return realFetch.apply(window, arguments);
  };
  undo.push(function () { window.fetch = realFetch; });

  // ---- click More > Download all files ----
  function textOf(el) { return (el.textContent || '').replace(/[^A-Za-z ]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function visible(el) { return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length); }
  function findByText(re, sel) {
    var els = document.querySelectorAll(sel), best = null;
    for (var i = 0; i < els.length; i++) {
      if (re.test(textOf(els[i])) && visible(els[i])) best = els[i];   // last match = deepest/most recent menu
    }
    return best;
  }
  var DL = /^Download all files$/i;
  say('Getting the files from OnCampus…');
  var item = findByText(DL, 'a, button, li, [role=menuitem]');
  if (!item) {
    var more = findByText(/^More$/i, 'button, a, [role=button]');
    if (more) more.click();
  }
  var tries = 0;
  (function clickItem() {
    if (caught) return;
    item = item || findByText(DL, 'a, button, li, [role=menuitem]');
    if (item) { item.click(); setTimeout(waitOrAsk, 1500); return; }
    if (++tries < 15) return setTimeout(clickItem, 200);
    waitOrAsk();
  })();
  function waitOrAsk() {
    if (caught) return;
    say('Now click More ▸ Download all files on the OnCampus page. The files will go to Homework Checker instead of your Downloads folder.');
    boxTimer = setTimeout(function () { if (!caught) finish('Stopped waiting. Click the bookmark again to retry.', 5000); }, 120000);
  }

  // ---- fetch the zip with your OnCampus sign-in ----
  function fetchZip(u) {
    clearTimeout(boxTimer);
    // OnCampus builds the zip before it sends anything, which can take a while for a big assignment
    var t0 = Date.now();
    function packing() { say('OnCampus is packing up the files… ' + clock(t0) + '\nBig assignments can take a minute or two. It’s still working.'); }
    packing();
    tick = setInterval(packing, 1000);
    realFetch.call(window, u, { credentials: 'include' }).then(function (r) {
      clearInterval(tick);
      if (!r.ok) throw new Error('OnCampus said ' + r.status);
      var total = +r.headers.get('Content-Length') || 0;
      if (!r.body || !r.body.getReader) return r.blob();
      var reader = r.body.getReader(), parts = [], n = 0;
      return (function pump() {
        return reader.read().then(function (res) {
          if (res.done) return new Blob(parts, { type: 'application/zip' });
          parts.push(res.value); n += res.value.length;
          say('Downloading the files into your browser… ' + (n / 1e6).toFixed(1) +
            (total ? ' of ' + (total / 1e6).toFixed(1) : '') + ' MB');
          return pump();
        });
      })();
    }).then(function (b) {
      zip = b;
      if (!w || w.closed) { btn.style.display = 'inline-block'; say('Files ready. Click below to open Homework Checker.'); return; }
      say('Files ready. Waiting for Homework Checker to open…');
      send();
      setTimeout(function () {
        if (!sent) { btn.style.display = 'inline-block'; say('Homework Checker didn’t answer. Click below to open it again.'); }
      }, 15000);
    }).catch(function (err) {
      clearInterval(tick);
      finish('Could not get the files: ' + err.message + '. Use Download all files instead.', 10000);
    });
  }
})();
