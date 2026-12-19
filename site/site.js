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
    // Class mirrors of "a card is showing" and "the empty-chat home is showing", in place of CSS :has().
    var thread = $('[data-thread]');
    var syncShown = function () {
      demo.classList.toggle('has-card', !card.hidden);
      if (thread) thread.classList.toggle('is-home', !home.hidden);
    };
    syncShown();
    new MutationObserver(syncShown).observe(card, { attributes: true, attributeFilter: ['hidden'] });
    new MutationObserver(syncShown).observe(home, { attributes: true, attributeFilter: ['hidden'] });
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

  /* ---------- OWLA Quick Actions mini windows ----------
     Simulated in this page: nothing is sent anywhere. Up to three movable mini windows
     can stay open at once; a fourth closes the oldest. On phones (< 700 px) windows stack
     under the note and dragging is off. */
  var qa = document.querySelector('[data-qa]');
  if (qa) {
    var qaWorkspace = qa.querySelector('[data-qa-workspace]');
    var qaLayer = qa.querySelector('[data-qa-layer]');
    var qaToggle = qa.querySelector('[data-qa-toggle]');
    var qaSubmenu = qa.querySelector('[data-qa-submenu]');
    var qaStatus = qa.querySelector('[data-qa-status]');
    var qaReset = qa.querySelector('[data-qa-reset]');
    var narrowQa = window.matchMedia('(max-width: 699px)');
    var qaRegions = {};
    var qaInitial = {};
    qa.querySelectorAll('[data-qa-region]').forEach(function (el) {
      var key = el.dataset.qaRegion;
      qaRegions[key] = el;
      qaInitial[key] = { html: el.innerHTML, hidden: el.hidden };
    });

    var QA = {
      explain: {
        title: 'Explain or define selection',
        kind: 'read',
        html: '<p>A first-flush diverter is a small side chamber on a downspout that traps the first few litres of rain from a roof. Because the earliest runoff carries most of the dust, pollen and leaf grit, diverting it keeps cleaner water flowing into the storage tank.</p>',
        plain: 'A first-flush diverter is a small side chamber on a downspout that traps the first few litres of rain from a roof. Because the earliest runoff carries most of the dust, pollen and leaf grit, diverting it keeps cleaner water flowing into the storage tank.'
      },
      'sum-section': {
        title: 'Summarize: This section',
        kind: 'read',
        html: '<p>The cistern setup uses a first-flush diverter to keep early, dirty roof runoff out of the tank, which reduces sediment at the bottom and keeps the mesh filter clear longer.</p>',
        plain: 'The cistern setup uses a first-flush diverter to keep early, dirty roof runoff out of the tank, which reduces sediment at the bottom and keeps the mesh filter clear longer.'
      },
      'sum-note': {
        title: 'Summarize: Whole note',
        kind: 'read',
        html: '<p>This note describes a 1,000 L rainwater cistern protected by a 20 L first-flush diverter and a 1 mm stainless leaf screen, with maintenance scheduled for 14 May.</p>',
        plain: 'This note describes a 1,000 L rainwater cistern protected by a 20 L first-flush diverter and a 1 mm stainless leaf screen, with maintenance scheduled for 14 May.'
      },
      'sum-tldr': {
        title: 'TL;DR line',
        kind: 'edit',
        region: 'tldr',
        words: '+15 −0 words',
        parts: [['a', '**TL;DR:** A 1,000 L rainwater cistern with a 20 L first-flush diverter; next valve flush on 14 May.']],
        afterHtml: '<strong>TL;DR:</strong> A 1,000 L rainwater cistern with a 20 L first-flush diverter; next valve flush on 14 May.'
      },
      'sum-quiz': {
        title: 'Quiz me',
        kind: 'result',
        html: '<ol class="qa-mini-list"><li><strong>What does the first-flush diverter keep out?</strong> Leaves, pollen and roof grit from the initial runoff.</li><li><strong>How large is the diverter?</strong> 20 L, feeding a 1,000 L cistern tank.</li><li><strong>When is the next maintenance check?</strong> 14 May, before summer rain.</li></ol>',
        plain: '1. What does the first-flush diverter keep out? Leaves, pollen and roof grit from the initial runoff.\n2. How large is the diverter? 20 L, feeding a 1,000 L cistern tank.\n3. When is the next maintenance check? 14 May, before summer rain.'
      },
      'edit-rewrite': {
        title: 'Rewrite clearly',
        kind: 'edit',
        region: 'sel',
        words: '+14 −17 words',
        parts: [['s', 'A first-flush diverter '], ['d', 'directs the intial roof runoff away from the cistern before clean water enters the tank. This prevents'], ['a', 'routes early roof runoff away from the tank so clean water fills the cistern. It keeps'], ['s', ' leaves, pollen and roof grit from '], ['d', 'setling at the bottom and keeps the mesh filter clear longer.'], ['a', 'settling inside and helps the mesh filter stay clear.']],
        afterHtml: 'A first-flush diverter routes early roof runoff away from the tank so clean water fills the cistern. It keeps leaves, pollen and roof grit from settling inside and helps the mesh filter stay clear.'
      },
      'edit-spelling': {
        title: 'Fix spelling & grammar',
        kind: 'edit',
        region: 'sel',
        words: '+2 −2 words',
        parts: [['s', 'A first-flush diverter directs the '], ['d', 'intial'], ['a', 'initial'], ['s', ' roof runoff away from the cistern before clean water enters the tank. This prevents leaves, pollen and roof grit from '], ['d', 'setling'], ['a', 'settling'], ['s', ' at the bottom and keeps the mesh filter clear longer.']],
        afterHtml: 'A first-flush diverter directs the initial roof runoff away from the cistern before clean water enters the tank. This prevents leaves, pollen and roof grit from settling at the bottom and keeps the mesh filter clear longer.'
      },
      'edit-tone': {
        title: 'Tone: More casual',
        kind: 'edit',
        region: 'sel',
        words: '+16 −19 words',
        parts: [['s', 'A first-flush diverter '], ['d', 'directs the intial roof runoff away from the cistern before clean water enters the tank. This prevents'], ['a', 'sends the first dirty splash off the roof aside so only clean rain reaches the tank. That stops'], ['s', ' leaves, pollen and roof grit from '], ['d', 'setling at the bottom and keeps the mesh filter clear longer.'], ['a', 'building up at the bottom and keeps the mesh clear.']],
        afterHtml: 'A first-flush diverter sends the first dirty splash off the roof aside so only clean rain reaches the tank. That stops leaves, pollen and roof grit from building up at the bottom and keeps the mesh clear.'
      },
      'edit-translate': {
        title: 'Translate',
        kind: 'edit',
        region: 'sel',
        words: '+32 −34 words',
        note: 'English and German only: detected English and translated to German.',
        parts: [['d', 'A first-flush diverter directs the intial roof runoff away from the cistern before clean water enters the tank. This prevents leaves, pollen and roof grit from setling at the bottom and keeps the mesh filter clear longer.'], ['a', 'Ein Laubabscheider mit Vorlaufumlenkung leitet das erste Dachwasser an der Zisterne vorbei, bevor sauberes Wasser in den Tank fließt. So setzen sich Blätter, Pollen und Dachschmutz nicht am Boden ab, und das Sieb bleibt länger frei.']],
        afterHtml: 'Ein Laubabscheider mit Vorlaufumlenkung leitet das erste Dachwasser an der Zisterne vorbei, bevor sauberes Wasser in den Tank fließt. So setzen sich Blätter, Pollen und Dachschmutz nicht am Boden ab, und das Sieb bleibt länger frei.'
      },
      'edit-bullets': {
        title: 'Bullet list',
        kind: 'edit',
        region: 'sel',
        words: '+4 −2 words',
        parts: [['a', '- '], ['s', 'First-flush diverter directs initial roof runoff away from the cistern.\n'], ['a', '- '], ['s', 'Keeps leaves, pollen and roof grit from settling at the bottom.\n'], ['a', '- '], ['s', 'Keeps the mesh filter clear longer.']],
        afterHtml: '<ul class="n-ul"><li>First-flush diverter directs initial roof runoff away from the cistern.</li><li>Keeps leaves, pollen and roof grit from settling at the bottom.</li><li>Keeps the mesh filter clear longer.</li></ul>'
      },
      'edit-table': {
        title: 'List to table',
        kind: 'edit',
        instant: true,
        region: 'list',
        words: '+14 −3 words',
        note: 'Built by code, not a model: "Key: value" items become two columns.',
        parts: [['a', '| Item | Value |\n| --- | --- |\n| '], ['s', 'Cistern tank'], ['d', ':'], ['a', ' |'], ['s', ' 1,000 L'], ['a', ' |'], ['s', '\n'], ['a', '| '], ['s', 'First-flush diverter'], ['d', ':'], ['a', ' |'], ['s', ' 20 L'], ['a', ' |'], ['s', '\n'], ['a', '| '], ['s', 'Leaf screen'], ['d', ':'], ['a', ' |'], ['s', ' 1 mm stainless mesh'], ['a', ' |']],
        afterHtml: '<table class="n-table"><thead><tr><th scope="col">Item</th><th scope="col">Value</th></tr></thead><tbody><tr><td>Cistern tank</td><td>1,000 L</td></tr><tr><td>First-flush diverter</td><td>20 L</td></tr><tr><td>Leaf screen</td><td>1 mm stainless mesh</td></tr></tbody></table>'
      },
      'org-title': {
        title: 'Suggest title',
        kind: 'edit',
        region: 'title',
        words: '+3 −1 words',
        parts: [['s', 'Rainwater '], ['d', 'Collection'], ['a', 'Cistern and First-Flush Setup']],
        afterHtml: 'Rainwater Cistern and First-Flush Setup'
      },
      'org-heading': {
        title: 'Suggest heading',
        kind: 'edit',
        region: 'heading',
        words: '+3 −2 words',
        parts: [['d', 'Cistern setup'], ['a', 'First-flush filtration']],
        afterHtml: 'First-flush filtration'
      },
      'org-tags': {
        title: 'Suggest tags',
        kind: 'edit',
        region: 'tags',
        words: '+3 −0 tags',
        note: 'Adds only tags the note does not already have.',
        parts: [['s', 'tags: [rainwater'], ['a', ', cistern, garden, filtration'], ['s', ']']],
        afterHtml: '<span class="qa-tag">rainwater</span><span class="qa-tag">cistern</span><span class="qa-tag">garden</span><span class="qa-tag">filtration</span>'
      },
      'org-links': {
        title: 'Suggest links',
        kind: 'edit',
        region: 'sel',
        words: '+2 −0 links',
        note: 'Wraps only whole, literal note names in prose (at most 5).',
        parts: [['s', 'A first-flush diverter directs the intial roof runoff away from the '], ['a', '[['], ['s', 'cistern'], ['a', ']]'], ['s', ' before clean water enters the tank. This prevents leaves, pollen and roof grit from setling at the bottom and keeps the '], ['a', '[['], ['s', 'mesh filter'], ['a', ']]'], ['s', ' clear longer.']],
        afterHtml: 'A first-flush diverter directs the intial roof runoff away from the <span class="qa-link">cistern</span> before clean water enters the tank. This prevents leaves, pollen and roof grit from setling at the bottom and keeps the <span class="qa-link">mesh filter</span> clear longer.'
      },
      'org-desc': {
        title: 'Frontmatter description',
        kind: 'edit',
        region: 'desc',
        words: '+14 −0 words',
        parts: [['a', 'description: Notes on a 1,000 L rainwater cistern, first-flush diverter and May valve maintenance.']],
        afterHtml: 'Notes on a 1,000 L rainwater cistern, first-flush diverter and May valve maintenance.'
      },
      'org-todos': {
        title: 'Extract to-dos',
        kind: 'edit',
        region: 'todos',
        words: '+4 −0 words',
        parts: [['a', '- [ ] Flush the diverter valve on 14 May\n- [ ] Inspect the leaf screen before summer rain']],
        afterHtml: '<ul class="n-ul n-tasks"><li><span class="box" aria-hidden="true"></span>Flush the diverter valve on 14 May</li><li><span class="box" aria-hidden="true"></span>Inspect the leaf screen before summer rain</li></ul>'
      },
      'org-dates': {
        title: 'Dates & deadlines',
        kind: 'result',
        html: '<ul class="qa-mini-list"><li><strong>14 May</strong>: flush the diverter valve and inspect the leaf screen before summer rain.</li></ul>',
        plain: '14 May: flush the diverter valve and inspect the leaf screen before summer rain.'
      }
    };

    var openWins = [];
    var zTop = 10;
    // Windows open just below the selected paragraph, stepped down and to the right like
    // windows opened one after another, so every header stays visible and the selection stays readable.
    var cascadeIdx = 0;
    var slotPos = function (i) {
      var sel = qaRegions.sel;
      var base = sel ? sel.offsetTop + sel.offsetHeight + 14 : 200;
      var step = i % 3;
      var maxLeft = Math.max(12, qaWorkspace.clientWidth - 344 - 12);
      return { left: Math.min(24 + step * 172, maxLeft), top: base + step * 46 };
    };
    var firstWin = qaLayer && qaLayer.querySelector('.qa-mini');
    if (firstWin) { var p0 = slotPos(0); firstWin.style.left = p0.left + 'px'; firstWin.style.top = p0.top + 'px'; cascadeIdx = 1; }

    var announce = function (msg) { if (qaStatus) qaStatus.textContent = msg; };
    var updateResetVisibility = function () {
      if (!qaReset) return;
      var dirty = Object.keys(qaRegions).some(function (k) {
        return qaRegions[k].innerHTML !== qaInitial[k].html || qaRegions[k].hidden !== qaInitial[k].hidden;
      });
      qaReset.hidden = !dirty;
    };
    var markMenu = function (id, on) {
      var btn = qa.querySelector('[data-qa-action="' + id + '"]');
      if (btn) btn.classList.toggle('is-open', on);
    };
    var bringToFront = function (win) {
      win.el.style.zIndex = String(++zTop);
    };
    var flashRegion = function (el) {
      el.classList.remove('qa-changed');
      void el.offsetWidth;
      el.classList.add('qa-changed');
    };
    var buildWdiff = function (parts) {
      var box = document.createElement('div');
      box.className = 'wdiff';
      parts.forEach(function (p) {
        if (p[0] === 's') box.appendChild(document.createTextNode(p[1]));
        else {
          var tag = document.createElement(p[0] === 'a' ? 'ins' : 'del');
          tag.textContent = p[1];
          box.appendChild(tag);
        }
      });
      return box;
    };
    var makeCrow = function (state, pillText, statusText, withUndo) {
      var crow = document.createElement('div');
      crow.className = 'crow';
      crow.dataset.state = state;
      var main = document.createElement('span');
      main.className = 'crow-main';
      main.innerHTML = '<svg width="14" height="14" aria-hidden="true"><use href="#i-file"/></svg>';
      var text = document.createElement('span');
      text.className = 'crow-text';
      var path = document.createElement('span');
      path.className = 'crow-path';
      path.textContent = 'Rainwater Collection.md';
      var line = document.createElement('span');
      line.className = 'crow-line';
      var pill = document.createElement('span');
      pill.className = 'pill';
      pill.textContent = pillText;
      line.appendChild(pill);
      if (statusText) {
        var st = document.createElement('span');
        st.textContent = statusText;
        line.appendChild(st);
      }
      text.appendChild(path);
      text.appendChild(line);
      main.appendChild(text);
      crow.appendChild(main);
      if (withUndo) {
        var u = document.createElement('button');
        u.type = 'button';
        u.className = 'undo-icon';
        u.setAttribute('data-qa-undo', '');
        u.setAttribute('aria-label', 'Undo this change');
        u.title = 'Undo';
        u.innerHTML = '<svg width="16" height="16" aria-hidden="true"><use href="#i-undo"/></svg>';
        crow.appendChild(u);
      }
      return crow;
    };

    var removeWin = function (win, returnFocus) {
      clearInterval(win.timer);
      clearTimeout(win.doneTimer);
      var idx = openWins.indexOf(win);
      if (idx >= 0) openWins.splice(idx, 1);
      if (win.el.parentNode) win.el.parentNode.removeChild(win.el);
      markMenu(win.id, false);
      if (returnFocus) {
        var trigger = qa.querySelector('[data-qa-action="' + win.id + '"]');
        if (trigger && qaSubmenu && !qaSubmenu.hidden) trigger.focus();
        else if (qaToggle) qaToggle.focus();
      }
    };

    var requestClose = function (win, returnFocus) {
      if (win.state === 'pending') {
        var confirmBox = win.el.querySelector('[data-qa-confirm]');
        if (confirmBox) {
          confirmBox.hidden = false;
          var discardBtn = confirmBox.querySelector('[data-qa-discard]');
          if (discardBtn) discardBtn.focus();
          announce('Discard pending change for ' + win.spec.title + '?');
          return;
        }
      }
      removeWin(win, returnFocus);
      announce('Closed ' + win.spec.title + '.');
    };

    var wireWindow = function (win) {
      var el = win.el;
      var head = el.querySelector('[data-qa-drag]');
      bringToFront(win);

      el.addEventListener('pointerdown', function () { bringToFront(win); });
      el.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          requestClose(win, true);
        }
      });

      if (head) {
        var drag = null;
        head.addEventListener('pointerdown', function (e) {
          if (e.button !== 0 || e.target.closest('button') || narrowQa.matches) return;
          drag = {
            id: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            origLeft: el.offsetLeft,
            origTop: el.offsetTop
          };
          el.classList.add('is-dragging');
          head.setPointerCapture(e.pointerId);
          e.preventDefault();
        });
        head.addEventListener('pointermove', function (e) {
          if (!drag || e.pointerId !== drag.id) return;
          var maxL = Math.max(8, qaWorkspace.clientWidth - el.offsetWidth - 8);
          var maxT = Math.max(8, qaWorkspace.clientHeight - el.offsetHeight - 8);
          var nextL = Math.min(maxL, Math.max(8, drag.origLeft + (e.clientX - drag.startX)));
          var nextT = Math.min(maxT, Math.max(8, drag.origTop + (e.clientY - drag.startY)));
          el.style.left = nextL + 'px';
          el.style.top = nextT + 'px';
        });
        var endDrag = function (e) {
          if (!drag || e.pointerId !== drag.id) return;
          el.classList.remove('is-dragging');
          try { head.releasePointerCapture(e.pointerId); } catch (err) {}
          drag = null;
        };
        head.addEventListener('pointerup', endDrag);
        head.addEventListener('pointercancel', endDrag);
      }

      el.addEventListener('click', function (e) {
        var btn = e.target.closest('button');
        if (!btn || !el.contains(btn)) return;
        if (btn.hasAttribute('data-qa-close')) {
          requestClose(win, true);
        } else if (btn.hasAttribute('data-qa-discard')) {
          removeWin(win, true);
          announce('Discarded change and closed ' + win.spec.title + '.');
        } else if (btn.hasAttribute('data-qa-keep')) {
          var confirmBox = el.querySelector('[data-qa-confirm]');
          if (confirmBox) confirmBox.hidden = true;
          var acceptBtn = el.querySelector('[data-qa-accept]');
          if (acceptBtn) acceptBtn.focus();
          announce('Kept pending change for ' + win.spec.title + '.');
        } else if (btn.hasAttribute('data-qa-accept')) {
          var regionEl = qaRegions[win.spec.region];
          if (!regionEl) return;
          if (regionEl.innerHTML !== win.stagedHtml || regionEl.hidden !== win.stagedHidden) {
            var stale = el.querySelector('.qa-err');
            if (!stale) {
              stale = document.createElement('p');
              stale.className = 'qa-mini-note qa-err';
              el.querySelector('[data-qa-body]').appendChild(stale);
            }
            stale.textContent = 'The note changed; close this window and run the action again.';
            announce(stale.textContent);
            return;
          }
          win.beforeHtml = regionEl.innerHTML;
          win.beforeHidden = regionEl.hidden;
          if (win.spec.region === 'desc' && qaRegions['desc-row']) {
            win.beforeRowHidden = qaRegions['desc-row'].hidden;
            qaRegions['desc-row'].hidden = false;
          }
          regionEl.hidden = false;
          regionEl.innerHTML = win.spec.afterHtml;
          win.afterHtml = regionEl.innerHTML;
          flashRegion(regionEl);
          win.state = 'applied';
          el.dataset.qaState = 'applied';
          var cBox = el.querySelector('[data-qa-confirm]');
          if (cBox) cBox.hidden = true;
          var body = el.querySelector('[data-qa-body]');
          var oldCard = body.querySelector('[data-qa-card], .crow');
          if (oldCard) oldCard.replaceWith(makeCrow('applied', 'Applied', win.spec.words, true));
          el.querySelector('[data-qa-undo]').focus();
          updateResetVisibility();
          announce('Accepted ' + win.spec.title + '. The note updated; press Undo in the window to restore it.');
        } else if (btn.hasAttribute('data-qa-decline')) {
          win.state = 'declined';
          el.dataset.qaState = 'declined';
          var cBox2 = el.querySelector('[data-qa-confirm]');
          if (cBox2) cBox2.hidden = true;
          var body2 = el.querySelector('[data-qa-body]');
          var oldCard2 = body2.querySelector('[data-qa-card], .crow');
          if (oldCard2) oldCard2.replaceWith(makeCrow('declined', 'Declined', '', false));
          el.querySelector('[data-qa-close]').focus();
          announce('Declined ' + win.spec.title + '. The note was not changed.');
        } else if (btn.hasAttribute('data-qa-undo')) {
          var target = qaRegions[win.spec.region];
          if (!target) return;
          if (target.innerHTML !== win.afterHtml) {
            var body3 = el.querySelector('[data-qa-body]');
            var err = body3.querySelector('.qa-mini-note.qa-err');
            if (!err) {
              err = document.createElement('p');
              err.className = 'qa-mini-note qa-err';
              body3.appendChild(err);
            }
            err.textContent = 'The note changed after this edit; undo refused.';
            announce('Undo refused because that part of the note changed meanwhile.');
            return;
          }
          target.innerHTML = win.beforeHtml;
          target.hidden = win.beforeHidden;
          if (win.spec.region === 'desc' && qaRegions['desc-row']) {
            qaRegions['desc-row'].hidden = win.beforeRowHidden;
          }
          flashRegion(target);
          win.state = 'undone';
          el.dataset.qaState = 'undone';
          var body4 = el.querySelector('[data-qa-body]');
          var oldRow = body4.querySelector('.crow');
          if (oldRow) oldRow.replaceWith(makeCrow('undone', 'Undone', '', false));
          el.querySelector('[data-qa-close]').focus();
          updateResetVisibility();
          announce('Undone ' + win.spec.title + '. The note is back to its previous text.');
        } else if (btn.hasAttribute('data-qa-copy')) {
          var finishCopy = function (ok) {
            btn.textContent = ok ? 'Copied' : 'Copy failed';
            announce(ok ? 'Copied result from ' + win.spec.title + '.' : 'Copy failed. Select the result text to copy it.');
            setTimeout(function () { btn.textContent = 'Copy'; }, 1800);
          };
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(win.spec.plain).then(function () { finishCopy(true); }, function () { finishCopy(false); });
          } else {
            finishCopy(false);
          }
        } else if (btn.hasAttribute('data-qa-insert')) {
          var slot = qaRegions.inserted;
          if (!slot) return;
          slot.hidden = false;
          var p = document.createElement('p');
          p.textContent = win.spec.plain;
          slot.appendChild(p);
          flashRegion(slot);
          btn.textContent = 'Inserted';
          btn.disabled = true;
          updateResetVisibility();
          announce('Inserted result from ' + win.spec.title + ' below the selection.');
        }
      });
    };

    var renderResult = function (win) {
      var body = win.el.querySelector('[data-qa-body]');
      var confirmEl = body.querySelector('[data-qa-confirm]');
      body.textContent = '';
      if (confirmEl) body.appendChild(confirmEl);
      var spec = win.spec;
      if (spec.kind === 'read' || spec.kind === 'result') {
        win.state = 'ready';
        win.el.dataset.qaState = 'ready';
        var txt = document.createElement('div');
        txt.className = 'qa-mini-text';
        txt.innerHTML = spec.html;
        body.appendChild(txt);
        if (spec.kind === 'result') return;
        var acts = document.createElement('div');
        acts.className = 'qa-mini-acts';
        var copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'act act-small';
        copyBtn.setAttribute('data-qa-copy', '');
        copyBtn.textContent = 'Copy';
        var insBtn = document.createElement('button');
        insBtn.type = 'button';
        insBtn.className = 'act act-small act-accept';
        insBtn.setAttribute('data-qa-insert', '');
        insBtn.textContent = 'Insert below selection';
        acts.appendChild(copyBtn);
        acts.appendChild(insBtn);
        body.appendChild(acts);
      } else {
        win.state = 'pending';
        win.el.dataset.qaState = 'pending';
        var card = document.createElement('div');
        card.className = 'card';
        card.dataset.state = 'pending';
        card.setAttribute('data-qa-card', '');
        var head = document.createElement('div');
        head.className = 'card-head';
        head.innerHTML = '<span class="card-title">Rainwater Collection.md</span><span class="pill" data-qa-pill>Pending</span>';
        card.appendChild(head);
        var wd = buildWdiff(spec.parts);
        wd.setAttribute('aria-label', 'Word diff for ' + spec.title);
        card.appendChild(wd);
        if (spec.note) {
          var note = document.createElement('p');
          note.className = 'qa-mini-note';
          note.textContent = spec.note;
          card.appendChild(note);
        }
        var cardActs = document.createElement('div');
        cardActs.className = 'card-actions';
        cardActs.setAttribute('data-qa-actions', '');
        cardActs.innerHTML = '<button type="button" class="act act-small act-accept" data-qa-accept>Accept</button><button type="button" class="act act-small" data-qa-decline>Decline</button>';
        card.appendChild(cardActs);
        body.appendChild(card);
      }
    };

    var openAction = function (id) {
      var spec = QA[id];
      if (!spec) return;
      var existing = openWins.filter(function (w) { return w.id === id; })[0];
      if (existing) {
        bringToFront(existing);
        var closeBtn = existing.el.querySelector('[data-qa-close]');
        if (closeBtn) closeBtn.focus();
        announce(spec.title + ' is already open.');
        return;
      }
      var evicted = null;
      if (openWins.length >= 3) {
        evicted = openWins[0];
        removeWin(evicted, false);
      }
      var pos = slotPos(cascadeIdx);
      cascadeIdx += 1;
      var winEl = document.createElement('div');
      winEl.className = 'qa-mini is-entering';
      winEl.dataset.qaWin = id;
      winEl.dataset.qaState = 'working';
      winEl.setAttribute('role', 'region');
      winEl.setAttribute('aria-label', spec.title + ' mini window');
      winEl.style.left = pos.left + 'px';
      winEl.style.top = pos.top + 'px';
      winEl.innerHTML =
        '<div class="qa-mini-head" data-qa-drag>' +
          '<span class="qa-mini-title"></span>' +
          '<span class="qa-mini-time" data-qa-time>· 0 s</span>' +
          '<button type="button" class="qa-mini-close" data-qa-close><svg width="12" height="12" aria-hidden="true"><use href="#i-close"/></svg></button>' +
        '</div>' +
        '<div class="qa-mini-body" data-qa-body>' +
          '<div class="qa-confirm" data-qa-confirm hidden>' +
            '<span>Discard this change?</span>' +
            '<span class="qa-confirm-acts">' +
              '<button type="button" class="act act-small act-accept" data-qa-discard>Discard</button>' +
              '<button type="button" class="act act-small" data-qa-keep>Keep</button>' +
            '</span>' +
          '</div>' +
          '<div class="qa-working"><span class="stream-dot" aria-hidden="true"></span><span>Working…</span></div>' +
        '</div>';
      winEl.querySelector('.qa-mini-title').textContent = spec.title;
      winEl.querySelector('[data-qa-close]').setAttribute('aria-label', 'Close ' + spec.title);
      // On phones the windows stack under the menu: put the newest first and bring it into view.
      if (narrowQa.matches) {
        qaLayer.insertBefore(winEl, qaLayer.firstChild);
        winEl.scrollIntoView({ block: 'nearest', behavior: reduce.matches ? 'auto' : 'smooth' });
      } else {
        qaLayer.appendChild(winEl);
      }

      var win = { id: id, spec: spec, el: winEl, state: 'working', timer: 0, doneTimer: 0 };
      if (spec.kind === 'edit') {
        win.stagedHtml = qaRegions[spec.region].innerHTML;
        win.stagedHidden = qaRegions[spec.region].hidden;
      }
      openWins.push(win);
      markMenu(id, true);
      wireWindow(win);

      var timeEl = winEl.querySelector('[data-qa-time]');
      if (reduce.matches || spec.instant) {
        timeEl.textContent = spec.instant ? '· 0 s' : '· 1 s';
        renderResult(win);
      } else {
        var started = Date.now();
        win.timer = setInterval(function () {
          timeEl.textContent = '· ' + Math.floor((Date.now() - started) / 1000) + ' s';
        }, 1000);
        win.doneTimer = setTimeout(function () {
          clearInterval(win.timer);
          win.timer = 0;
          timeEl.textContent = '· 1 s';
          renderResult(win);
        }, 1500);
      }

      winEl.querySelector('[data-qa-close]').focus({ preventScroll: true });
      if (narrowQa.matches) {
        winEl.scrollIntoView({ block: 'nearest', behavior: reduce.matches ? 'auto' : 'smooth' });
      }
      announce('Opened ' + spec.title + '.' + (evicted ? ' Closed ' + evicted.spec.title + ' (three mini windows at most).' : ''));
    };

    // Adopt the static initial mini window rendered in HTML so there is no layout jump.
    var initialEl = qaLayer.querySelector('[data-qa-win]');
    if (initialEl && QA[initialEl.dataset.qaWin]) {
      var initWin = {
        id: initialEl.dataset.qaWin,
        spec: QA[initialEl.dataset.qaWin],
        el: initialEl,
        state: initialEl.dataset.qaState || 'pending',
        stagedHtml: qaRegions[QA[initialEl.dataset.qaWin].region].innerHTML,
        stagedHidden: qaRegions[QA[initialEl.dataset.qaWin].region].hidden,
        timer: 0,
        doneTimer: 0
      };
      openWins.push(initWin);
      markMenu(initWin.id, true);
      wireWindow(initWin);
    }

    if (qaToggle && qaSubmenu) {
      qaToggle.addEventListener('click', function () {
        var next = qaToggle.getAttribute('aria-expanded') !== 'true';
        qaToggle.setAttribute('aria-expanded', String(next));
        qaSubmenu.hidden = !next;
      });
    }

    qa.addEventListener('click', function (e) {
      var actionBtn = e.target.closest('[data-qa-action]');
      if (actionBtn && qa.contains(actionBtn)) {
        openAction(actionBtn.dataset.qaAction);
      }
    });

    if (qaReset) {
      qaReset.addEventListener('click', function () {
        Object.keys(qaRegions).forEach(function (k) {
          if (k !== 'desc-row') qaRegions[k].innerHTML = qaInitial[k].html;
          qaRegions[k].hidden = qaInitial[k].hidden;
        });
        qaLayer.querySelectorAll('[data-qa-insert]').forEach(function (btn) {
          btn.disabled = false;
          btn.textContent = 'Insert below selection';
        });
        updateResetVisibility();
        announce('Restored the simulated note to its original text.');
      });
    }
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
    if (light) document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme;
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
