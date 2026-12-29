/* OUNA (أونا) mode: game screen. Like Behim it draws on the classic table screen (#game) with its own class
   ("mode-ouna"), so the table, avatars, emotes, gifts and sounds look the same as Chkobba.
   Its own pieces carry the class "un" and are removed when the mode ends. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function rectOf(el) { var r = el.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; }
  function cssPx(name, def) { return parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || def; }
  function colName(c) { return t('unC_' + c); }

  var EMOJIS = ['😂', '😡', '😍', '👏', '😎', '🤔', '😭', '🔥', '😱', '🙏', '💪', '🤣'];
  var AVATAR_COLORS = [['#ffe27a', '#f5a623'], ['#9fe0ff', '#3fa7f0'], ['#ffb3a3', '#ff6a4d'], ['#c7f59a', '#6fcd17'], ['#e2b8ff', '#a45cf0'], ['#ffc9e4', '#ee5fa7']];
  // where each player sits, by number of players; clockwise: me, left, (top…), right
  var POS = { 3: ['bottom', 'left', 'right'], 4: ['bottom', 'left', 'top', 'right'], 5: ['bottom', 'left', 'tl', 'tr', 'right'], 6: ['bottom', 'left', 'tl', 'top', 'tr', 'right'] };
  var COINS = [10, 5, 1], MEDAL = ['🥇', '🥈', '🥉'];

  var session = null, opts = {}, cur = null, queue = [], busy = false, waiting = false;
  var seats = {}, deadline = 0, raf = 0, wired = false, emoteCd = false;
  var armed = false, pickRect = null, pickWild = null; // OUNA! said before the card · where my played card was · the wild card waiting for a colour
  var gen = 0; // bumps on every attach/detach: an older game's animation loop stops instead of drawing old states

  function active() { return !!session; }
  function relOf(seat) { return (seat - cur.mySeat + cur.n) % cur.n; }
  function nameOf(i) { return i === cur.mySeat ? t('you') : (cur.players[i] || {}).name || ''; }

  function sizeCards() {
    var w = innerWidth, h = innerHeight, cw;
    if (h > w) cw = Math.min(w * 0.155, h * 0.08, 100); else cw = Math.min(h * 0.125, w * 0.08, 112);
    cw = Math.max(cw, 44);
    var av = Math.max(46, Math.min(h > w ? w * 0.145 : Math.min(w, h) * 0.115, 92));
    var root = document.documentElement.style;
    root.setProperty('--cw', cw.toFixed(1) + 'px'); root.setProperty('--av', av.toFixed(0) + 'px');
    root.setProperty('--side-w', w > h ? (av * 1.15 + 20).toFixed(0) + 'px' : '0px');
  }

  /* ---------- seats ---------- */
  function avatarInner(p) {
    if (p.av && /^(https:\/\/|\/\.proxy\/)/.test(p.av)) return '<img class="un-photo" alt="" referrerpolicy="no-referrer" src="' + esc(p.av) + '">';
    return esc((p.name || '?').trim().charAt(0).toUpperCase() || '?');
  }
  function buildSeats() {
    var board = $('board'), pos = POS[cur.n] || POS[4];
    board.querySelectorAll('.seat, .pile, .m5x, .cx, .bh, .un').forEach(function (e) { e.remove(); });
    document.querySelectorAll('#game .un').forEach(function (e) { e.remove(); });
    seats = {};
    for (var seat = 0; seat < cur.n; seat++) {
      var rel = relOf(seat), ps = pos[rel], p = cur.players[seat], col = AVATAR_COLORS[seat % AVATAR_COLORS.length];
      var root = document.createElement('div'); root.className = 'seat un un-' + ps + (ps === 'tl' || ps === 'tr' ? ' top' : ' ' + ps);
      var row = null;
      if (rel !== 0) { row = document.createElement('div'); row.className = 'un-row'; }
      var plate = document.createElement('div');
      plate.className = 'pavatar team0' + (rel !== 0 ? ' giftable' : '');
      if (rel !== 0) plate.onclick = giftClick(seat);
      plate.innerHTML = '<span class="avatar" style="background:radial-gradient(circle at 35% 30%,' + col[0] + ',' + col[1] + ')">' + avatarInner(p) + '</span><span class="pgifts"></span><span class="un-count"></span><span class="un-said">' + t('unName') + '!</span>';
      root.appendChild(plate);
      var nm = document.createElement('span'); nm.className = 'pname'; nm.textContent = p.name; root.appendChild(nm);
      if (row) root.appendChild(row);
      board.appendChild(root);
      seats[rel] = { root: root, plate: plate, row: row, seat: seat, pos: ps };
    }
    var rules = document.createElement('button'); rules.className = 'icon-btn un-rules un'; rules.type = 'button'; rules.textContent = '?';
    rules.onclick = function () { Sfx.click(); Modal.open('<h2>' + t('unName') + '</h2><div class="rules">' + t('unRulesHtml') + '</div><div class="sheet-actions"><button class="btn green" data-close>' + t('close') + '</button></div>', { wide: true }); };
    document.querySelector('#game .hud-left').appendChild(rules);
    var log = document.createElement('div'); log.className = 'un-log un'; log.id = 'unLog';
    var hud = document.querySelector('#game .hud');
    hud.insertBefore(log, hud.querySelector('.hud-right'));
  }

  /* ---------- render ---------- */
  function myTurn() { return cur && cur.phase === 'play' && cur.turn === cur.mySeat && !waiting && !window.SPECTATING; }
  function iAmOut() { var me = cur && cur.players[cur.mySeat]; return me && me.place > 0; }

  function render(v) {
    sizeCards();
    var mine = v.phase === 'play' && v.turn === v.mySeat && !waiting, cw = cssPx('--cw', 60);
    if (!mine || v.hand.length !== 2) armed = false;
    if (!mine) closePicker();

    // the middle: the draw pile, the thrown cards with the colour to follow, then the buttons
    var pile = v.pile.map(function (id, k) {
      var last = k === v.pile.length - 1;
      return '<div class="card' + (last ? ' un-topc' : '') + '" style="--r:' + (last ? 0 : ((id.charCodeAt(1) * 31 + id.charCodeAt(0) * 7 + k * 13) % 34) - 17) + 'deg"><img alt="" src="' + Cards.ouna(id) + '"></div>';
    }).join('');
    var canDraw = mine && !v.drawn, must = canDraw && !v.can.length, btns = '';
    if (v.phase === 'play') {
      if (mine && v.drawn) btns += '<button type="button" class="un-btn un-pass" data-un="pass">' + t('unPass') + '</button>';
      if (v.exposed >= 0 && v.exposed === v.mySeat) btns += '<button type="button" class="un-btn un-say hot" data-un="say">' + t('unName') + '!</button>';
      else if (v.exposed >= 0 && !iAmOut()) btns += '<button type="button" class="un-btn un-catch hot" data-un="say">' + t('unCatch', { name: esc(nameOf(v.exposed)) }) + '</button>';
      else if (mine && v.hand.length === 2 && v.can.length) btns += '<button type="button" class="un-btn un-say' + (armed ? ' on' : ' hot') + '" data-un="arm" aria-pressed="' + armed + '">' + t('unName') + '!' + (armed ? ' ✓' : '') + '</button>';
    }
    $('tableCards').innerHTML = '<div class="un-center">' +
      '<div class="un-dir' + (v.dir < 0 ? ' rev' : '') + '" aria-hidden="true"><svg viewBox="0 0 200 200"><g fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round"><path d="M24 120A80 80 0 0 1 120 24"/><path d="M176 80A80 80 0 0 1 80 176"/></g><g fill="currentColor"><path d="M116 8L142 27L113 42Z"/><path d="M84 192L58 173L87 158Z"/></g></svg></div>' +
      '<div class="un-piles"><button type="button" class="un-stock' + (canDraw ? ' can' : '') + (must ? ' must' : '') + '" id="unStock" data-un="draw"' + (canDraw ? '' : ' disabled') + '>' +
      '<img alt="" src="' + Cards.back + '"><img alt="" src="' + Cards.back + '"><span class="un-scount">' + v.stock + '</span>' + (v.pend ? '<span class="un-pend">+' + v.pend + '</span>' : '') + '</button>' +
      '<div class="un-pile" id="unPile" style="--uc:' + Cards.ounaColor(v.color) + '">' + pile + '<span class="un-color" title="' + esc(colName(v.color)) + '">' + Cards.ounaEmblem(v.color) + '</span></div></div>' +
      '<div class="un-act">' + btns + '</div></div>';

    renderHand(v, cw, mine);

    for (var r in seats) {
      var se = seats[r], p = v.players[se.seat];
      if (se.row) {
        var h = '', c = Math.min(p.count, 7);
        for (var q = 0; q < c; q++) h += '<div class="card"><img alt="" src="' + Cards.back + '"></div>';
        se.row.innerHTML = h;
      }
      se.plate.querySelector('.un-count').textContent = p.place && v.phase === 'play' ? (MEDAL[p.place - 1] || p.place) : p.count;
      se.root.classList.toggle('turn', v.phase === 'play' && v.turn === se.seat);
      se.root.classList.toggle('un-done', p.place > 0);
      se.root.classList.toggle('un-one', v.phase === 'play' && p.count === 1 && !!p.called);
    }
    renderLog(v);
    deadline = v.timeLeft > 0 ? performance.now() + v.timeLeft : 0;
    $('turnBar').classList.toggle('show', deadline > 0 && mine);
    tick();
    var hint = $('hint');
    hint.classList.toggle('me', mine);
    if (iAmOut() && v.phase !== 'matchEnd') hint.innerHTML = t('unImOut', { place: MEDAL[v.players[v.mySeat].place - 1] || v.players[v.mySeat].place });
    else if (v.phase !== 'play') hint.textContent = '';
    else if (!mine) hint.innerHTML = t('unTurnOf', { name: esc(nameOf(v.turn)) });
    else if (v.drawn) hint.innerHTML = t('unDrawnFits');
    else if (v.pend) hint.innerHTML = t(v.can.length ? 'unAnswer' : 'unMustTake', { n: v.pend, f: '+' + v.pendFace.charAt(1) });
    else hint.innerHTML = v.can.length ? t('unYourTurn', { color: '<i class="un-chip" style="background:' + Cards.ounaColor(v.color) + '">' + colName(v.color) + '</i>' }) : t('unNothing');
  }

  // my hand, sorted by colour; many cards: two or three rows, so every card stays easy to tap
  var ORDER = { p: 0, o: 1, t: 2, v: 3, w: 4 };
  function sorted(hand) {
    function key(id) { var f = id.slice(1, -1); return ORDER[id.charAt(0)] * 100 + (/^\d$/.test(f) ? +f : { S: 20, R: 21, P2: 22, P5: 23, W: 24, P4: 25 }[f]); }
    return hand.slice().sort(function (a, b) { return key(a) - key(b) || (a < b ? -1 : 1); });
  }
  function renderHand(v, cw, mine) {
    var port = innerHeight > innerWidth, hand = sorted(v.hand), n = hand.length;
    var room = port ? innerWidth - 20 : Math.min(innerWidth - 2 * (cw * .72 + 142), 900), w = cw * (port ? 1.35 : 1.3), rows = 1, per = n;
    function fit(width) { return Math.max(1, Math.floor((room - width) / (width * .4)) + 1); }
    if (n > fit(w)) { w *= port ? .84 : .76; rows = Math.min(3, Math.ceil(n / fit(w))); per = Math.ceil(n / rows); }
    var html = '';
    for (var r = 0; r < rows; r++) {
      var part = hand.slice(r * per, (r + 1) * per), k = part.length, step = k > 1 ? Math.min(w * .82, (room - w) / (k - 1)) : 0;
      html += '<div class="un-hrow" style="--i:' + r + '">' + part.map(function (id, i) {
        var off = i - (k - 1) / 2, ok = mine && v.can.indexOf(id) >= 0;
        return '<div class="card un-card' + (ok ? ' can' : mine ? ' no' : '') + (id === v.drawn ? ' un-new' : '') + '" data-cid="' + id + '" style="--w:' + w.toFixed(1) + 'px;--ml:' + (i ? (step - w).toFixed(1) : 0) + 'px;--rot:' +
          (rows > 1 ? 0 : off * Math.min(2.2, 16 / k)).toFixed(1) + 'deg;--arc:' + (rows > 1 ? 0 : Math.min(9, off * off * .5)).toFixed(1) + '%;z-index:' + (i + 1) + '"><img alt="" src="' + Cards.ouna(id) + '"></div>';
      }).join('') + '</div>';
    }
    $('myHand').classList.toggle('un-many', rows > 1);
    $('myHand').innerHTML = html;
  }

  /* ---------- colour of a wild card ---------- */
  function openPicker(id, rect) {
    closePicker();
    pickWild = { id: id, rect: rect };
    var d = document.createElement('div'); d.className = 'un un-picker'; d.id = 'unPicker';
    d.innerHTML = '<div class="un-pbox"><b>' + t('unPickColor') + '</b><div>' + ['p', 'o', 't', 'v'].map(function (c) {
      return '<button type="button" data-c="' + c + '" style="--uc:' + Cards.ounaColor(c) + '" aria-label="' + esc(colName(c)) + '">' + Cards.ounaEmblem(c) + '<span>' + colName(c) + '</span></button>';
    }).join('') + '</div></div>';
    d.onclick = function (e) {
      var b = e.target.closest('[data-c]');
      e.stopPropagation(); Sfx.click();
      var w = pickWild; closePicker();
      if (b && w && myTurn()) send({ type: 'play', id: w.id, color: b.dataset.c }, w.rect);
    };
    $('game').appendChild(d);
  }
  function closePicker() { pickWild = null; var p = $('unPicker'); if (p) p.remove(); }

  /* ---------- input ---------- */
  function send(mv, rect) {
    if (mv.type === 'play' && cur.hand.length === 2 && armed) mv.call = true;
    pickRect = rect || null;
    waiting = true;
    session.localPlay(mv);
    setTimeout(function () { if (waiting) { waiting = false; if (cur) render(cur); } }, 5000);
  }
  function onHand(e) {
    var c = e.target.closest('.un-card');
    if (!c || !myTurn()) return;
    Sfx.unlock();
    var id = c.dataset.cid;
    if (cur.can.indexOf(id) < 0) {
      c.classList.remove('un-shake'); void c.offsetWidth; c.classList.add('un-shake');
      if (window.App) App.toast(cur.pend ? t('unOnlyAnswer', { f: '+' + cur.pendFace.charAt(1) }) : t('unNoFit'));
      return;
    }
    Sfx.click();
    if (id.charAt(0) === 'w') openPicker(id, rectOf(c)); else send({ type: 'play', id: id }, rectOf(c));
  }
  function onTable(e) {
    var b = e.target.closest('[data-un]');
    if (!b || b.disabled || !cur || window.SPECTATING) return;
    var k = b.dataset.un;
    Sfx.unlock();
    if (k === 'say') { Sfx.click(); b.disabled = true; session.localLiar(cur.seq); return; } // say OUNA late, or catch somebody
    if (!myTurn()) return;
    Sfx.click();
    if (k === 'arm') { armed = !armed; render(cur); }
    else if (k === 'draw') send({ type: 'draw' });
    else if (k === 'pass') send({ type: 'pass' });
  }

  /* ---------- history ---------- */
  function cardName(id) {
    var c = id.charAt(0), f = id.slice(1, -1), s = f === 'S' ? '⛔' : f === 'R' ? '🔄' : f === 'W' ? '🎨' : f.charAt(0) === 'P' ? '+' + f.charAt(1) : f;
    return '<i class="un-chip" dir="ltr" style="background:' + Cards.ounaColor(c) + '">' + s + '</i>';
  }
  function logLine(e) {
    var me = e.seat === cur.mySeat, v = { name: '<b>' + esc(nameOf(e.seat)) + '</b>', n: e.n, place: e.place, by: e.by === undefined ? '' : '<b>' + esc(nameOf(e.by)) + '</b>', color: e.color ? colName(e.color) : '' };
    if (e.k === 'shuffle' || e.k === 'empty') return t('unLog_' + e.k);
    if (e.card) v.card = cardName(e.card);
    return t('unLog_' + e.k + (me ? 'Me' : ''), v) + (e.k === 'play' && e.color ? ' ← <i class="un-chip" style="background:' + Cards.ounaColor(e.color) + '">' + colName(e.color) + '</i>' : '');
  }
  function renderLog(v) {
    var el = $('unLog'); if (!el) return;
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
    // never wait on the animation alone: in a background tab animations pause, and the game must not freeze
    return Promise.race([a.finished.catch(function () {}), wait(dur + 60)]);
  }
  function cardBox(center, w) { var h = w * 1.4; return { left: center.x - w / 2, top: center.y - h / 2, width: w, height: h }; }
  function mid(r) { return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  function seatRect(seat) {
    var se = cur && seats[relOf(seat)], cw = cssPx('--cw', 60); if (!se) return null;
    if (se.pos === 'bottom') return cardBox(mid(rectOf($('myHand'))), cw * 1.2);
    return cardBox(mid(rectOf(se.row && se.row.children.length ? se.row : se.plate)), cw * .55);
  }
  function stockRect() { var s = $('unStock'); return s ? rectOf(s) : null; }
  function pileRect() { var p = $('unPile'); return p ? rectOf(p) : null; }

  async function playFlight(e) {
    var to = pileRect(), from = e.seat === cur.mySeat && pickRect ? pickRect : seatRect(e.seat);
    pickRect = null;
    if (!to || !from) return;
    if (e.seat === cur.mySeat) { var el = document.querySelector('#myHand [data-cid="' + e.card + '"]'); if (el) { from = rectOf(el); el.style.visibility = 'hidden'; } }
    var g = ghost(Cards.ouna(e.card), from, 70);
    setTimeout(function () { if (active()) Sfx.ouna('play'); }, 300); // as the card lands
    await glide(g, to, 380, 0);
    setTimeout(function () { g.remove(); }, 40);
  }
  async function drawFlight(e) {
    var from = stockRect(), to = seatRect(e.seat), n = Math.min(e.n, 10); if (!from || !to) return;
    var all = [];
    for (var i = 0; i < n && active(); i++) {
      var g = ghost(Cards.back, from, 60 + i);
      if (i < 6) Sfx.ouna('draw');
      all.push(glide(g, to, 380, 6).then((function (x) { return function () { x.remove(); }; })(g)));
      await wait(e.n > 1 ? 85 : 0);
    }
    await Promise.all(all);
  }
  async function dealAnim(v, e) {
    var from = stockRect(); if (!from) return;
    var total = e.n, seat = e.first, all = [], k = 0;
    for (; k < total && active(); k++) {
      var to = seatRect(seat);
      if (to) {
        var g = ghost(Cards.back, from, 50 + k);
        if (k % 2 === 0) Sfx.ouna('deal');
        all.push(glide(g, { left: to.left + (Math.random() * 10 - 5), top: to.top + (Math.random() * 8 - 4), width: to.width, height: to.height }, 340, Math.random() * 16 - 8).then((function (x) { return function () { x.remove(); }; })(g)));
      }
      seat = (seat + 1) % v.n;
      await wait(35);
    }
    await Promise.all(all);
  }
  function banner(text) {
    var b = $('banner'); b.textContent = text; b.className = 'banner small';
    void b.offsetWidth; b.classList.add('show');
    setTimeout(function () { b.classList.remove('show'); }, 1350);
  }
  function shout(seat) { // "OUNA!" pops over the player who said it
    var r = plateRect(seat); if (!r) return;
    var d = document.createElement('div'); d.className = 'un-shout'; d.textContent = t('unName') + '!';
    d.style.left = Math.max(70, Math.min(innerWidth - 70, r.left + r.width / 2)) + 'px'; d.style.top = Math.max(50, r.top + r.height / 2) + 'px';
    $('fx').appendChild(d); setTimeout(function () { d.remove(); }, 1300);
  }

  /* ---------- views ---------- */
  function push(v) { if (v && v.variant === 'ouna') { queue.push(v); if (!busy) pump(); } }
  async function pump() {
    var g = gen;
    busy = true;
    while (queue.length && g === gen) {
      var v = queue.shift();
      if (cur && v.seq < cur.seq) continue;
      try { await apply(v, g); } catch (e) { console.error(e); if (g === gen) { cur = v; waiting = false; render(v); } }
    }
    if (g === gen) busy = false;
  }
  async function apply(v, g) {
    var live = function () { return active() && g === gen; };
    if (!live()) return;
    var ev = v.events || [], again = cur && v.seq === cur.seq; // the same picture sent again (reconnection): no animation twice
    var first = !cur || cur.mySeat !== v.mySeat || cur.n !== v.n;
    var fresh = !again && ev.some(function (e) { return e.type === 'roundStart'; });
    if (fresh) {
      if (Modal.isOpen() && Modal.isResult()) Modal.close();
      document.querySelectorAll('#board .pgifts').forEach(function (b) { b.innerHTML = ''; });
    }
    Social.setRoomSkin(v.skin || null);
    if (!first && !fresh && !again && !document.hidden) {
      closePicker();
      for (var i = 0; i < ev.length && live(); i++) {
        if (ev[i].type === 'unPlay') await playFlight(ev[i]);
        if (ev[i].type === 'unDraw') await drawFlight(ev[i]);
      }
    }
    if (!live()) return;
    cur = v; waiting = false;
    if (first) buildSeats();
    if (fresh) {
      $('game').classList.add('un-dealing');
      render(v);
      Sfx.ouna('start');
      var dl = ev.filter(function (e) { return e.type === 'unDeal'; })[0];
      if (dl && !document.hidden) await dealAnim(v, dl);
      $('game').classList.remove('un-dealing');
      if (!live() || cur !== v) return;
      document.querySelectorAll('#myHand .card').forEach(function (el, k) { el.animate([{ transform: 'rotateY(90deg)' }, { transform: 'none' }], { duration: 260, delay: k * 40, fill: 'backwards' }); });
    }
    render(v);
    if (!again) ev.forEach(function (e) {
      var me = e.seat === v.mySeat, nm = { name: nameOf(e.seat), n: e.n };
      if (e.type === 'unCall') { shout(e.seat); Sfx.ouna('call'); }
      if (e.type === 'unCaught') { banner('🫢 ' + t(me ? 'unCaughtMe' : 'unCaught', nm)); Sfx.ouna('caught'); }
      if (e.type === 'unSkip') { banner('⛔ ' + t(me ? 'unSkipMe' : 'unSkip', nm)); Sfx.ouna('skip'); }
      if (e.type === 'unReverse') { banner('🔄 ' + t('unReverse')); Sfx.ouna('reverse'); }
      if (e.type === 'unPend') { var pl = ev.filter(function (x) { return x.type === 'unPlay'; })[0]; Sfx.ouna('plus', pl ? +pl.card.charAt(2) || 2 : 2); }
      if (e.type === 'unDraw' && e.forced && !ev.some(function (x) { return x.type === 'unCaught'; })) { banner(t(me ? 'unTookMe' : 'unTook', nm)); }
      if (e.type === 'unPlay' && e.wild) { banner('🎨 ' + colName(e.color)); if (!ev.some(function (x) { return x.type === 'unPend'; })) Sfx.ouna('wild'); }
      if (e.type === 'unOut' && v.phase !== 'matchEnd') { banner((MEDAL[e.place - 1] || '✅') + ' ' + t(me ? 'unOutMe' : 'unOut', nm)); Sfx.ouna('out'); }
      if (e.type === 'unEmpty') banner(t('unLog_empty'));
    });
    if (v.phase === 'matchEnd') { await wait(again ? 0 : 900); if (live()) showResult(v); }
    else if (v.phase === 'play' && v.turn === v.mySeat && !again) setTimeout(function () { if (active() && cur === v) Sfx.ouna('turn'); }, ev.some(function (e) { return /unCall|unCaught|unSkip|unReverse|unPend|unOut/.test(e.type) || (e.type === 'unPlay' && e.wild); }) ? 650 : 0); // after the card's own sound
  }

  /* ---------- result ---------- */
  var paidSeq = -1, doneSeq = -1;
  function showResult(v) {
    var me = v.mySeat, order = (v.winners || []).concat(v.loser >= 0 ? [v.loser] : []), place = order.indexOf(me);
    if (doneSeq !== v.seq) { Sfx.ouna(place === 0 ? 'win' : place === order.length - 1 ? 'lose' : 'place'); }
    var list = order.map(function (i, k) {
      var p = v.players[i], col = AVATAR_COLORS[i % AVATAR_COLORS.length];
      return '<div class="un-rrow p' + (k + 1) + (i === me ? ' me' : '') + '" style="--d:' + (0.12 + k * 0.1) + 's"><span class="un-rpl">' + (MEDAL[k] || k + 1) + '</span>' +
        '<span class="un-rav" style="background:radial-gradient(circle at 35% 30%,' + col[0] + ',' + col[1] + ')">' + avatarInner(p) + '</span>' +
        '<b>' + esc(nameOf(i)) + '</b>' + (p.count ? '<span class="un-rtag">🂠 ' + p.count + '</span>' : '') + '<span class="un-rcoins">' + (COINS[k] ? '+' + COINS[k] : '0') + ' 🪙</span></div>';
    }).join('');
    var html = '<h2 class="result-title">' + (place === 0 ? t('unWinMe') : t('unWin', { name: esc(nameOf(order[0])) })) + '</h2>' +
      '<div class="un-rfan">' + ['p7a', 'oP5a', 'tRa', 'v3a'].map(function (id, k) { return '<img alt="" style="--k:' + (k - 1.5) + '" src="' + Cards.ouna(id) + '">'; }).join('') + '</div>' +
      '<div class="un-rlist">' + list + '</div>' +
      '<div class="sheet-actions">' + (opts.canNext ? '<button class="btn green" id="unNext">' + t('playAgain') + '</button>' : '<div class="lobby-wait">' + t('waitHost') + '</div>') +
      '<button class="btn ghost" id="unMenu">' + t('menu') + '</button></div>';
    if (doneSeq !== v.seq) { doneSeq = v.seq; Social.Stats.add('matches'); }
    if (place >= 0 && COINS[place] && paidSeq !== v.seq && !window.SPECTATING && !window.OFFLINE_ROOM) {
      paidSeq = v.seq;
      if (place === 0) { Social.Stats.add('wins'); Social.Missions.track('win'); }
      setTimeout(function () { Social.Wallet.add(COINS[place], 'ouna' + (place + 1)); Sfx.coin(); if (window.App) App.toast('🪙 +' + COINS[place]); }, 1200);
    }
    Modal.open(html, {
      wide: true, dismissible: false, result: true, cls: 'score m5-sheet sc-ouna',
      onMount: function (sh) {
        var n = sh.querySelector('#unNext'); if (n) n.onclick = function () { Sfx.click(); Modal.close(); session.next(); };
        sh.querySelector('#unMenu').onclick = function () { Modal.close(); if (opts.onLeave) opts.onLeave(); };
      }
    });
  }

  /* ---------- lifecycle ---------- */
  function wire() {
    if (wired) return; wired = true;
    $('tableCards').addEventListener('click', function (e) { if (active()) onTable(e); });
    $('myHand').addEventListener('click', function (e) { if (active()) onHand(e); });
    $('emojiBar').addEventListener('click', onEmotePick, true);
    window.addEventListener('resize', function () { if (active() && cur && !busy) render(cur); });
  }

  var OunaUI = {
    attach: function (s, o) {
      wire();
      OunaUI.detach();
      [window.GameUI, window.M50UI, window.CheatUI, window.BehimUI, window.RamiUI].forEach(function (u) { if (u) u.detach(); });
      gen++;
      session = s; opts = o || {}; cur = null; queue = []; busy = false; waiting = false; armed = false; pickRect = null; paidSeq = doneSeq = -1;
      $('game').classList.add('mode-ouna');
      $('board').querySelectorAll('.seat, .pile, .m5x, .cx, .bh, .un').forEach(function (e) { e.remove(); });
      $('tableCards').innerHTML = ''; $('myHand').innerHTML = ''; $('hint').textContent = '';
      if (opts.views !== false) s.on('view', push);
      s.on('emoji', showEmoji);
      s.on('gift', showGift);
      s.on('spec', Spect.setCount);
      s.on('toast', function (k, vars) { if (window.App) App.toast(t(k, vars)); });
      Music.match('ouna');
    },
    push: push,
    detach: function () {
      if (!session && !$('game').classList.contains('mode-ouna')) return;
      gen++; closePicker(); $('game').classList.remove('un-dealing'); $('myHand').classList.remove('un-many');
      session = null; cur = null; queue = []; busy = false; deadline = 0; cancelAnimationFrame(raf);
      document.querySelectorAll('#game .un').forEach(function (e) { e.remove(); });
      $('game').classList.remove('mode-ouna');
      $('tableCards').innerHTML = ''; $('myHand').innerHTML = ''; $('hint').textContent = '';
      $('turnBar').classList.remove('show');
      Social.setRoomSkin(null);
      Music.match(false);
    },
    relabel: function () { if (cur) render(cur); }
  };
  window.OunaUI = OunaUI;
})();
