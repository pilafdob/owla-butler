// OWLA Butler site: the playable demo, tabs, tool filters and copy button.
// No tracking, no network requests. Without JavaScript every section still reads as a still page.
(function () {
  'use strict';
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, reduce.matches ? 0 : ms); }); };

  /* ---------- The playable demo ----------
     A simulation of OWLA's review flow. Each request touches its own part of the note,
     so accepted changes stay while the visitor tries the others. */
  var demo = document.querySelector('.demo');
  if (demo) {
    var $ = function (sel) { return demo.querySelector(sel); };
    var blocks = {};
    demo.querySelectorAll('[data-block]').forEach(function (b) { blocks[b.dataset.block] = b; });
    var asks = Array.prototype.slice.call(demo.querySelectorAll('[data-ask]'));
    var user = $('[data-user]'), reply = $('[data-reply]'), activity = $('[data-activity]');
    var review = $('[data-review]'), reviewPath = $('[data-review-path]'), reviewState = $('[data-review-state]');
    var raw = $('[data-raw-diff]'), diffBtn = $('[data-act="diff"]');
    var hint = $('[data-hint]'), status = demo.querySelector('[data-status]'), reset = demo.querySelector('[data-reset]');
    var tab = $('[data-path-tab]');

    var S = {
      budget: {
        prompt: 'Turn the budget into a table with a total row.',
        reply: 'I’ve set up a pending edit that turns the Budget section into a table with a <strong>Total</strong> row of 335. Your note changes only once you accept it.',
        tools: ['read note', 'propose edit'],
        state: 'Edited · awaiting review',
        accepted: 'Accepted · the table is in the note',
        blocks: ['budget'],
        diff: [['d', 'Gravel and edging: 180'], ['d', 'Plants: 95'], ['d', 'Rain barrel: 60'],
          ['a', '| Item | Cost |'], ['a', '| --- | ---: |'], ['a', '| Gravel and edging | 180 |'],
          ['a', '| Plants | 95 |'], ['a', '| Rain barrel | 60 |'], ['a', '| **Total** | **335** |']]
      },
      questions: {
        prompt: 'Make the open questions tasks I can tick off.',
        reply: 'I’ve staged an edit that turns both open questions into tasks. The wording stays the same; only the list markers change.',
        tools: ['read note', 'propose edit'],
        state: 'Edited · awaiting review',
        accepted: 'Accepted · the questions are tasks now',
        blocks: ['questions'],
        diff: [['d', '- Does lavender survive the shady end?'], ['d', '- Do we need a permit for the rain barrel?'],
          ['a', '- [ ] Does lavender survive the shady end?'], ['a', '- [ ] Do we need a permit for the rain barrel?']]
      },
      path: {
        prompt: 'Rename this note to Herb Bed and move it to Garden.',
        reply: 'I’ve staged a rename and a move to <code>Garden/Herb Bed.md</code>. The file stays where it is until you accept.',
        tools: ['list vault paths', 'propose organization'],
        state: 'Move and rename · awaiting review',
        accepted: 'Accepted · moved and renamed',
        blocks: ['path', 'title'],
        diff: [['d', 'Projects/Garden Redesign.md'], ['a', 'Garden/Herb Bed.md']]
      }
    };
    var done = {};
    var pending = null;
    var run = 0;

    var notePath = function () { return done.path ? 'Garden/Herb Bed.md' : 'Projects/Garden Redesign.md'; };
    var setBlocks = function (key, state) {
      S[key].blocks.forEach(function (b) {
        if (state) blocks[b].dataset.state = state; else delete blocks[b].dataset.state;
      });
    };
    var setAsks = function () {
      asks.forEach(function (a) {
        var k = a.dataset.ask;
        a.disabled = !!pending || !!done[k];
        a.toggleAttribute('data-done', !!done[k]);
      });
      hint.textContent = pending ? 'Accept or decline pending changes to continue…'
        : Object.keys(done).length === asks.length ? 'All three changes are in the note.' : 'Pick a request for OWLA.';
      reset.hidden = !Object.keys(done).length && pending === 'budget';
    };
    var renderDiff = function (key) {
      raw.textContent = '';
      S[key].diff.forEach(function (l) {
        var span = document.createElement('span');
        span.className = l[0];
        span.textContent = (l[0] === 'd' ? '- ' : '+ ') + l[1] + '\n';
        raw.appendChild(span);
      });
    };
    var showReview = function (key) {
      review.hidden = false;
      review.removeAttribute('data-done');
      reviewPath.textContent = notePath();
      reviewState.textContent = S[key].state;
      raw.hidden = true;
      diffBtn.setAttribute('aria-expanded', 'false');
      diffBtn.textContent = 'View diff';
      renderDiff(key);
    };

    var ask = async function (key) {
      var my = ++run;
      pending = key;
      asks.forEach(function (a) { a.setAttribute('aria-pressed', String(a.dataset.ask === key)); });
      setAsks();
      user.textContent = S[key].prompt;
      reply.textContent = '';
      reply.classList.add('caret');
      activity.textContent = '';
      review.hidden = true;
      status.textContent = 'OWLA is working on: ' + S[key].prompt;
      for (var i = 0; i < S[key].tools.length; i++) {
        await wait(380);
        if (my !== run) return;
        var t = document.createElement('span');
        t.textContent = 'Using ' + S[key].tools[i] + '…';
        activity.appendChild(t);
      }
      await wait(260);
      // Stream the reply word by word, as the real sidebar does.
      var tmp = document.createElement('div');
      tmp.innerHTML = S[key].reply;
      var words = tmp.innerHTML.split(/(\s+)/);
      var shown = '';
      for (var w = 0; w < words.length; w++) {
        shown += words[w];
        if (!reduce.matches && w % 2 === 0) {
          reply.innerHTML = shown;
          await wait(26);
          if (my !== run) return;
        }
      }
      reply.innerHTML = S[key].reply;
      reply.classList.remove('caret');
      await wait(180);
      if (my !== run) return;
      setBlocks(key, 'staged');
      showReview(key);
      status.textContent = 'OWLA proposed a change. It is highlighted in the note: press Accept or Decline.';
    };

    var decide = function (accept) {
      if (!pending) return;
      var key = pending;
      pending = null;
      if (accept) {
        done[key] = true;
        setBlocks(key, 'accepted');
        if (key === 'path') tab.textContent = 'Herb Bed';
        reviewPath.textContent = notePath();
        reviewState.textContent = S[key].accepted;
        status.textContent = 'Accepted. The note keeps the change.';
      } else {
        setBlocks(key, null);
        reviewState.textContent = 'Declined · back to the snapshot';
        status.textContent = 'Declined. The note is back to its snapshot.';
      }
      review.setAttribute('data-done', '');
      raw.hidden = true;
      setAsks();
      var next = asks.filter(function (a) { return !a.disabled; })[0];
      if (next && demo.contains(document.activeElement)) next.focus();
    };

    var start = function () {
      run++;
      done = {};
      Object.keys(blocks).forEach(function (b) { delete blocks[b].dataset.state; });
      tab.textContent = 'Garden Redesign';
      pending = 'budget';
      setBlocks('budget', 'staged');
      user.textContent = S.budget.prompt;
      reply.innerHTML = S.budget.reply;
      reply.classList.remove('caret');
      activity.innerHTML = '<span>Using read note…</span> <span>Using propose edit…</span>';
      asks.forEach(function (a) { a.setAttribute('aria-pressed', String(a.dataset.ask === 'budget')); });
      showReview('budget');
      setAsks();
      status.textContent = 'Press Accept or Decline, then pick another request.';
    };

    demo.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b || !demo.contains(b)) return;
      if (b.dataset.ask && !b.disabled) ask(b.dataset.ask);
      else if (b.dataset.act === 'accept') decide(true);
      else if (b.dataset.act === 'decline') decide(false);
      else if (b.dataset.act === 'diff') {
        raw.hidden = !raw.hidden;
        b.setAttribute('aria-expanded', String(!raw.hidden));
        b.textContent = raw.hidden ? 'View diff' : 'Hide diff';
      } else if (b.hasAttribute('data-reset')) { start(); asks[0].focus(); }
    });
    start();
    demo.dataset.ready = 'true';
  }

  /* ---------- Tabs (providers and feature tour) ----------
     Roving tabindex, selection follows focus, panels found by aria-labelledby. */
  document.querySelectorAll('[role="tablist"]').forEach(function (list) {
    var tabs = Array.prototype.slice.call(list.querySelectorAll('[role="tab"]'));
    var panelFor = function (t) { return document.querySelector('[role="tabpanel"][aria-labelledby="' + t.id + '"]'); };
    var select = function (t, focus) {
      tabs.forEach(function (x) {
        var on = x === t;
        x.setAttribute('aria-selected', String(on));
        x.tabIndex = on ? 0 : -1;
        var p = panelFor(x);
        if (!p) return;
        p.hidden = !on;
        if (on) p.setAttribute('tabindex', p.querySelector('a, button, video, [tabindex]') ? '-1' : '0');
        if (!on) p.querySelectorAll('video').forEach(function (v) { v.pause(); });
      });
      if (focus) t.focus();
      t.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' });
    };
    list.addEventListener('click', function (e) {
      var t = e.target.closest('[role="tab"]');
      if (t) select(t, false);
    });
    list.addEventListener('keydown', function (e) {
      var i = tabs.indexOf(document.activeElement);
      if (i < 0) return;
      var vertical = getComputedStyle(list).flexDirection === 'column';
      var next = { ArrowRight: 1, ArrowLeft: -1, Home: 'first', End: 'last' };
      if (vertical) { next.ArrowDown = 1; next.ArrowUp = -1; }
      var m = next[e.key];
      if (m === undefined) return;
      e.preventDefault();
      var j = m === 'first' ? 0 : m === 'last' ? tabs.length - 1 : (i + m + tabs.length) % tabs.length;
      select(tabs[j], true);
    });
  });

  /* ---------- Tool filters ---------- */
  var filters = Array.prototype.slice.call(document.querySelectorAll('[data-filter]'));
  if (filters.length) {
    var tools = Array.prototype.slice.call(document.querySelectorAll('.tool[data-kind]'));
    var groups = document.querySelectorAll('[data-group]');
    var fstatus = document.querySelector('[data-filter-status]');
    var count = function (k) { return tools.filter(function (t) { return k === 'all' || t.dataset.kind === k; }).length; };
    document.querySelectorAll('[data-count]').forEach(function (n) { n.textContent = count(n.dataset.count); });
    var apply = function (k) {
      filters.forEach(function (f) { f.setAttribute('aria-pressed', String(f.dataset.filter === k)); });
      tools.forEach(function (t) { t.hidden = !(k === 'all' || t.dataset.kind === k); });
      groups.forEach(function (g) { g.hidden = !g.querySelector('.tool:not([hidden])'); });
      fstatus.textContent = 'Showing ' + count(k) + ' tools.';
    };
    filters.forEach(function (f) { f.addEventListener('click', function () { apply(f.dataset.filter); }); });
  }

  /* ---------- Copy button ---------- */
  var timers = new WeakMap();
  document.querySelectorAll('[data-copy]').forEach(function (button) {
    var tip = button.nextElementSibling;
    var report = function (ok) {
      clearTimeout(timers.get(button));
      button.removeAttribute('data-copied');
      tip.textContent = '';
      if (ok) button.setAttribute('data-copied', '');
      requestAnimationFrame(function () { tip.textContent = ok ? 'Copied' : 'Copy failed'; });
      timers.set(button, setTimeout(function () { button.removeAttribute('data-copied'); tip.textContent = ''; }, 2000));
    };
    button.addEventListener('click', function () {
      var text = document.getElementById(button.dataset.copy).innerText.trim();
      if (!navigator.clipboard) { report(false); return; }
      navigator.clipboard.writeText(text).then(function () { report(true); }, function () { report(false); });
    });
  });
})();
