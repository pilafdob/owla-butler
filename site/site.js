// OWLA Butler site: the walkthrough and playable demo, tabs, tool filters, version history and copy button.
// No tracking, no network requests. Without JavaScript every section still reads as a still page.
(function () {
  'use strict';
  var root = document.documentElement;
  var osReduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  // One source of truth for motion: the attribute the head script set, which the motion button changes.
  var reduce = { get matches() { return root.dataset.motion === 'reduce'; } };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, reduce.matches ? 0 : ms); }); };

  /* ---------- Motion button ----------
     Follows the system setting until pressed; a press is stored in this browser. */
  var motionBtn = document.querySelector('[data-motion-toggle]');
  var showMotion = function () { if (motionBtn) motionBtn.setAttribute('aria-pressed', String(reduce.matches)); };
  if (motionBtn) {
    showMotion();
    motionBtn.addEventListener('click', function () {
      var next = reduce.matches ? 'full' : 'reduce';
      root.dataset.motion = next;
      // A choice that matches the system setting is not stored, so the page keeps following the system.
      try { if ((next === 'reduce') === osReduce.matches) localStorage.removeItem('owla-motion'); else localStorage.setItem('owla-motion', next); } catch (e) {}
      showMotion();
      document.dispatchEvent(new CustomEvent('owla-motion'));
    });
    osReduce.addEventListener('change', function () {
      var stored = null;
      try { stored = localStorage.getItem('owla-motion'); } catch (e) {}
      if (stored) return;
      root.dataset.motion = osReduce.matches ? 'reduce' : 'full';
      showMotion();
      document.dispatchEvent(new CustomEvent('owla-motion'));
    });
  }

  /* ---------- The walkthrough and the playable demo ----------
     A simulation of OWLA 5.0's review flow. The scroll position picks a scripted scene;
     the last scene hands the window over. Each request touches its own part of the note,
     so accepted changes stay while the visitor tries the others. */
  var demo = document.querySelector('.demo');
  if (demo) {
    var $ = function (sel) { return demo.querySelector(sel); };
    var blocks = {};
    demo.querySelectorAll('[data-block]').forEach(function (b) { blocks[b.dataset.block] = b; });
    var asks = Array.prototype.slice.call(demo.querySelectorAll('[data-ask]'));
    var user = $('[data-user]'), home = $('[data-home]'), reply = $('[data-reply]'), activity = $('[data-activity]'), activityLabel = $('[data-activity-label]');
    var summary = $('[data-card-summary]');
    var stream = $('[data-stream]'), elapsed = $('[data-elapsed]'), send = $('[data-send]');
    var card = $('[data-card]'), cardTitle = $('[data-card-title]'), pill = $('[data-pill]'), cardPath = $('[data-card-path]');
    var cardReason = $('[data-card-reason]'), wdiff = $('[data-wdiff]'), actions = $('[data-actions]');
    var row = $('[data-row]'), rowPath = $('[data-row-path]'), rowPill = $('[data-row-pill]'), rowStatus = $('[data-row-status]'), undoBtn = $('[data-act="undo"]');
    var raw = $('[data-raw-diff]'), diffBtn = $('[data-act="diff"]');
    var status = demo.querySelector('[data-status]'), reset = demo.querySelector('[data-reset]');
    var tab = $('[data-path-tab]');
    var typed = $('[data-typed]'), ph = $('[data-ph]');
    var problem = $('[data-card-problem]'), scratch = $('[data-scratch]');
    // What the note's own text was when the card was proposed and when the last edit was accepted.
    var atProposal = '', atAccept = '';
    var FRESH = 'The note changed since this proposal. Ask for a fresh edit; your newer text was preserved.';

    // Word diffs as OWLA 5.0 builds them (diffLines, then diffWordsWithSpace), with its word counts.
    var S = {
      budget: {
        prompt: 'Turn the budget into a table with a total row.',
        reply: 'I turned the Budget section into a table and added a <strong>Total</strong> row of 335.',
        summary: 'Replaces the three budget lines with a table and adds a total of 335.',
        tools: ['read note', 'propose edit'],
        reason: 'Budget as a table with a total row',
        words: '+24 −3 words',
        blocks: ['budget'],
        parts: [['a', '| Item | Cost |\n| --- | ---: |\n| '], ['s', 'Gravel and edging'], ['d', ':'], ['s', ' '], ['a', '| '], ['s', '180'], ['a', ' |'], ['s', '\n'], ['a', '| '], ['s', 'Plants'], ['d', ':'], ['s', ' '], ['a', '| '], ['s', '95'], ['a', ' |'], ['s', '\n'], ['a', '| '], ['s', 'Rain barrel'], ['d', ':'], ['s', ' '], ['a', '| '], ['s', '60'], ['a', ' |'], ['s', '\n'], ['a', '| **Total** | **335** |']],
        diff: [['d', 'Gravel and edging: 180'], ['d', 'Plants: 95'], ['d', 'Rain barrel: 60'],
          ['a', '| Item | Cost |'], ['a', '| --- | ---: |'], ['a', '| Gravel and edging | 180 |'],
          ['a', '| Plants | 95 |'], ['a', '| Rain barrel | 60 |'], ['a', '| **Total** | **335** |']]
      },
      questions: {
        prompt: 'Make the open questions tasks I can tick off.',
        reply: 'I turned both open questions into tasks. The wording is the same; only the list markers change.',
        summary: 'Turns the two open questions into unchecked tasks.',
        tools: ['read note', 'propose edit'],
        reason: 'Open questions as tasks',
        words: '+4 −0 words',
        blocks: ['questions'],
        parts: [['s', '- '], ['a', '[ ] '], ['s', 'Does lavender survive the shady end?\n- '], ['a', '[ ] '], ['s', 'Do we need a permit for the rain barrel?']],
        diff: [['d', '- Does lavender survive the shady end?'], ['d', '- Do we need a permit for the rain barrel?'],
          ['a', '- [ ] Does lavender survive the shady end?'], ['a', '- [ ] Do we need a permit for the rain barrel?']]
      },
      path: {
        prompt: 'Rename this note to Herb Bed and move it to Garden.',
        reply: 'I renamed the note to Herb Bed and moved it to <code>Garden/Herb Bed.md</code>.',
        tools: ['list vault paths', 'propose organization'],
        reason: 'Rename to Herb Bed and move it into Garden',
        org: true,
        blocks: ['path', 'title'],
        diff: [['d', 'Projects/Garden Redesign.md'], ['a', 'Garden/Herb Bed.md']]
      }
    };
    var done = {}, pending = null, last = null, run = 0, timer = 0;

    var notePath = function () { return done.path ? 'Garden/Herb Bed.md' : 'Projects/Garden Redesign.md'; };
    var setBlocks = function (key, state) {
      S[key].blocks.forEach(function (b) { if (state) blocks[b].dataset.state = state; else delete blocks[b].dataset.state; });
    };
    var stopTimer = function () { clearInterval(timer); timer = 0; };
    var startTimer = function () {
      stopTimer();
      var t0 = Date.now();
      var tick = function () {
        var s = Math.floor((Date.now() - t0) / 1000);
        elapsed.textContent = (reply.textContent ? 'Writing' : 'Thinking') + ' · ' + s + ' s';
      };
      tick();
      timer = setInterval(tick, 250);
    };
    var setSend = function (busy) { send.classList.toggle('is-stop', busy); };
    var clearThread = function () {
      [user, stream, activity, reply, card, row].forEach(function (el) { el.hidden = true; });
      home.hidden = false;
      user.classList.remove('rise');
      card.classList.remove('rise');
      row.classList.remove('rise');
      reply.textContent = '';
      typed.textContent = '';
      ph.hidden = false;
      raw.hidden = true;
      stopTimer();
      setSend(false);
    };
    var renderDiff = function (key) {
      raw.textContent = '';
      S[key].diff.forEach(function (l) {
        var span = document.createElement('span');
        span.className = l[0];
        span.textContent = (l[0] === 'd' ? '- ' : '+ ') + l[1] + '\n';
        raw.appendChild(span);
      });
      wdiff.textContent = '';
      (S[key].parts || []).forEach(function (p) {
        var el = p[0] === 's' ? document.createTextNode(p[1]) : document.createElement(p[0] === 'a' ? 'ins' : 'del');
        if (p[0] !== 's') el.textContent = p[1];
        wdiff.appendChild(el);
      });
      if (S[key].words) wdiff.setAttribute('aria-label', 'Changes: ' + S[key].words); else wdiff.removeAttribute('aria-label');
    };
    var showCard = function (key) {
      var org = !!S[key].org;
      card.hidden = false;
      row.hidden = true;
      card.dataset.state = org ? 'org' : 'pending';
      // As in OWLA 5.0 the card is named by its note; the folder shows under the name.
      var path = notePath(), slash = path.lastIndexOf('/');
      cardTitle.textContent = org ? 'Organization proposal' : path.slice(slash + 1);
      pill.hidden = org;
      pill.textContent = 'Pending';
      cardPath.textContent = org ? 'Projects/Garden Redesign.md → Garden/Herb Bed.md' : path.slice(0, slash);
      cardReason.textContent = S[key].reason;
      summary.textContent = '';
      summary.hidden = true;
      actions.hidden = false;
      problem.hidden = true;
      atProposal = scratch ? scratch.textContent : '';
      raw.hidden = true;
      diffBtn.setAttribute('aria-expanded', 'false');
      diffBtn.textContent = 'View diff';
      renderDiff(key);
    };
    var showRow = function (key, state) {
      var org = !!S[key].org;
      card.hidden = true;
      row.hidden = false;
      row.dataset.state = state;
      rowPath.textContent = notePath();
      rowPill.textContent = { applied: 'Applied', declined: 'Declined', undone: 'Undone' }[state];
      // The pill names the state; the line adds only the word count of an accepted edit.
      rowStatus.textContent = state === 'applied' ? (org ? 'Moved' : S[key].words) : '';
      undoBtn.hidden = !(state === 'applied' && !org);
    };
    var fillStatic = function (key) {
      user.textContent = S[key].prompt;
      user.hidden = false;
      home.hidden = true;
      activityLabel.textContent = 'Sources & activity';
      activity.hidden = false;
      reply.innerHTML = S[key].reply;
      reply.hidden = false;
    };
    var setAsks = function () {
      asks.forEach(function (a) {
        var k = a.dataset.ask;
        a.disabled = !!pending || !!done[k];
        a.toggleAttribute('data-done', !!done[k]);
      });
      ph.textContent = pending ? 'Accept or decline pending changes to continue…' : 'Ask about your note, or paste a screenshot…';
      reset.hidden = Object.keys(done).length <= 1 && !pending && done.budget;
    };
    var resetNote = function () {
      Object.keys(blocks).forEach(function (b) { delete blocks[b].dataset.state; });
      tab.textContent = 'Garden Redesign';
      if (scratch) scratch.textContent = '';
      done = {};
      pending = null;
      delete demo.dataset.focus;
    };

    var typeInto = async function (text, my) {
      typed.textContent = '';
      ph.hidden = true;
      if (reduce.matches) { typed.textContent = text; return true; }
      for (var c = 1; c <= text.length; c += 2) {
        typed.textContent = text.slice(0, c);
        await wait(22);
        if (my !== run) return false;
      }
      typed.textContent = text;
      return true;
    };
    var work = async function (key, my) {
      typed.textContent = '';
      ph.hidden = false;
      user.textContent = S[key].prompt;
      user.hidden = false;
      home.hidden = true;
      user.classList.add('rise');
      stream.hidden = false;
      setSend(true);
      startTimer();
      // Tool calls collect in a folded "Working" line while the reply runs.
      activityLabel.textContent = 'Working';
      await wait(700);
      if (my !== run) return false;
      activity.hidden = false;
      await wait(700 * S[key].tools.length);
      return my === run;
    };
    /* The reply streams in short chunks that come into focus (Ink settle); while it streams, the
       staged lines appear in the note as a read-only preview. Once settled, the chunks merge
       back into plain text. */
    var write = async function (key, my) {
      var live = S[key].blocks.map(function (b) { return blocks[b]; }).filter(function (b) { return b.querySelector('.b-live'); });
      var lines = [];
      live.forEach(function (b) {
        b.dataset.state = 'live';
        b.querySelectorAll('.n-src').forEach(function (l) { l.classList.remove('on'); lines.push(l); });
      });
      reply.hidden = false;
      reply.textContent = '';
      var tmp = document.createElement('div');
      tmp.innerHTML = S[key].reply;
      var chunks = tmp.textContent.match(/\S+(\s+\S+){0,2}\s*/g) || [];
      var steps = Math.max(chunks.length, lines.length);
      for (var i = 0; i < steps; i++) {
        if (chunks[i]) {
          var c = document.createElement('span');
          c.className = 'chunk';
          c.textContent = chunks[i];
          reply.appendChild(c);
        }
        if (lines[i]) lines[i].classList.add('on');
        if (!reduce.matches) {
          await wait(190);
          if (my !== run) return false;
        }
      }
      lines.forEach(function (l) { l.classList.add('on'); });
      if (!reduce.matches) { await wait(450); if (my !== run) return false; }
      reply.innerHTML = S[key].reply;
      stopTimer();
      stream.hidden = true;
      activityLabel.textContent = 'Sources & activity';
      setSend(false);
      return true;
    };
    // Smart Assist's one-line summary arrives a moment after the card.
    var summarize = async function (key, my) {
      if (!S[key].summary) return;
      if (!reduce.matches) { await wait(900); if (my !== run) return; }
      summary.textContent = S[key].summary;
      summary.hidden = false;
    };

    /* Scripted scenes, chosen by scroll. Each one draws its whole state, so scrolling back works. */
    var scene = async function (name) {
      var my = ++run;
      demo.dataset.scene = name;
      resetNote();
      clearThread();
      asks.forEach(function (a) { a.setAttribute('aria-pressed', String(a.dataset.ask === 'budget')); });
      if (name === 'ask') {
        await wait(300);
        if (my === run) await typeInto(S.budget.prompt, my);
      } else if (name === 'work') {
        if (await work('budget', my)) {
          await wait(300);
          if (my === run && !reduce.matches) await write('budget', my);
          if (reduce.matches && my === run) {
            // A still of the same moment: the reply half written, the preview already in the note.
            stopTimer();
            elapsed.textContent = 'Writing · 4 s';
            reply.hidden = false;
            reply.textContent = 'I turned the Budget section into a table…';
            blocks.budget.dataset.state = 'live';
            blocks.budget.querySelectorAll('.n-src').forEach(function (l) { l.classList.add('on'); });
          }
        }
      } else if (name === 'staged' || name === 'decided') {
        fillStatic('budget');
        setBlocks('budget', name === 'staged' ? 'staged' : 'accepted');
        if (name === 'staged') { showCard('budget'); summary.textContent = S.budget.summary; summary.hidden = false; }
        else showRow('budget', 'applied');
      } else if (name === 'play') {
        fillStatic('budget');
        done.budget = true;
        last = 'budget';
        setBlocks('budget', 'accepted');
        showRow('budget', 'applied');
        setAsks();
        status.textContent = 'Your turn: pick a request under the composer.';
      }
    };

    /* Play: the visitor's own requests. */
    var ask = async function (key) {
      var my = ++run;
      pending = key;
      last = key;
      demo.dataset.focus = key;
      asks.forEach(function (a) { a.setAttribute('aria-pressed', String(a.dataset.ask === key)); });
      setAsks();
      clearThread();
      status.textContent = 'OWLA is working on: ' + S[key].prompt;
      if (!await typeInto(S[key].prompt, my)) return;
      await wait(250);
      if (my !== run || !await work(key, my)) return;
      await wait(400);
      if (my !== run || !await write(key, my)) return;
      await wait(200);
      if (my !== run) return;
      setBlocks(key, 'staged');
      showCard(key);
      card.classList.add('rise');
      summarize(key, my);
      status.textContent = 'OWLA proposed a change. It is highlighted in the note: press Accept or Decline.';
    };

    var decide = function (accept) {
      var key = pending || (demo.dataset.scene !== 'play' ? 'budget' : null);
      if (!key) return;
      if (demo.dataset.scene !== 'play') { scrollToPlay(); return; }
      if (accept && (card.dataset.state === 'stale' || card.dataset.state === 'failed')) {
        // As in OWLA: the write checks the note first and refuses, keeping what the visitor typed.
        // The edit stays pending, so Decline still clears it.
        card.dataset.state = 'failed';
        pill.textContent = 'Failed';
        problem.textContent = FRESH;
        problem.hidden = false;
        status.textContent = 'Refused. The note changed after the proposal, so OWLA wrote nothing and kept your text. Decline it, then ask again for a fresh edit.';
        return;
      }
      pending = null;
      if (accept) {
        atAccept = scratch ? scratch.textContent : '';
        done[key] = true;
        setBlocks(key, 'accepted');
        if (key === 'path') tab.textContent = 'Herb Bed';
        showRow(key, 'applied');
        row.classList.add('rise');
        status.textContent = 'Accepted. The note keeps the change.';
      } else {
        setBlocks(key, null);
        showRow(key, 'declined');
        status.textContent = 'Declined. The note is back to its snapshot.';
      }
      setAsks();
      var next = asks.filter(function (a) { return !a.disabled; })[0];
      if (next && demo.contains(document.activeElement)) next.focus();
    };
    var undo = function () {
      var key = last;
      if (!key || !done[key] || S[key].org) return;
      if (scratch && scratch.textContent !== atAccept) { status.textContent = 'Undo refused: ' + FRESH; return; }
      done[key] = false;
      setBlocks(key, null);
      showRow(key, 'undone');
      setAsks();
      status.textContent = 'Undone. The note is back to the text before that edit.';
      var next = asks.filter(function (a) { return !a.disabled; })[0];
      if (next) next.focus();
    };

    // Typing in the note while an edit waits makes the card out of date; putting the text back clears it.
    if (scratch) scratch.addEventListener('input', function () {
      if (demo.dataset.scene !== 'play' || !pending || S[pending].org || card.hidden || card.dataset.state === 'failed') return;
      var stale = scratch.textContent !== atProposal;
      if ((card.dataset.state === 'stale') === stale) return;
      card.dataset.state = stale ? 'stale' : 'pending';
      pill.textContent = stale ? 'Out of date' : 'Pending';
      problem.textContent = 'The note changed after this edit was proposed.';
      problem.hidden = !stale;
      status.textContent = stale ? 'You changed the note, so the card is out of date. OWLA checks the note again before it writes anything.' : 'The note matches the proposal again, so the card is back to Pending.';
    });

    demo.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b || !demo.contains(b)) return;
      if (b.dataset.ask && !b.disabled) ask(b.dataset.ask);
      else if (b.dataset.act === 'accept') decide(true);
      else if (b.dataset.act === 'decline') decide(false);
      else if (b.dataset.act === 'undo') { if (demo.dataset.scene !== 'play') scrollToPlay(); else undo(); }
      else if (b.dataset.act === 'diff') {
        raw.hidden = !raw.hidden;
        b.setAttribute('aria-expanded', String(!raw.hidden));
        b.textContent = raw.hidden ? 'View diff' : 'Hide diff';
      } else if (b.hasAttribute('data-reset')) { scene('play'); asks[1].focus(); }
    });

    /* The scroll driver: the step crossing a line in the reading area is the active one.
       Wide screens read at mid-height; elsewhere the line sits in the band under the pinned window. */
    var steps = Array.prototype.slice.call(document.querySelectorAll('.walk-step'));
    var stage = document.querySelector('.walk-stage');
    var wide = window.matchMedia('(min-width: 1100px)');
    var current;
    var scrollToPlay = function () {
      var p = steps[steps.length - 1];
      if (p) p.scrollIntoView({ block: wide.matches ? 'center' : 'end', behavior: reduce.matches ? 'auto' : 'smooth' });
    };
    var pick = function () {
      var line = wide.matches ? innerHeight * 0.5 : stage.getBoundingClientRect().bottom + 60;
      // Above the first step the window shows the staged edit, so the first screen already shows a pending card.
      // (On narrow screens the first step sits right under the window, so it is active from the start.)
      var active = null;
      steps.forEach(function (s) { if (s.getBoundingClientRect().top <= line) active = s; });
      if (active === current && current !== undefined) return;
      if (current) current.classList.remove('is-active');
      current = active;
      if (active) active.classList.add('is-active');
      scene(active ? active.dataset.step : 'staged');
    };
    var queued = false;
    var onScroll = function () { if (queued) return; queued = true; requestAnimationFrame(function () { queued = false; pick(); }); };
    if (steps.length && stage) {
      root.dataset.walk = '';
      addEventListener('scroll', onScroll, { passive: true });
      addEventListener('resize', onScroll);
      pick();
    } else scene('play');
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
    // A cross-fade between panels where View Transitions exist; an instant swap elsewhere.
    // The tab the latest click asked for; the DOM catches up when the transition's callback runs.
    var wanted = tabs.filter(function (x) { return x.getAttribute('aria-selected') === 'true'; })[0];
    var change = function (t) {
      if (t === wanted) return;
      wanted = t;
      // Tabs switch instantly: they are pressed often, and a fade would only slow them down.
      select(t, false);
    };
    list.addEventListener('click', function (e) {
      var t = e.target.closest('[role="tab"]');
      if (t) change(t);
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
      tabs[j].focus();
      change(tabs[j]);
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
    filters.forEach(function (f) { f.addEventListener('click', function () { apply(f.dataset.filter); expand(); }); });
    // Phones see the first group and a button for the rest; a filter shows everything it matches.
    var wrap = document.querySelector('[data-tools-wrap]'), more = document.querySelector('[data-tools-more]');
    var expand = function () { if (wrap.classList.contains('is-collapsed')) { wrap.classList.remove('is-collapsed'); } };
    if (wrap && more) {
      wrap.classList.add('is-collapsed');
      more.addEventListener('click', function () {
        expand();
        var next = wrap.querySelectorAll('[data-group]')[1];
        var h = next && next.querySelector('h3');
        if (h) { h.tabIndex = -1; h.focus(); }
      });
    }
  }

  /* ---------- Section menu: close it once a section is chosen ---------- */
  var menu = document.getElementById('site-menu');
  if (menu) menu.addEventListener('click', function (e) {
    if (e.target.closest('a') && menu.matches(':popover-open')) menu.hidePopover();
  });

  /* ---------- Theme ----------
     Two states: dark (the default, nothing stored) and light (stored as 'light'). */
  var meta = document.querySelector('meta[name="color-scheme"]');
  var themeBtn = document.querySelector('[data-theme-toggle]');
  var applyTheme = function (light) {
    meta.content = light ? 'light' : 'dark';
    document.querySelector('meta[name="theme-color"]').content = light ? '#f6f6f6' : '#1b1b1b';
  };
  if (themeBtn) {
    applyTheme(meta.content === 'light');
    themeBtn.addEventListener('click', function () {
      var light = meta.content !== 'light';
      var go = function () { applyTheme(light); };
      go();
      try { if (light) localStorage.setItem('owla-theme', 'light'); else localStorage.removeItem('owla-theme'); } catch (e) {}
    });
    window.addEventListener('storage', function (e) { if (e.key === 'owla-theme') applyTheme(e.newValue === 'light'); });
  }

  /* ---------- The drawing runs one reply when it first comes into view ---------- */
  var sheet = document.querySelector('.sheet');
  var runBtn = document.querySelector('[data-run-sheet]');
  if (sheet && runBtn && 'IntersectionObserver' in window && !reduce.matches) {
    var anims = sheet.querySelectorAll('[data-anim]');
    var runSheet = function () { anims.forEach(function (a) { try { a.beginElement(); } catch (e) {} }); };
    runBtn.hidden = false;
    runBtn.addEventListener('click', runSheet);
    new IntersectionObserver(function (entries, obs) {
      if (entries[0].isIntersecting) { runSheet(); obs.disconnect(); }
    }, { threshold: 0.6 }).observe(sheet);
  }

  /* ---------- Native: the sample sidebar follows Obsidian's two appearance settings ----------
     Obsidian stores the accent as --accent-h, --accent-s and --accent-l; the theme derives the rest. */
  var obs = document.querySelector('[data-obs]');
  if (obs) {
    var baseBtns = Array.prototype.slice.call(document.querySelectorAll('[data-obs-base]'));
    var accentIn = document.querySelector('[data-obs-accent]'), accentReset = document.querySelector('[data-obs-reset]');
    var DEFAULT_ACCENT = accentIn.value;
    baseBtns.forEach(function (b) {
      b.addEventListener('click', function () {
        obs.classList.toggle('theme-dark', b.dataset.obsBase === 'dark');
        obs.classList.toggle('theme-light', b.dataset.obsBase === 'light');
        baseBtns.forEach(function (o) { o.setAttribute('aria-pressed', String(o === b)); });
      });
    });
    var setAccent = function (hex) {
      var r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, bl = parseInt(hex.slice(5, 7), 16) / 255;
      var max = Math.max(r, g, bl), min = Math.min(r, g, bl), l = (max + min) / 2, h = 0, sat = 0, d = max - min;
      if (d) {
        sat = d / (1 - Math.abs(2 * l - 1));
        h = max === r ? ((g - bl) / d) % 6 : max === g ? (bl - r) / d + 2 : (r - g) / d + 4;
        h = Math.round(h * 60 + 360) % 360;
      }
      if (hex.toLowerCase() === DEFAULT_ACCENT) { obs.style.removeProperty('--accent-h'); obs.style.removeProperty('--accent-s'); obs.style.removeProperty('--accent-l'); }
      else {
        obs.style.setProperty('--accent-h', String(h));
        obs.style.setProperty('--accent-s', Math.round(sat * 100) + '%');
        obs.style.setProperty('--accent-l', Math.round(l * 100) + '%');
      }
      accentReset.hidden = hex.toLowerCase() === DEFAULT_ACCENT;
    };
    // Start on the page's own scheme; after that the two settings are independent.
    if (document.querySelector('meta[name="color-scheme"]').content === 'light') baseBtns[1].click();
    accentIn.addEventListener('input', function () { setAccent(accentIn.value); });
    accentReset.addEventListener('click', function () { accentIn.value = DEFAULT_ACCENT; setAccent(DEFAULT_ACCENT); });
  }

  /* ---------- Version history: the day ruler ----------
     Built from each chapter's data-releases, so the list stays the single source.
     The chapter being read lights up its days; a click on a day goes to its chapter. */
  var ruler = document.querySelector('[data-ruler]');
  var eras = Array.prototype.slice.call(document.querySelectorAll('.era'));
  if (ruler && eras.length) {
    var DAY = 86400000, start = Date.UTC(2026, 10, 4), span = 41;
    var daysEl = ruler.querySelector('[data-ruler-days]');
    var nameEl = ruler.querySelector('[data-ruler-name]'), datesEl = ruler.querySelector('[data-ruler-dates]');
    var cols = [];
    for (var d = 0; d < span; d++) {
      var col = document.createElement('div');
      col.className = 'day';
      col.dataset.eras = '';
      daysEl.appendChild(col);
      cols.push(col);
    }
    var firstDay = {};
    eras.forEach(function (era) {
      var list = (era.dataset.releases || '').split(/\s+/).filter(Boolean);
      list.forEach(function (r) {
        var p = r.split(':'), day = Math.round((Date.parse(p[1] + 'T00:00:00Z') - start) / DAY);
        if (day < 0 || day >= span) return;
        var dot = document.createElement('i');
        dot.dataset.era = era.id;
        dot.title = p[0];
        // A withdrawn release is drawn struck through, in the diff's red for removed.
        if (p[2] === 'withdrawn') { dot.className = 'pulled'; dot.title = p[0] + ', withdrawn'; }
        cols[day].appendChild(dot);
        if (!(era.id in firstDay)) firstDay[era.id] = day;
      });
      if (!list.length) {
        // A chapter without a release yet: a hollow dot on the last day.
        var dot = document.createElement('i');
        dot.className = 'next';
        dot.dataset.era = era.id;
        cols[span - 1].appendChild(dot);
      }
    });
    var currentEra = null;
    var setEra = function (era) {
      if (era === currentEra) return;
      if (currentEra) currentEra.classList.remove('is-current');
      currentEra = era;
      era.classList.add('is-current');
      nameEl.textContent = era.querySelector('.era-v').textContent;
      datesEl.textContent = era.querySelector('.era-d').textContent;
      cols.forEach(function (c) { c.classList.toggle('is-era', !!c.querySelector('[data-era="' + era.id + '"]:not(.next)')); });
    };
    daysEl.addEventListener('click', function (e) {
      var col = e.target.closest('.day');
      if (!col) return;
      var dot = col.querySelector('i') || null;
      if (!dot) {
        // An empty day: go to the chapter of the nearest earlier release.
        for (var i = cols.indexOf(col); i >= 0 && !dot; i--) dot = cols[i].querySelector('i');
      }
      var era = dot && document.getElementById(dot.dataset.era);
      if (era) era.scrollIntoView({ behavior: reduce.matches ? 'auto' : 'smooth' });
    });
    var spy = function () {
      var line = ruler.getBoundingClientRect().bottom + 60;
      var pickEra = eras[0];
      eras.forEach(function (e) { if (e.getBoundingClientRect().top <= line) pickEra = e; });
      setEra(pickEra);
    };
    var spyQueued = false;
    addEventListener('scroll', function () { if (spyQueued) return; spyQueued = true; requestAnimationFrame(function () { spyQueued = false; spy(); }); }, { passive: true });
    ruler.hidden = false;
    root.dataset.history = '';
    spy();
  }

  /* ---------- The 5.0 composer specimen ----------
     Each time it comes into view its timer runs once, from 0 to 9 s, then holds still:
     nothing on the page moves on its own for more than a few seconds. */
  var specTime = document.querySelector('[data-spec-elapsed]');
  if (specTime && 'IntersectionObserver' in window) {
    var specLine = specTime.parentNode, specTimer = 0, sec = 0;
    var specStop = function () { clearInterval(specTimer); specTimer = 0; specLine.classList.add('is-still'); };
    var specTick = function () {
      sec += 1;
      specTime.textContent = (sec < 4 ? 'Thinking' : 'Writing') + ' · ' + sec + ' s';
      if (sec >= 9) specStop();
    };
    new IntersectionObserver(function (entries) {
      specStop();
      if (entries[0].isIntersecting && !reduce.matches) { sec = 0; specTick(); specLine.classList.remove('is-still'); specTimer = setInterval(specTick, 1000); }
    }).observe(specTime);
  }

  /* ---------- The demo video plays only when asked and pauses when it leaves the screen ---------- */
  if ('IntersectionObserver' in window) {
    var videoWatch = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (!e.isIntersecting && !e.target.paused) e.target.pause(); });
    });
    document.querySelectorAll('video').forEach(function (v) { videoWatch.observe(v); });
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
