/* BEHIM (بهيم) mode: game screen. Like Cheat it draws on the classic table screen (#game) with its own class
   ("mode-behim"), so the table, avatars, emotes, gifts, sounds and cards look the same as Chkobba.
   Its own pieces carry the class "bh" and are removed when the mode ends. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function rk(id) { return parseInt(String(id).slice(1), 10); }
  function rectOf(el) { var r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; }
  function rname(r) { return t('cxR' + r); } // the Arabic names: لص, موجيرة, كوال, ري…
  function pairsN(n) { return I18n.lang === 'ar' ? (n === 1 ? 'زوجاً' : n === 2 ? 'زوجين' : n + ' أزواج') : n + (n === 1 ? ' pair' : ' pairs'); }
  function cssPx(name, def) { return parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || def; }

  var EMOJIS = ['😂', '😡', '😍', '👏', '😎', '🤔', '😭', '🔥', '😱', '🙏', '💪', '🤣'];
  var AVATAR_COLORS = [['#ffe27a', '#f5a623'], ['#9fe0ff', '#3fa7f0'], ['#ffb3a3', '#ff6a4d'], ['#c7f59a', '#6fcd17'], ['#e2b8ff', '#a45cf0']];
  // where each player sits, by number of players; the turn goes clockwise: me, left, (top…), right
  var POS = { 3: ['bottom', 'left', 'right'], 4: ['bottom', 'left', 'top', 'right'], 5: ['bottom', 'left', 'tl', 'tr', 'right'] };

  var session = null, opts = {}, cur = null, queue = [], busy = false, waiting = false;
  var seats = {}, deadline = 0, raf = 0, wired = false, emoteCd = false, picked = null;
  var gen = 0; // bumps on every attach/detach: an older game's animation loop stops instead of drawing old states
  var drag = null, glowT = 0; // dragging one of my cards to reorder the hand · the random glow while somebody chooses from my hand

  function active() { return !!session; }
  function relOf(seat) { return (seat - cur.mySeat + cur.n) % cur.n; }
  function nameOf(i) { return i === cur.mySeat ? t('you') : (cur.players[i] || {}).name || ''; }

  function sizeCards() {
    var w = innerWidth, h = innerHeight, cw;
    if (h > w) cw = Math.min(w * 0.17, h * 0.085, 100); else cw = Math.min(h * 0.13, w * 0.08, 116);
    cw = Math.max(cw * (h > w ? 0.9 : 0.94), 44);
    var av = Math.max(48, Math.min(h > w ? w * 0.15 : Math.min(w, h) * 0.115, 92));
    var root = document.documentElement.style;
    root.setProperty('--cw', cw.toFixed(1) + 'px'); root.setProperty('--av', av.toFixed(0) + 'px');
    root.setProperty('--side-w', w > h ? (av * 1.15 + 20).toFixed(0) + 'px' : '0px');
  }

  /* ---------- seats ---------- */
  function avatarInner(p) {
    if (p.av && /^(https:\/\/|\/\.proxy\/)/.test(p.av)) return '<img class="bh-photo" alt="" referrerpolicy="no-referrer" src="' + esc(p.av) + '">';
    return esc((p.name || '?').trim().charAt(0).toUpperCase() || '?');
  }
  function buildSeats() {
    var board = $('board'), pos = POS[cur.n] || POS[4];
    board.querySelectorAll('.seat, .pile, .m5x, .cx, .bh').forEach(function (e) { e.remove(); });
    document.querySelectorAll('#game .bh').forEach(function (e) { e.remove(); });
    seats = {};
    for (var seat = 0; seat < cur.n; seat++) {
      var rel = relOf(seat), ps = pos[rel], p = cur.players[seat], col = AVATAR_COLORS[seat % AVATAR_COLORS.length];
      var root = document.createElement('div'); root.className = 'seat bh bh-' + ps + (ps === 'tl' || ps === 'tr' ? ' top' : ' ' + ps);
      var row = null;
      if (rel !== 0) { row = document.createElement('div'); row.className = 'bh-row'; }
      var plate = document.createElement('div');
      plate.className = 'pavatar team0' + (rel !== 0 ? ' giftable' : '');
      if (rel !== 0) plate.onclick = giftClick(seat);
      plate.innerHTML = '<span class="avatar" style="background:radial-gradient(circle at 35% 30%,' + col[0] + ',' + col[1] + ')">' + avatarInner(p) + '</span><span class="pgifts"></span><span class="bh-count"></span>';
      root.appendChild(plate);
      var nm = document.createElement('span'); nm.className = 'pname'; nm.textContent = p.name; root.appendChild(nm);
      if (row) root.appendChild(row);
      board.appendChild(root);
      seats[rel] = { root: root, plate: plate, row: row, seat: seat, pos: ps };
    }
    var rules = document.createElement('button'); rules.className = 'icon-btn bh-rules bh'; rules.type = 'button'; rules.textContent = '?';
    rules.onclick = function () { Sfx.click(); Modal.open('<h2>' + t('bhName') + '</h2><div class="rules">' + t('bhRulesHtml') + '</div><div class="sheet-actions"><button class="btn green" data-close>' + t('close') + '</button></div>', { wide: true }); };
    document.querySelector('#game .hud-left').appendChild(rules);
    var log = document.createElement('div'); log.className = 'bh-log bh'; log.id = 'bhLog';
    var hud = document.querySelector('#game .hud');
    hud.insertBefore(log, hud.querySelector('.hud-right'));
  }

  /* ---------- render ---------- */
  function myTurn() { return cur && cur.phase === 'play' && cur.turn === cur.mySeat && !waiting; }
  function iAmOut() { var me = cur && cur.players[cur.mySeat]; return me && me.place > 0; }

  // o.pileFrom: show only the first n cards of the pairs pile (the rest are still flying)
  function render(v, o) {
    o = o || {};
    sizeCards();
    var mine = v.phase === 'play' && v.turn === v.mySeat && !waiting;
    var cw = cssPx('--cw', 70);

    // the middle: on my turn the cards of the player I draw from, face down, big enough to tap; then the pairs pile
    var pick = '';
    if (mine && v.drawFrom >= 0) {
      var shortLand = innerWidth > innerHeight && innerHeight <= 520; // phone sideways: the pile sits beside the strip
      var n = v.players[v.drawFrom].count, room = Math.min(innerWidth - (shortLand ? 220 : 40), 760), w = cw * (shortLand ? .95 : 1.05);
      var step = n > 1 ? Math.min(w * 1.08, (room - w) / (n - 1)) : 0;
      for (var k = 0; k < n; k++) pick += '<button type="button" class="card bh-pickc" data-i="' + k + '" style="--w:' + w.toFixed(1) + 'px;--ml:' + (k ? (step - w).toFixed(1) : 0) + 'px;--d:' + (k * 40) + 'ms;z-index:' + (k + 1) + '"><img alt="" src="' + Cards.back + '"></button>';
      pick = '<div class="bh-pick" id="bhPick" data-key="' + v.drawFrom + ':' + n + ':' + w.toFixed(0) + '"><div class="bh-picklbl">' + t('bhPickFrom', { name: esc(nameOf(v.drawFrom)) }) + '</div><div class="bh-pickrow">' + pick + '</div></div>';
    }
    var all = v.pile || [], shownN = o.pileFrom !== undefined ? Math.max(0, v.pileCount - o.pileFrom) : 0;
    var vis = all.slice(0, Math.max(0, all.length - shownN)), cnt = Math.max(0, v.pileCount - shownN);
    var pile = vis.map(function (id, k) { return '<div class="card" style="--k:' + k + ';--r:' + (((k * 53) % 17) - 8) + 'deg"><img alt="" src="' + Cards.url(id) + '"></div>'; }).join('');
    var oldPick = $('bhPick'), keep = pick && oldPick && !waiting && pick.indexOf('data-key="' + oldPick.dataset.key + '"') > 0 && !oldPick.querySelector('.bh-taken');
    $('tableCards').innerHTML = '<div class="bh-center">' + pick +
      '<div class="bh-pile" id="bhPile">' + (cnt ? pile : '<div class="bh-empty">' + t('bhPairsPile') + '</div>') + (cnt ? '<span class="bh-pcount">' + pairsN(cnt / 2) + '</span>' : '') + '</div></div>';

    if (keep) $('bhPick').replaceWith(oldPick); // same cards to pick from: no new entrance animation

    // my hand: face up, in the order I hold them (I can drag them into any order)
    if (drag && drag.moved) { drag.dirty = true; } else renderHand(v, cw);
    setGlow(v.phase === 'play' && v.drawFrom === v.mySeat && v.turn !== v.mySeat && !iAmOut() && !queue.some(drawnIn));

    for (var r in seats) {
      var se = seats[r], p = v.players[se.seat];
      if (se.row) {
        var h = '', c = p.count;
        for (var q = 0; q < c; q++) h += '<div class="card" style="--q:' + q + ';--c:' + c + '"><img alt="" src="' + Cards.back + '"></div>';
        se.row.innerHTML = h;
        se.row.classList.toggle('bh-target', mine && v.drawFrom === se.seat);
      }
      se.plate.querySelector('.bh-count').textContent = p.behim ? '🫏' : p.place ? '✓' : p.count;
      se.root.classList.toggle('turn', v.phase === 'play' && v.turn === se.seat);
      se.root.classList.toggle('bh-done', p.place > 0);
      se.root.classList.toggle('bh-loser', !!p.behim);
    }
    renderLog(v);
    deadline = v.timeLeft > 0 ? performance.now() + v.timeLeft : 0;
    $('turnBar').classList.toggle('show', deadline > 0 && mine);
    tick();
    var hint = $('hint');
    hint.classList.toggle('me', mine);
    if (iAmOut() && v.phase !== 'matchEnd') hint.innerHTML = t('bhImOut');
    else if (v.phase === 'play') hint.innerHTML = mine ? t('bhYourTurn', { name: esc(nameOf(v.drawFrom)) }) : t('bhTurnOf', { name: esc(nameOf(v.turn)), from: esc(nameOf(v.drawFrom)) });
    else hint.textContent = '';
  }

  function renderHand(v, cw) {
    var hand = v.hand, hn = hand.length, hw = cw * (innerHeight > innerWidth ? 1.15 : 1.25), hroom = Math.min(innerWidth - 24, 900);
    var hstep = hn > 1 ? Math.min(hw * 0.82, (hroom - hw) / (hn - 1)) : 0;
    $('myHand').innerHTML = hand.map(function (id, i) {
      var off = i - (hn - 1) / 2;
      return '<div class="card bh-card' + (id === 'h10' ? ' bh-king' : '') + '" data-cid="' + id + '" style="--w:' + hw.toFixed(1) + 'px;--ml:' + (i ? (hstep - hw).toFixed(1) : 0) + 'px;--rot:' + (off * 2.5).toFixed(1) + 'deg;--arc:' + (off * off * .8).toFixed(1) + '%;z-index:' + (i + 1) + '"><img alt="" src="' + Cards.url(id) + '"></div>';
    }).join('');
  }

  /* while the player on my left is choosing a card from my hand: one of my cards after another (at random) glows, very fast */
  function setGlow(on) {
    if (!on) { clearInterval(glowT); glowT = 0; document.querySelectorAll('#myHand .bh-glow').forEach(function (c) { c.classList.remove('bh-glow'); }); return; }
    if (glowT) return;
    glowT = setInterval(function () {
      if (!active()) { clearInterval(glowT); glowT = 0; return; }
      var cs = document.querySelectorAll('#myHand .bh-card:not(.bh-drag)'); if (!cs.length) return;
      var c = cs[Math.floor(Math.random() * cs.length)];
      c.classList.remove('bh-glow'); void c.offsetWidth; c.classList.add('bh-glow');
      setTimeout(function () { c.classList.remove('bh-glow'); }, 220);
    }, 120);
  }

  /* drag one of my cards and drop it beside another: the new order goes to the host, so whoever draws from me sees it */
  function dragStart(e) {
    var card = e.target.closest('#myHand .bh-card');
    if (!card || e.button > 0 || !cur || iAmOut() || cur.phase !== 'play' || $('game').classList.contains('bh-dealing')) return;
    drag = { id: card.dataset.cid, el: card, x: e.clientX, y: e.clientY, moved: false, at: -1, pid: e.pointerId };
  }
  function dragMove(e) {
    if (!drag || e.pointerId !== drag.pid) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved) {
      if (Math.abs(dx) + Math.abs(dy) < 7) return;
      drag.moved = true; drag.el.classList.add('bh-drag');
      var mk = document.createElement('div'); mk.className = 'bh-mark'; $('fx').appendChild(mk); drag.mark = mk;
    }
    e.preventDefault();
    drag.el.style.translate = dx + 'px ' + dy + 'px';
    // where it would go: before the first other card whose middle is right of the pointer
    var others = Array.prototype.filter.call($('myHand').children, function (c) { return c !== drag.el; });
    var at = others.length;
    for (var i = 0; i < others.length; i++) { var r = others[i].getBoundingClientRect(); if (e.clientX < r.left + r.width / 2) { at = i; break; } }
    drag.at = at;
    var ref = others[Math.min(at, others.length - 1)], rr = ref ? ref.getBoundingClientRect() : drag.el.getBoundingClientRect();
    var x = at < others.length ? rr.left : rr.right;
    drag.mark.style.left = (x - 3) + 'px'; drag.mark.style.top = rr.top + 'px'; drag.mark.style.height = rr.height + 'px';
  }
  function dragEnd(e) {
    if (!drag || (e && e.pointerId !== drag.pid)) return;
    var d = drag; drag = null;
    if (d.mark) d.mark.remove();
    if (!d.moved || !cur) return;
    var ids = Array.prototype.map.call($('myHand').children, function (c) { return c.dataset.cid; }).filter(function (id) { return id !== d.id; });
    ids.splice(Math.max(0, d.at), 0, d.id);
    // keep only the cards I still hold (one may have been drawn meanwhile), and any new one at the end
    ids = ids.filter(function (id) { return cur.hand.indexOf(id) >= 0; });
    cur.hand.forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); });
    var changed = ids.join() !== cur.hand.join();
    cur.hand = ids;
    renderHand(cur, cssPx('--cw', 70));
    if (changed) { Sfx.click(); if (session && session.localReorder) session.localReorder(ids); }
  }

  /* the deal: all the cards fly one by one from the middle to the players, turn by turn */
  async function dealAnim(v, ev) {
    var tc = rectOf($('tableCards')), cw = cssPx('--cw', 70);
    var from = cardBox({ x: tc.left + tc.width / 2, y: tc.top + tc.height / 2 }, cw);
    var left = (ev.counts || []).slice(), total = left.reduce(function (a, b) { return a + b; }, 0), seat = ev.first, k = 0, flights = [];
    var stack = ghost(Cards.back, from, 40);
    $('game').classList.add('bh-dealing');
    while (k < total && active()) {
      if (left[seat] > 0) {
        left[seat]--;
        var to = seatCardRect(seat, -1);
        if (to) {
          var g = ghost(Cards.back, from, 50 + k);
          if (k % 3 === 0) Sfx.deal(0);
          flights.push(glide(g, { left: to.left + (Math.random() * 10 - 5), top: to.top + (Math.random() * 8 - 4), width: to.width, height: to.height }, 360, (Math.random() * 16 - 8)).then((function (gg) { return function () { gg.remove(); }; })(g)));
        }
        k++;
        await wait(45);
      }
      seat = (seat + 1) % v.n;
    }
    await Promise.all(flights);
    stack.remove();
    $('game').classList.remove('bh-dealing');
  }

  function logLine(e) {
    var nm = function (i) { return '<b>' + esc(nameOf(i)) + '</b>'; };
    var me = function (key, i) { return i === cur.mySeat ? key + 'Me' : key; };
    if (e.k === 'start') return '▶ ' + t(me('bhLogStart', e.seat), { name: nm(e.seat) });
    if (e.k === 'pairs') return '🃏 ' + t(me('bhLogPairs', e.seat), { name: nm(e.seat), n: pairsN(e.n) });
    if (e.k === 'draw') return '👉 ' + t(me('bhLogDraw', e.seat), { name: nm(e.seat), from: nm(e.from) });
    if (e.k === 'drawPair') return '✨ ' + t(me('bhLogDrawPair', e.seat), { name: nm(e.seat), from: nm(e.from), r: rname(e.r) });
    if (e.k === 'out') return '✅ ' + t(me('bhLogOut', e.seat), { name: nm(e.seat) });
    if (e.k === 'two') return '⚔️ ' + t(me('bhLogTwo', e.seat), { name: nm(e.seat) });
    if (e.k === 'behim') return '🫏 ' + t(me('bhLogBehim', e.seat), { name: nm(e.seat) });
    return '';
  }
  function renderLog(v) {
    var el = $('bhLog'); if (!el) return;
    el.innerHTML = (v.log || []).slice(-4).map(function (e) { return '<div>' + logLine(e) + '</div>'; }).join('');
  }

  function tick() {
    cancelAnimationFrame(raf);
    var bar = $('turnBar');
    (function loop() {
      if (!active() || !deadline) return;
      var left = Math.max(0, deadline - performance.now());
      bar.style.setProperty('--p', (Math.min(1, left / Session.TURN_MS) * 100).toFixed(1) + '%'); bar.classList.toggle('low', left < 3000);
      if (left > 0) raf = requestAnimationFrame(loop);
    })();
  }

  /* ---------- input: tap one of the face-down cards ---------- */
  function onPick(e) {
    var b = e.target.closest('.bh-pickc');
    if (!b || !myTurn() || e.button > 0) return;
    e.preventDefault();
    Sfx.unlock(); Sfx.click();
    picked = { idx: +b.dataset.i, rect: rectOf(b) };
    b.classList.add('bh-taken');
    waiting = true;
    document.querySelectorAll('.bh-pickc').forEach(function (x) { x.disabled = true; });
    session.localPlay({ type: 'draw', idx: picked.idx });
    setTimeout(function () { if (waiting) { waiting = false; if (cur) render(cur); } }, 5000);
  }

  /* ---------- emotes & gifts (same as the other modes) ---------- */
  function plateRect(seat) { var se = cur && seats[relOf(seat)]; return se ? rectOf(se.plate.querySelector('.avatar') || se.plate) : null; }
  function giftClick(seat) {
    return function (e) {
      e.stopPropagation(); Sfx.unlock(); Sfx.click();
      if (!active() || !cur || Modal.isOpen()) return;
      Social.openGiftPicker(cur.players[seat].name, function (g) { if (session) { session.localGift(seat, g); Social.Missions.track('gift'); } }, cur.players[seat].uid || null);
    };
  }
  var STICK = [-135, -45, 135, 45, 180, 0, -90, 90];
  function stickGift(to, g) {
    var se = cur && seats[relOf(to)]; if (!se) return;
    var box = se.plate.querySelector('.pgifts');
    if (box.children.length >= 6) box.firstChild.remove();
    var a = STICK[(box.dataset.k = (+box.dataset.k || 0) + 1) % STICK.length] * Math.PI / 180;
    var s = document.createElement('span'); s.className = 'stuck ' + g; s.textContent = Social.GIFTS[g].e;
    s.style.left = (50 + Math.cos(a) * 54) + '%'; s.style.top = (50 + Math.sin(a) * 54) + '%';
    s.style.setProperty('--r', (Math.round(Math.random() * 40) - 20) + 'deg');
    box.appendChild(s);
  }
  function showGift(from, to, g) {
    if (!cur || !Social.GIFTS[g]) return;
    var gives = Social.GIFTS[g].gives, mine = to === cur.mySeat, sender = from < 0 ? t('spectator') : (cur.players[from] ? cur.players[from].name : '');
    Social.fly(g, from < 0 ? Spect.eyeRect() : plateRect(from), plateRect(to), function () {
      stickGift(to, g);
      if (gives && mine) {
        if (Social.isCloud()) setTimeout(function () { Cloud.refresh(); }, 1500); else Social.Wallet.add(gives);
        if (window.App) App.toast(t('boxReceived', { name: sender, n: gives }));
      }
    });
  }
  function showEmoji(seat, e) {
    if (!cur) return;
    var a = /^a:[a-z0-9]{2,6}$/.test(e) ? Social.animById(e.slice(2)) : null;
    if (!a && EMOJIS.indexOf(e) < 0) return;
    var se = seats[relOf(seat)]; if (!se) return;
    var size = Math.max(64, Math.min(110, innerHeight * 0.12)) * (a ? 1.5 : 1), x, y;
    if (se.pos === 'bottom') { var hr = rectOf($('myHand')); x = hr.left + hr.width / 2; y = hr.top - size * 0.55; }
    else {
      var r = plateRect(seat), cx = r.left + r.width / 2, cy = r.top + r.height / 2, gap = r.width / 2 + size * 0.7;
      if (se.pos === 'left') { x = cx + gap; y = cy; } else if (se.pos === 'right') { x = cx - gap; y = cy; } else { x = cx; y = cy + gap; }
    }
    var b = document.createElement('div'), life = a ? Math.max(2300, a.dur * a.loops * 1000 + 250) : 2300;
    b.className = 'emote-sticker' + (a ? ' anim' : '');
    b.innerHTML = a ? '<i class="emote-sprite" style="' + Social.spriteStyle(a, a.loops) + ' forwards"></i>' : '<span>' + e + '</span>';
    b.style.left = x + 'px'; b.style.top = y + 'px'; b.style.setProperty('--s', size + 'px');
    $('fx').appendChild(b);
    if (a && a.sound) Sfx.playUrl(Social.emoteSound(a)); else Sfx.pop();
    setTimeout(function () { b.classList.add('out'); }, life); setTimeout(function () { b.remove(); }, life + 400);
  }
  function onEmotePick(ev) {
    if (!active()) return;
    var b = ev.target.closest('#emoteGrid button[data-e]');
    if (!b || b.dataset.locked || b.dataset.shop) return;
    ev.stopPropagation(); ev.preventDefault();
    if (emoteCd) return;
    emoteCd = true;
    var btn = $('btnEmoji'), ms = Session.EMOTE_MS;
    btn.style.setProperty('--cd', ms + 'ms'); btn.classList.remove('cooling'); void btn.offsetWidth; btn.classList.add('cooling');
    setTimeout(function () { emoteCd = false; btn.classList.remove('cooling'); }, ms);
    $('emojiBar').classList.remove('open');
    session.localEmoji(b.dataset.e);
  }

  /* ---------- animations ---------- */
  function ghost(src, r, z) {
    var g = document.createElement('div');
    g.className = 'card-ghost';
    g.style.width = r.width + 'px'; g.style.height = r.height + 'px'; g.style.transformOrigin = '0 0';
    g.style.transform = 'translate(' + r.left + 'px,' + r.top + 'px)'; g.style.zIndex = z || 1;
    g.innerHTML = '<img alt="" src="' + src + '">';
    g._at = r;
    $('fx').appendChild(g);
    return g;
  }
  function glide(g, to, dur, rot) {
    var base = parseFloat(g.style.width) || to.width, from = g._at;
    var a = g.animate([
      { transform: 'translate(' + from.left + 'px,' + from.top + 'px) scale(' + (from.width / base) + ')' },
      { transform: 'translate(' + to.left + 'px,' + to.top + 'px) scale(' + (to.width / base) + ') rotate(' + (rot || 0) + 'deg)' }
    ], { duration: dur, easing: 'cubic-bezier(.22,.8,.25,1)', fill: 'forwards' });
    g._at = to;
    return Promise.race([a.finished.catch(function () {}), wait(dur + 60)]);
  }
  // a face-down card turns face up where it is
  function flip(g, src) {
    var img = g.querySelector('img');
    // never wait on the animation alone: in a background tab animations pause, and the game must not freeze
    var a1 = img.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], { duration: 140, fill: 'forwards' });
    return Promise.race([a1.finished.catch(function () {}), wait(200)]).then(function () {
      img.src = src; a1.cancel();
      var a2 = img.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 160 });
      return Promise.race([a2.finished.catch(function () {}), wait(220)]);
    });
  }
  function cardBox(center, w) { var h = w * 1.4; return { left: center.x - w / 2, top: center.y - h / 2, width: w, height: h }; }
  function mid(r) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  // where a card of this seat is: my hand card / one card of their face-down row / their avatar
  function seatCardRect(seat, idx) {
    var se = cur && seats[relOf(seat)], cw = cssPx('--cw', 70); if (!se) return null;
    if (se.pos === 'bottom') {
      var el = idx >= 0 ? $('myHand').children[idx] : null;
      if (el) return rectOf(el);
      var h = rectOf($('myHand')); return cardBox({ x: h.left + h.width / 2, y: h.top + h.height / 2 }, cw * 1.15);
    }
    var c = se.row && idx >= 0 ? se.row.children[idx] : null;
    if (c) return rectOf(c);
    return cardBox(mid(rectOf(se.row && se.row.children.length ? se.row : se.plate)), cw * .6);
  }
  function pileRect() {
    var p = $('bhPile'); if (!p) return null;
    return cardBox(mid(rectOf(p)), cssPx('--cw', 70));
  }
  // a pair leaves the game: both cards fly face up to the middle pile
  async function pairFlight(cards, fromRects, k0) {
    var to = pileRect(); if (!to) return;
    var gs = cards.map(function (id, i) { return ghost(Cards.url(id), fromRects[i], 60 + i); });
    Sfx.capture();
    await Promise.all(gs.map(function (g, i) { return wait(i * 80).then(function () { return glide(g, { left: to.left + (i ? 5 : -5), top: to.top - (k0 || 0) * 1.5, width: to.width, height: to.height }, 520, i ? 7 : -7); }); }));
    setTimeout(function () { gs.forEach(function (g) { g.remove(); }); }, 60);
  }
  // after the deal: every pair of every hand goes to the pile
  async function dealPairs(v) {
    var ev = (v.events || []).filter(function (e) { return e.type === 'bhPairs'; });
    var shown = 0;
    for (var i = 0; i < ev.length && active(); i++) {
      var e = ev[i], origin = seatCardRect(e.seat, -1);
      for (var j = 0; j < e.pairs.length && active(); j++) {
        var pr = e.pairs[j];
        pairFlight(pr, [{ left: origin.left - 10, top: origin.top, width: origin.width, height: origin.height }, { left: origin.left + 10, top: origin.top, width: origin.width, height: origin.height }], shown);
        shown += 2;
        await wait(260);
      }
      if (e.seat === v.mySeat) banner('🃏 ' + t('bhPairsOutMe', { n: pairsN(e.pairs.length) }));
    }
    await wait(600);
  }
  // one draw: the card leaves the right-hand player, flies to the drawer (face up for the drawer), maybe a pair goes out
  async function drawFlight(e) {
    if (document.hidden) return;
    var me = cur.mySeat, cw = cssPx('--cw', 70);
    var from = e.seat === me && picked && picked.idx === e.idx ? picked.rect : seatCardRect(e.from, e.idx);
    picked = null;
    if (!from) return;
    // hide the card where it was
    var srcEl = e.from === me ? $('myHand').children[e.idx] : (seats[relOf(e.from)] && seats[relOf(e.from)].row ? seats[relOf(e.from)].row.children[e.idx] : null);
    if (srcEl) srcEl.style.visibility = 'hidden';
    var known = e.card && (e.seat === me || e.from === me);
    var g = ghost(e.from === me && e.card ? Cards.url(e.card) : Cards.back, from, 70);
    Sfx.deal(0);
    // first it lifts up, so everybody sees which card was taken
    await glide(g, { left: from.left, top: from.top - from.height * .35, width: from.width * 1.15, height: from.height * 1.15 }, 260);
    var dest;
    if (e.seat === me) {
      var hr = rectOf($('myHand')), last = $('myHand').lastElementChild;
      dest = last ? rectOf(last) : cardBox({ x: hr.left + hr.width / 2, y: hr.top + hr.height / 2 }, cw * 1.2);
      dest = { left: dest.left + dest.width * .4, top: dest.top - dest.height * .2, width: dest.width, height: dest.height };
    } else dest = seatCardRect(e.seat, -1);
    await glide(g, dest, 560, e.seat === me ? 0 : 8);
    if (known && e.from !== me) await flip(g, Cards.url(e.card));
    if (e.pair) {
      if (!known) await flip(g, Cards.url(e.pair[1]));
      await wait(250);
      var mateRect = e.seat === me ? (function () { var el = document.querySelector('#myHand [data-cid="' + e.pair[0] + '"]'); if (el) { el.style.visibility = 'hidden'; return rectOf(el); } return dest; })()
        : { left: dest.left - dest.width * .3, top: dest.top, width: dest.width, height: dest.height };
      var at = g._at; g.remove();
      await pairFlight([e.pair[0], e.pair[1]], [mateRect, at], (cur.pileCount || 0));
      banner('✨ ' + t(e.seat === me ? 'bhPairMe' : 'bhPair', { name: nameOf(e.seat), r: rname(rk(e.pair[1])) }));
    } else {
      Sfx.play();
      await wait(120);
      g.remove();
    }
  }
  function banner(text) {
    var b = $('banner'); b.textContent = text; b.className = 'banner small';
    void b.offsetWidth; b.classList.add('show');
    setTimeout(function () { b.classList.remove('show'); }, 1550);
  }

  /* ---------- views ---------- */
  function drawnIn(v) { return (v.events || []).some(function (e) { return e.type === 'bhDraw'; }); }
  function push(v) { if (v && v.variant === 'behim') { if (drawnIn(v)) setGlow(false); // the card was tapped: the glow stops at once
    queue.push(v); if (!busy) pump(); } }
  async function pump() {
    var g = gen;
    busy = true;
    while (queue.length && g === gen) {
      var v = queue.shift();
      if (cur && v.seq < cur.seq) continue;
      try { await apply(v, g); } catch (e) { console.error(e); if (g === gen) { cur = v; render(v); } }
    }
    if (g === gen) busy = false;
  }
  async function apply(v, g) {
    var live = function () { return active() && g === gen; };
    if (!live()) return;
    var ev = v.events || [];
    var first = !cur || cur.mySeat !== v.mySeat || cur.n !== v.n;
    var fresh = ev.some(function (e) { return e.type === 'roundStart'; });
    if (fresh) {
      if (Modal.isOpen() && Modal.isResult()) Modal.close();
      document.querySelectorAll('#board .pgifts').forEach(function (b) { b.innerHTML = ''; });
    }
    Social.setRoomSkin(v.skin || null);
    var dr = ev.filter(function (e) { return e.type === 'bhDraw'; })[0];
    if (!first && !fresh && dr && cur) await drawFlight(dr);
    if (!live()) return;
    var old = cur;
    cur = v; waiting = false;
    if (first) buildSeats();
    if (fresh) {
      // the deal: hands come in, then the pairs leave for the pile
      // the deal: the cards fly one by one from the middle to every player, then my hand turns face up
      $('game').classList.add('bh-dealing');
      render(v, { pileFrom: 0 });
      Sfx.whoosh();
      var dl = ev.filter(function (e) { return e.type === 'bhDeal'; })[0];
      if (dl && !document.hidden) await dealAnim(v, dl);
      $('game').classList.remove('bh-dealing');
      if (!live() || cur !== v) return;
      document.querySelectorAll('#myHand .card').forEach(function (el, i) {
        el.animate([{ transform: 'rotateY(90deg)' }, { transform: 'none' }], { duration: 260, delay: i * 40, fill: 'backwards' });
      });
      await wait(500);
      if (!live() || cur !== v) return;
      await dealPairs(v);
      if (!live() || cur !== v) return;
    }
    render(v);
    void old;
    ev.forEach(function (e) {
      if (e.type === 'bhOut' && v.phase !== 'matchEnd') { banner('✅ ' + t(e.seat === v.mySeat ? 'bhOutMe' : 'bhOut', { name: nameOf(e.seat) })); if (e.seat === v.mySeat) Sfx.reward(); else Sfx.coin(); }
      if (e.type === 'bhTwo') setTimeout(function () { banner('⚔️ ' + t(e.seat === v.mySeat ? 'bhTwoMe' : 'bhTwo', { name: nameOf(e.seat) })); }, 900);
      if (e.type === 'bhDraw' && e.from === v.mySeat && !e.pair && e.card) setTimeout(function () { banner(t('bhTakenMe', { name: nameOf(e.seat), r: rname(rk(e.card)) })); }, 50);
    });
    if (v.phase === 'matchEnd') { await loserShow(v); if (live()) showResult(v); }
    else if (v.phase === 'play' && v.turn === v.mySeat) Sfx.turn();
  }
  // the end: the last card (the King of hearts) shows on the loser, with the donkey
  async function loserShow(v) {
    var L = v.loser; if (L < 0) return;
    var r = plateRect(L);
    if (r && !document.hidden) {
      var g = ghost(Cards.url('h10'), cardBox({ x: r.left + r.width / 2, y: r.top + r.height / 2 }, cssPx('--cw', 70)), 80);
      g.classList.add('bh-kingfly');
      await glide(g, cardBox({ x: innerWidth / 2, y: innerHeight * .42 }, cssPx('--cw', 70) * 1.9), 700, -6);
      var d = document.createElement('div'); d.className = 'bh-donkey'; d.innerHTML = '🫏<b>' + esc(t(L === v.mySeat ? 'bhLoserMe' : 'bhLoser', { name: nameOf(L) })) + '</b>';
      $('fx').appendChild(d);
      Sfx.bray();
      await wait(2600);
      g.remove(); d.remove();
    }
  }

  /* ---------- result ---------- */
  var SAFE_COINS = 5, paidSeq = -1, taskSeq = -1;
  function showResult(v) {
    var me = v.mySeat, L = v.loser, safe = (v.winners || []).indexOf(me) >= 0;
    if (safe) Sfx.win();
    function row(i, k) {
      var p = v.players[i], col = AVATAR_COLORS[i % AVATAR_COLORS.length], bad = i === L;
      return '<div class="bh-rrow' + (bad ? ' bad' : '') + (i === me ? ' me' : '') + '" style="--d:' + (0.15 + k * 0.12) + 's">' +
        '<span class="bh-rav" style="background:radial-gradient(circle at 35% 30%,' + col[0] + ',' + col[1] + ')">' + avatarInner(p) + '</span>' +
        '<b>' + esc(nameOf(i)) + '</b><span class="bh-rtag">' + (bad ? '🫏 ' + t('bhTitle') : '✅ ' + t('bhSafe')) + '</span>' +
        '<span class="bh-rcoins">' + (bad ? '0' : '+' + SAFE_COINS) + ' 🪙</span></div>';
    }
    var list = (v.winners || []).map(row);
    if (L >= 0) list.push(row(L, list.length));
    var html = '<h2 class="result-title">' + (L === me ? t('bhLoserMe') : t('bhLoser', { name: esc(nameOf(L)) })) + '</h2>' +
      '<div class="bh-bigking"><img alt="" src="' + Cards.url('h10') + '"><span>🫏</span></div>' +
      '<p class="sheet-note">' + t('bhEndNote') + '</p><div class="bh-rlist">' + list.join('') + '</div>' +
      '<div class="sheet-actions">' + (opts.canNext ? '<button class="btn green" id="bhNext">' + t('playAgain') + '</button>' : '<div class="lobby-wait">' + t('waitHost') + '</div>') +
      '<button class="btn ghost" id="bhMenu">' + t('menu') + '</button></div>';
    Social.Stats.add('matches');
    if (taskSeq !== v.seq) { taskSeq = v.seq; Social.Missions.track('behim'); } // daily task
    if (safe && paidSeq !== v.seq && !window.SPECTATING && !window.OFFLINE_ROOM) {
      paidSeq = v.seq;
      Social.Stats.add('wins'); Social.Missions.track('win');
      setTimeout(function () { Social.Wallet.add(SAFE_COINS, 'behim'); Sfx.coin(); if (window.App) App.toast('🪙 +' + SAFE_COINS); }, 1200);
    }
    Modal.open(html, {
      wide: true, dismissible: false, result: true, cls: 'score m5-sheet sc-behim',
      onMount: function (sh) {
        var n = sh.querySelector('#bhNext'); if (n) n.onclick = function () { Sfx.click(); Modal.close(); session.next(); };
        sh.querySelector('#bhMenu').onclick = function () { Modal.close(); if (opts.onLeave) opts.onLeave(); };
      }
    });
  }

  /* ---------- lifecycle ---------- */
  function wire() {
    if (wired) return; wired = true;
    $('tableCards').addEventListener('pointerdown', function (e) { if (active()) onPick(e); });
    $('myHand').addEventListener('pointerdown', function (e) { if (active()) dragStart(e); });
    window.addEventListener('pointermove', function (e) { if (drag) dragMove(e); }, { passive: false });
    window.addEventListener('pointerup', function (e) { if (drag) dragEnd(e); });
    window.addEventListener('pointercancel', function (e) { if (drag) dragEnd(e); });
    $('emojiBar').addEventListener('click', onEmotePick, true);
    window.addEventListener('resize', function () { if (active() && cur && !busy) render(cur); });
  }

  var BehimUI = {
    attach: function (s, o) {
      wire();
      BehimUI.detach();
      if (window.GameUI) GameUI.detach();
      if (window.M50UI) M50UI.detach();
      if (window.CheatUI) CheatUI.detach();
      gen++;
      session = s; opts = o || {}; cur = null; queue = []; busy = false; waiting = false; picked = null;
      $('game').classList.add('mode-behim');
      $('board').querySelectorAll('.seat, .pile, .m5x, .cx, .bh').forEach(function (e) { e.remove(); });
      $('tableCards').innerHTML = ''; $('myHand').innerHTML = ''; $('hint').textContent = '';
      if (opts.views !== false) s.on('view', push);
      s.on('emoji', showEmoji);
      s.on('gift', showGift);
      s.on('spec', Spect.setCount);
      s.on('toast', function (k, vars) { if (window.App) App.toast(t(k, vars)); });
      Music.match(true);
    },
    push: push,
    detach: function () {
      if (!session && !$('game').classList.contains('mode-behim')) return;
      gen++; setGlow(false); if (drag && drag.mark) drag.mark.remove(); drag = null; $('game').classList.remove('bh-dealing');
      session = null; cur = null; queue = []; busy = false; deadline = 0; cancelAnimationFrame(raf);
      document.querySelectorAll('#game .bh').forEach(function (e) { e.remove(); });
      $('game').classList.remove('mode-behim');
      $('tableCards').innerHTML = ''; $('myHand').innerHTML = ''; $('hint').textContent = '';
      $('turnBar').classList.remove('show');
      Social.setRoomSkin(null);
      Music.match(false);
    },
    relabel: function () { if (cur) render(cur); }
  };
  window.BehimUI = BehimUI;
})();
